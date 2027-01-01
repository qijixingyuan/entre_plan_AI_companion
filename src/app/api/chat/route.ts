import { NextRequest, NextResponse } from "next/server";
import { callLLM, parseAITag, ChatMessage } from "@/lib/ai";
import { db, schema } from "@/db";
import { eq, and } from "drizzle-orm";
import { getSessionIds } from "@/lib/session";
import { loadContext, DECISION_NODES, type DecisionNodeKey } from "@/lib/context";
import { checkSequenceGate, checkCustomerEvidenceGate } from "@/lib/guards";
import { detectRepeatedTask, buildAntiRepeatDirective } from "@/lib/task-fingerprint";
import { getSettings } from "@/lib/settings";
import { getMaterialsForChat, formatMaterialsForModel } from "@/lib/materials";

/** 系统兜底文案（不是 AI 的真实回复）：不进历史上下文，避免把报错喂给模型 */
function isSystemFallbackReply(content: string): boolean {
  const t = content.trimStart();
  return t.startsWith("⚠️ ") || t.startsWith("（AI 返回为空");
}

/** 只接受 5 个法定节点，防止模型输出脏 key 污染数据库 */
function asNodeKey(v: string | undefined): DecisionNodeKey | null {
  if (!v) return null;
  const hit = DECISION_NODES.find((n) => n.key === v);
  return hit ? hit.key : null;
}

/** 5 个承重节点的进度视图（GET / POST 共用） */
function nodesView(ctx: Awaited<ReturnType<typeof loadContext>>) {
  return DECISION_NODES.map((n) => {
    const d = ctx.decisions.find((x) => x.node === n.key);
    return {
      key: n.key,
      label: n.label,
      unlocked: !!d,
      commitment: d?.commitment || null,
      evidence: d?.evidence || null,
      unlockedAt: d?.decidedAt || null,
    };
  });
}

/** GET /api/chat — 历史消息（含解析出的判定标记）+ 承重节点进度 */
export async function GET() {
  const ctx = await loadContext();

  const messages = ctx.aiMessages.map((m) => {
    if (m.role === "assistant") {
      const { body, tag } = parseAITag(m.content);
      return { ...m, content: body, tag };
    }
    return { ...m, tag: null };
  });

  return NextResponse.json({
    ok: true,
    data: {
      messages,
      nodes: nodesView(ctx),
      unlockedCount: ctx.decisionsFilled,
      allUnlocked: ctx.decisionsComplete,
    },
  });
}

