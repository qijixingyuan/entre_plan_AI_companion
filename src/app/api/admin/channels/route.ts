import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { db, schema } from "@/db";
import {
  listChannels,
  encryptSecret,
  maskApiKey,
  normalizeBaseUrl,
  resolveChannels,
} from "@/lib/model-config";
import { findPreset, resolveChannelModel } from "@/lib/model-presets";

export const dynamic = "force-dynamic";

function bad(msg: string, status = 400) {
  return NextResponse.json({ ok: false, error: msg }, { status });
}

/** GET /api/admin/channels —— 通道列表（密钥只给尾号）+ 当前生效来源 */
export async function GET() {

  const channels = await listChannels();
  const resolved = await resolveChannels();
  return NextResponse.json({
    ok: true,
    data: {
      channels,
      activeSource: resolved.source, // db | env | none
      activeChannelIds: resolved.channels.map((c) => c.id),
      activeChannelNames: resolved.channels.map((c) => c.name),
    },
  });
}

/**
 * POST /api/admin/channels —— 新增模型通道
 * 简化输入（2026-12-31）：只需 provider + apiKey，名称/地址/模型自动补齐：
 *  - 地址、名称取供应商预设；模型优先从平台 GET /models 真实列表里挑（可用性自动校验）。
 */
export async function POST(req: NextRequest) {

  let body: {
    provider?: string;
    name?: string;
    baseUrl?: string;
    apiKey?: string;
    model?: string;
    priority?: number | string;
    enabled?: boolean;
    note?: string;
  };
  try {
    body = await req.json();
  } catch {
    return bad("请求格式错误");
  }

  const providerKey = (body.provider || "").trim();
  const preset = findPreset(providerKey);
  const apiKey = (body.apiKey || "").trim();
  const baseUrl = normalizeBaseUrl(body.baseUrl || "") || preset?.baseUrl || "";
  const name = (body.name || "").trim() || preset?.label || "";
  const priority = Number(body.priority ?? 10);
  const note = (body.note || "").trim() || null;

  if (!apiKey) return bad("请填写 API Key");
  if (!name) return bad("请选择供应商或填写通道名称");
  if (!/^https?:\/\//i.test(baseUrl)) return bad("请选择供应商或填写接口地址（须以 http:// 或 https:// 开头）");
  if (!Number.isInteger(priority) || priority < 0 || priority > 999) {
    return bad("优先级须为 0 ~ 999 的整数（数字越小越先用）");
  }

  // 自动识别模型：平台可用列表优先；Key 无效直接拒绝保存
  const resolvedModel = await resolveChannelModel({
    baseUrl,
    apiKey,
    requestedModel: body.model,
    providerKey,
  });
  if (resolvedModel.authFailed) return bad(resolvedModel.note || "API Key 无效");
  if (!resolvedModel.model) {
    return bad(`无法自动识别模型名称，请展开「高级选项」手动填写${resolvedModel.note ? `（${resolvedModel.note}）` : ""}`);
  }

  const now = new Date().toISOString();
  const id = `mc-${crypto.randomUUID().slice(0, 8)}`;
  await db.insert(schema.modelChannels).values({
    id,
    name,
    baseUrl,
    apiKeyEnc: encryptSecret(apiKey),
    apiKeyHint: maskApiKey(apiKey),
    model: resolvedModel.model,
    priority,
    enabled: body.enabled === false ? 0 : 1,
    note,
    createdAt: now,
    updatedAt: now,
  });

  return NextResponse.json({
    ok: true,
    data: { id, model: resolvedModel.model, modelNote: resolvedModel.note },
  });
}