/** POST /api/chat — 学生发言 → AI 判定 → 成立则放行节点 */
export async function POST(req: NextRequest) {
  const body = await req.json();
  const { content, materialIds } = body as { content?: string; materialIds?: unknown };

  if (!content?.trim()) {
    return NextResponse.json({ ok: false, error: "消息内容必填" }, { status: 400 });
  }
  const studentText = content.trim();

  // 管理后台可调参数（2026-12-31）：任务重复阈值、闸门开关、历史条数、补充指令
  const settings = await getSettings();

  // 历史上下文（默认只取最近 20 条，可在后台调）+ 推算当前待推进节点
  const ctx = await loadContext();

  // 素材库引用（2027-01-01）：勾选的素材全文拼进本轮学生消息（存库同样保留，后续轮次也看得到）
  const idList = Array.isArray(materialIds)
    ? (materialIds as unknown[]).filter((x): x is string => typeof x === "string")
    : [];
  const pickedMaterials = await getMaterialsForChat(ctx.userId, idList);
  const materialBlock = formatMaterialsForModel(pickedMaterials);
  const studentMessage = materialBlock ? `${studentText}\n\n${materialBlock}` : studentText;

  const history: ChatMessage[] = ctx.aiMessages
    .filter((m) => !(m.role === "assistant" && isSystemFallbackReply(m.content)))
    .slice(-settings.history_message_limit)
    .map((m) => ({ role: m.role as "user" | "assistant", content: m.content }));
  history.push({ role: "user", content: studentMessage });

  // 当前要评估的节点 = 第一个尚未放行的承重节点（学生按顺序走，就是这个）
  const currentNode = DECISION_NODES.find(
    (n) => !ctx.decisions.some((d) => d.node === n.key)
  );

  // ===== 任务去重（2026-11-04 用户反馈：AI 反复派同一个任务，学生被反复打回）=====
  // 做法：先正常生成一次 → 把产出与该学生此前最近几轮的任务指纹比对 →
  // 若判定为实质重复，则带着「上一轮派了什么、这次必须换什么」的硬指令重跑一次。
  // 代价：仅在检测到重复时多一次模型调用（正常轮次零开销）。
  const priorReplies = ctx.aiMessages
    .filter((m) => m.role === "assistant" && !isSystemFallbackReply(m.content))
    .slice(-4)
    .map((m) => m.content.replace(/^\s*\[\[[^\]]*\]\]\s*\n?/, ""));

  // 闸门状态必须同步告诉 AI——否则 prompt 里写死的「已停用/始终开启」会与后台开关不一致，
  // 造成 AI 自己数引号或无视已关闭的闸门（DEV-GUIDE 踩坑记录：prompt 与代码必须一致）。
  const gateStatus = [
    settings.quote_gate_enabled
      ? `【闸门状态】原话数量硬闸门已由教师在后台启用：customer 放行需证据含至少 ${settings.quote_gate_threshold} 处带引号的原话引用。`
      : "",
    settings.sequence_gate_enabled
      ? ""
      : "【闸门状态】顺序闸门已由教师在后台关闭，各承重节点按判据表正常判断即可。",
  ]
    .filter(Boolean)
    .join("\n");
  const extraInstruction = [gateStatus, settings.guard_extra_instruction]
    .filter(Boolean)
    .join("\n\n");

  let raw = await callLLM(history, currentNode?.key ?? null, {
    extraInstruction,
  });
  let { body: replyBody, tag } = parseAITag(raw);

  if (priorReplies.length > 0) {
    const repeat = detectRepeatedTask(
      replyBody,
      priorReplies,
      settings.task_repeat_threshold
    );
    if (repeat) {
      const antiRepeat = buildAntiRepeatDirective({
        score: repeat.score,
        prevTask: repeat.prevTask,
      });
      raw = await callLLM(history, currentNode?.key ?? null, {
        antiRepeat,
        extraInstruction,
      });
      const reparsed = parseAITag(raw);
      replyBody = reparsed.body;
      tag = reparsed.tag;
    }
  }

  // ===== 承重节点顺序硬闸门（VPC：先客户档案，后价值地图）=====
  // 顺序闸门是确定性校验，不依赖 LLM 是否自觉：只许放行「当前待推进节点」，越级直接拦截。
  //
  // 2026-11-04 起：**取消原话引用数量硬闸门**（原 checkCustomerEvidenceGate）。
  // 原因：它只数引号个数、不看来源，导致「网上抄 4 句 → 放行、真采访写成总结 → 卡住」的松紧倒挂；
  // 现在由 AI 依据判据表（含"本地一手才算数"）自行判断证据质量。
  const unlockKey = tag?.verdict === "pass" ? asNodeKey(tag.unlock) : null;

  let effectiveUnlock: DecisionNodeKey | null = unlockKey;
  let gateNote: string | null = null;

  // 顺序闸门（管理后台可关，默认开）：只许放行「当前待推进节点」，越级直接拦截。
  if (settings.sequence_gate_enabled) {
    const seq = checkSequenceGate(unlockKey, currentNode?.key ?? null);
    if (!seq.allowed) {
      effectiveUnlock = null;
      gateNote = seq.detail ?? "顺序闸门：只能逐级放行，不能跳节点。";
    }
  }

  // 原话数量闸门（2026-11-04 停用，默认关；教师可在后台重新启用并调门槛）
  if (!gateNote && effectiveUnlock === "customer" && settings.quote_gate_enabled) {
    const customerText =
      ctx.aiMessages
        .filter((m) => m.role === "user")
        .map((m) => m.content)
        .join("\n") +
      "\n" +
      studentMessage;
    const q = checkCustomerEvidenceGate(customerText, settings.quote_gate_threshold);
    if (!q.passed) {
      effectiveUnlock = null;
      gateNote = q.detail ?? "原话数量闸门未通过。";
    }
  }

  // 闸门拦截时，用系统硬闸门结论覆盖 AI 的「通过」判定（对话记录须真实）
  const finalTag = gateNote && tag ? { ...tag, verdict: "reject" as const } : tag;
  const assistantRaw = gateNote ? `[[TYPE=evidence|VERDICT=reject]]\n${gateNote}` : raw;
  const replyForUser = gateNote ? gateNote : replyBody;
  // ============================================================

  const turnId = Date.now();
  const now = new Date().toISOString();
  await db.insert(schema.aiMessages).values([
    {
      id: `msg-u-${turnId}`,
      docId: ctx.docId,
      turnId,
      role: "user",
      content: studentMessage,
      mode: "gatekeeper",
      createdAt: now,
    },
    {
      id: `msg-a-${turnId}`,
      docId: ctx.docId,
      turnId,
      role: "assistant",
      content: assistantRaw,
      mode: "gatekeeper",
      createdAt: now,
    },
  ]);

  // 证据成立且过闸 → 放行该承重节点（学生的话本身就是证据来源）
  if (effectiveUnlock) {
    const commit = (tag?.commit || studentText).slice(0, 200);
    const existing = await db
      .select()
      .from(schema.loadBearingDecisions)
      .where(
        and(
          eq(schema.loadBearingDecisions.docId, ctx.docId),
          eq(schema.loadBearingDecisions.node, effectiveUnlock)
        )
      )
      .limit(1);

    if (existing[0]) {
      await db
        .update(schema.loadBearingDecisions)
        .set({
          commitment: commit,
          evidence: studentMessage.slice(0, 500),
          confidence: 3,
          decidedAt: now,
        })
        .where(eq(schema.loadBearingDecisions.id, existing[0].id));
    } else {
      await db.insert(schema.loadBearingDecisions).values({
        id: `lbd-${turnId}-${effectiveUnlock}`,
        docId: ctx.docId,
        node: effectiveUnlock,
        commitment: commit,
        evidence: studentMessage.slice(0, 500),
        confidence: 3,
        decidedAt: now,
      });
    }
  }

  const after = await loadContext();

  return NextResponse.json({
    ok: true,
    data: {
      userMessage: { id: `msg-u-${turnId}`, role: "user", content: studentMessage, createdAt: now },
      assistantMessage: {
        id: `msg-a-${turnId}`,
        role: "assistant",
        content: replyForUser,
        tag: finalTag,
        createdAt: now,
      },
      unlocked: effectiveUnlock,
      gateNote,
      nodes: nodesView(after),
      unlockedCount: after.decisionsFilled,
      allUnlocked: after.decisionsComplete,
    },
  });
}

/** DELETE /api/chat — 清空对话（学生端「换个项目重新开始」） */
export async function DELETE() {
  const { docId } = await getSessionIds();
  await db.delete(schema.aiMessages).where(eq(schema.aiMessages.docId, docId));
  return NextResponse.json({ ok: true });
}
