"use client";
import { useState, useEffect, useRef, useCallback } from "react";
import Link from "next/link";
import { PageHeader } from "@/components/ui";

const OPENING = `我是你的 AI 学伴。先说清楚一件很关键的事：**我不是行业专家**。

你项目具体怎么赚钱、客户愿不愿意掏钱、长沙体育新城那一片竞争到什么程度——这些我不掌握，也不会编给你听。编出来的东西看着漂亮，一出去就露馅。

我能给你的是两样东西：**路线图**和**追问**。

创业计划书里最要命的五件事，我们一件一件过：目标客户 → 价值主张 → 收入模式 → 关键指标 → 竞争壁垒。每一件，都得你出去拿到真东西回来，我才放行。

现在先说第一件——**你打算赚谁的钱？** 别给我一个行业，给我一个能叫出名字的人。`;

const QUICK_STARTS = [
  "我想在长沙体育新城做青少年体育培训，客户是周边家长",
  "我对目标客户完全没想法，该从哪开始？",
  "目标客户要怎么验证才算数？",
];

interface AITag {
  type: "evidence" | "empty" | "method" | "chat";
  verdict?: "pass" | "reject";
  unlock?: string;
}

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
  tag?: AITag | null;
  rated?: boolean;
}

interface NodeState {
  key: string;
  label: string;
  unlocked: boolean;
  commitment: string | null;
}

/** 我的素材（列表摘要，发消息时勾选附带） */
interface MaterialLite {
  id: string;
  title: string;
  preview: string;
  charCount: number;
}

/** 取证清单项（来自 /api/evidence-checklist，与 AI 守门人读同一份判据表） */
interface ChecklistItemState {
  no: string;
  what: string;
  how: string;
  found: string[];
  likelyDone: boolean;
}

interface ChecklistNode {
  key: string;
  label: string;
  unlocked: boolean;
  isCurrent: boolean;
  items: ChecklistItemState[];
}

interface ChecklistData {
  currentNodeKey: string | null;
  currentNodeLabel: string | null;
  nodes: ChecklistNode[];
  quoteCount: number;
  quoteNote: string;
  recentTasks: { at: string; preview: string }[];
  turns: number;
}

/**
 * 把 AI 正文里的 Markdown 粗体标记（**xx**）转成真粗体。
 * 守门人照抄判据表原文时会带上 ** 号，直接纯文本渲染会出现字面星号。
 */
function renderBold(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((p, i) =>
    p.startsWith("**") && p.endsWith("**") && p.length > 4 ? (
      <strong key={i} className="font-semibold">
        {p.slice(2, -2)}
      </strong>
    ) : (
      <span key={i}>{p}</span>
    )
  );
}

/**
 * 「依据」块渲染。
 * 依据行格式：【依据：<框架>·<节点>｜<出处>｜<判据原文>】
 * 第三段是判据表原文，必须原样显示给学生看——只给出处等于没给标准。
 */
function EvidenceBasis({ line }: { line: string }) {
  const m = line.match(/【依据：([^】]*)】/);
  const inner = m ? m[1] : line;
  const segs = inner.split("｜").map((s) => s.trim());
  const head = segs[0] ?? "";
  const source = segs[1] ?? "";
  const quote = segs.slice(2).join("｜");

  return (
    <div className="my-2 whitespace-normal rounded-lg border-l-[3px] border-blue-400 bg-blue-50/60 px-3 py-2 text-xs leading-relaxed">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
        <span className="font-semibold text-blue-800">依据</span>
        <span className="text-blue-900">{head}</span>
        {source && <span className="text-blue-700/80">｜{source}</span>}
      </div>
      {quote && (
        <div className="mt-1 border-t border-blue-200/70 pt-1 text-neutral-700">
          {renderBold(quote)}
        </div>
      )}
    </div>
  );
}

/**
 * AI 正文渲染：依据行独立成块，其余行按普通正文渲染（含粗体）。
 * 按原始顺序逐行处理——依据行若出现在正文中间，也留在原位置，不提到顶部。
 */
function AssistantBody({ content }: { content: string }) {
  const lines = content.split("\n");
  const isBasis = (l: string) => l.trim().startsWith("【依据：");
  const out: React.ReactNode[] = [];
  let buf: string[] = [];

  const flush = () => {
    if (buf.length) {
      out.push(<span key={`t${out.length}`}>{renderBold(buf.join("\n"))}</span>);
      buf = [];
    }
  };

  lines.forEach((l, i) => {
    if (isBasis(l)) {
      flush();
      out.push(<EvidenceBasis key={`b${i}`} line={l} />);
    } else {
      buf.push(l);
    }
  });
  flush();

  return <>{out}</>;
}

/** 输入框高度上下限（px）——与 CSS min-h / max-h 保持一致 */
const MIN_INPUT_H = 84;
const MAX_INPUT_H = 192;

export default function ChatPage() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [nodes, setNodes] = useState<NodeState[]>([]);
  const [checklist, setChecklist] = useState<ChecklistData | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [msg, setMsg] = useState("");
  const [flash, setFlash] = useState<string | null>(null);
  const [archiving, setArchiving] = useState(false);
  const [materials, setMaterials] = useState<MaterialLite[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const mirrorRef = useRef<HTMLDivElement>(null);

  /**
   * 输入框随内容增高。
   *
   * ⚠️ 不能用 `el.scrollHeight` 测内容高度：textarea 的 `rows` 属性会让
   * `height:auto` 时的 scrollHeight 恒等于 rows 行的高度（实测 1 行和 2 行都返回 91px），
   * 永远测不出真实内容高度。改用同宽隐藏镜像元素测量。
   */
  function autoGrow(el: HTMLTextAreaElement) {
    const mirror = mirrorRef.current;
    if (!mirror) return;
    // 镜像宽度必须与 textarea 完全一致，否则换行点不同、测出的高度会偏
    mirror.style.width = `${el.getBoundingClientRect().width}px`;
    mirror.textContent = el.value || "\u200b"; // 零宽空格：空内容也保底一行
    const need = Math.max(
      MIN_INPUT_H,
      Math.min(MAX_INPUT_H, mirror.getBoundingClientRect().height)
    );
    el.style.height = `${need}px`;
  }

  const load = useCallback(async () => {
    const res = await fetch("/api/chat");
    const json = await res.json();
    if (json.ok) {
      setMessages(json.data.messages);
      setNodes(json.data.nodes);
    }
  }, []);

  /** 取证清单单独拉，失败不阻塞对话 */
  const loadChecklist = useCallback(async () => {
    try {
      const res = await fetch("/api/evidence-checklist");
      const json = await res.json();
      if (json.ok) setChecklist(json.data);
    } catch {
      /* 清单拉不到不影响对话 */
    }
  }, []);

  /** 我的素材列表（选择器用），失败不阻塞对话 */
  const loadMaterials = useCallback(async () => {
    try {
      const res = await fetch("/api/materials");
      const json = await res.json();
      if (json.ok) {
        setMaterials(
          (json.data.materials as MaterialLite[]).map((m) => ({
            id: m.id,
            title: m.title,
            preview: m.preview,
            charCount: m.charCount,
          }))
        );
      }
    } catch {
      /* 素材列表拉不到不影响对话 */
    }
  }, []);

  useEffect(() => {
    load();
    loadChecklist();
    loadMaterials();
  }, [load, loadChecklist, loadMaterials]);

  function toggleMaterial(id: string) {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 5) {
        setMsg("最多同时附带 5 条素材");
        setTimeout(() => setMsg(""), 2500);
        return prev;
      }
      return [...prev, id];
    });
  }

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  async function send(text?: string) {
    const text2 = (text ?? input).trim();
    if (!text2 || sending) return;
    const idsToSend = selectedIds;
    setInput("");
    setSending(true);
    setMsg("");
    // 高度复位到下限（发送后输入框回到 3 行）
    if (inputRef.current) inputRef.current.style.height = `${MIN_INPUT_H}px`;

    setMessages((prev) => [
      ...prev,
      {
        id: `tmp-u-${Date.now()}`,
        role: "user",
        content: text2,
        createdAt: new Date().toISOString(),
      },
    ]);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: text2, materialIds: idsToSend }),
      });
      const json = await res.json();
      if (!json.ok) {
        setMsg(json.error || "发送失败");
        setSending(false);
        return;
      }
      const d = json.data;
      setSelectedIds([]);
      setMessages((prev) => [...prev, d.assistantMessage]);
      if (d.nodes) setNodes(d.nodes);
      loadChecklist();
      if (d.unlocked) {
        const node = (d.nodes ?? []).find((n: NodeState) => n.key === d.unlocked);
        setFlash(`🎯 承重节点「${node?.label ?? d.unlocked}」已放行 —— ${node?.commitment ?? ""}`);
        setTimeout(() => setFlash(null), 5000);
      }
    } catch {
      setMsg("网络异常，请重试");
    }
    setSending(false);
  }

  async function rate(messageId: string, score: number) {
    const res = await fetch("/api/records", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sourceType: "ai_proposal",
        sourceId: messageId,
        rating: score,
        reflection:
          score >= 4
            ? `认可 AI 学伴这条判断（${score}/5）`
            : `对 AI 学伴这条判断存疑（${score}/5）`,
      }),
    });
    const json = await res.json();
    if (json.ok) {
      setMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, rated: true } : m)));
      setMsg(`✓ 已评价 ${score}/5，写入记录卡`);
      setTimeout(() => setMsg(""), 2000);
    } else {
      setMsg(json.error || "评价失败");
    }
  }

  async function clearChat() {
    if (!confirm("清空全部对话？已放行的承重节点会保留。")) return;
    await fetch("/api/chat", { method: "DELETE" });
    setMessages([]);
    setMsg("✓ 对话已清空");
    setTimeout(() => setMsg(""), 2000);
  }

  async function saveArchive() {
    setArchiving(true);
    try {
      const res = await fetch("/api/archives", { method: "POST" });
      const json = await res.json();
      if (json.ok) {
        setMsg(`✓ 已存为第 ${json.data.version} 版 —— 到「提示词生成、交互存档」可复制提示词、下载文档`);
        setTimeout(() => setMsg(""), 6000);
      } else {
        setMsg(`✗ ${json.error || "存档失败"}`);
        setTimeout(() => setMsg(""), 4000);
      }
    } catch {
      setMsg("✗ 网络异常，存档失败");
    }
    setArchiving(false);
  }

  const unlockedCount = nodes.filter((n) => n.unlocked).length;
  const allDone = nodes.length > 0 && unlockedCount === nodes.length;

  function tagBadge(tag: AITag | null | undefined) {
    if (!tag) return null;
    if (tag.type === "evidence" && tag.verdict === "pass")
      return { text: "✓ 证据成立", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" };
    if (tag.type === "evidence" && tag.verdict === "reject")
      return { text: "✗ 证据不足 · 打回", cls: "bg-amber-50 text-amber-700 border-amber-200" };
    if (tag.type === "empty")
      return { text: "→ 已派任务，去取证", cls: "bg-red-50 text-red-700 border-red-200" };
    if (tag.type === "method")
      return { text: "方法论", cls: "bg-blue-50 text-blue-700 border-blue-200" };
    return null;
  }

  return (
    <div className="student-fullscreen flex h-[calc(100dvh-3.5rem-env(safe-area-inset-bottom))] flex-col md:h-screen">
      {/* 顶部：一行承重节点进度 */}
      <div className="border-b border-neutral-200 bg-white px-4 pb-3 pt-4 sm:px-8 sm:pt-6">
        <PageHeader
          title="AI 学伴"
          badge={`${unlockedCount}/5 节点`}
          subtitle="它不给你答案。它派你去取证，你拿回真东西，它才放行。"
        />
        <div className="mt-3 flex flex-wrap items-center gap-x-1 gap-y-1 text-xs">
          {nodes.map((n, i) => (
            <span key={n.key} className="flex items-center">
              <span
                className={`rounded-full px-2.5 py-1 ${
                  n.unlocked
                    ? "bg-emerald-50 text-emerald-700 font-medium"
                    : "bg-neutral-100 text-neutral-500"
                }`}
                title={n.commitment || "未放行"}
              >
                {n.unlocked ? "✓" : "○"} {n.label}
              </span>
              {i < nodes.length - 1 && <span className="mx-1 text-neutral-500">·</span>}
            </span>
          ))}
          {allDone && (
            <Link
              href="/student/bp"
              className="ml-auto rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
            >
              5 项已走通 → 去汇总 BP
            </Link>
          )}
          {!allDone && messages.length > 0 && (
            <button
              onClick={saveArchive}
              disabled={archiving}
              className="ml-auto rounded-lg border border-neutral-300 px-3 py-1.5 text-xs text-neutral-700 hover:border-blue-400 hover:text-blue-700 disabled:opacity-40"
            >
              {archiving ? "存档中…" : "📦 存为新版本"}
            </button>
          )}
        </div>
        {messages.length > 0 && (
          <div className="mt-2 flex items-center gap-2 text-[11px] text-neutral-500">
            <span>已聊 {messages.filter((m) => m.role === "user").length} 轮</span>
            <Link href="/student/archives" className="text-blue-600 hover:underline">
              提示词生成、交互存档 →
            </Link>
            <span className="text-neutral-500">|</span>
            <span>存档后可复制提示词到豆包/DeepSeek 生成完整 BP</span>
          </div>
        )}
      </div>

      {/* 取证清单面板 —— 学生一眼看见"这节点要交什么、我交了啥、还差啥" */}
      {checklist && checklist.currentNodeKey && (
        <div className="border-b border-neutral-200 bg-neutral-50/60 px-4 py-2.5 sm:px-8">
          <button
            onClick={() => setPanelOpen((v) => !v)}
            className="flex w-full items-center gap-2 text-left"
          >
            <span className="text-sm font-medium text-neutral-800">
              当前要交什么：{checklist.currentNodeLabel}
            </span>
            {(() => {
              const cur = checklist.nodes.find((n) => n.isCurrent);
              const done = cur ? cur.items.filter((i) => i.likelyDone).length : 0;
              const total = cur ? cur.items.length : 0;
              return (
                <span className="rounded-full border border-neutral-300 bg-white px-2 py-0.5 text-[11px] text-neutral-600">
                  疑似已交 {done}/{total} 项
                </span>
              );
            })()}
            <span className="text-[11px] text-neutral-500">
              {panelOpen ? "收起 ▲" : "展开看清单和填法 ▼"}
            </span>
          </button>

          {panelOpen && (
            <div className="mt-2.5 space-y-3">
              {checklist.nodes
                .filter((n) => n.isCurrent || n.items.some((i) => i.likelyDone))
                .map((n) => (
                  <div key={n.key}>
                    <div className="mb-1 text-[11px] font-medium text-neutral-600">
                      {n.label}
                      {n.unlocked ? "（已放行）" : n.isCurrent ? "（当前）" : ""}
                    </div>
                    <div className="space-y-1.5">
                      {n.items.map((it) => (
                        <div
                          key={it.no}
                          className={`rounded-lg border px-3 py-2 ${
                            it.likelyDone
                              ? "border-emerald-200 bg-emerald-50/60"
                              : "border-amber-200 bg-amber-50/50"
                          }`}
                        >
                          <div className="flex items-start gap-2">
                            <span
                              className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] ${
                                it.likelyDone
                                  ? "bg-emerald-600 text-white"
                                  : "bg-amber-600 text-white"
                              }`}
                            >
                              {it.likelyDone ? "✓" : it.no}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-medium text-neutral-800">
                                {it.what}
                              </div>
                              <div className="mt-0.5 text-[11px] leading-relaxed text-neutral-600">
                                交成什么样：{it.how}
                              </div>
                              {it.found.length > 0 && (
                                <div className="mt-1 space-y-0.5">
                                  {it.found.map((f, i) => (
                                    <div
                                      key={i}
                                      className="truncate text-[11px] text-emerald-700"
                                      title={f}
                                    >
                                      你交过：{f}
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              <p className="text-[11px] leading-relaxed text-neutral-500">
                「疑似已交」是按关键词自动匹配的提示，不代表 AI 已认可；最终以 AI 学伴的判定为准。
                你的引用数 {checklist.quoteCount} 条（仅参考，不作放行条件）。
              </p>
            </div>
          )}
        </div>
      )}

      {flash && (
        <div className="mx-4 mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-800 sm:mx-8">
          {flash}
        </div>
      )}

      {/* 消息区 */}
      <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-8">
        {messages.length === 0 ? (
          <div className="mx-auto max-w-2xl rounded-2xl border border-blue-100 bg-blue-50/40 px-6 py-6">
            <div className="mb-1 flex items-center gap-2">
              <span className="text-lg">🤝</span>
              <span className="text-sm font-medium text-neutral-800">AI 学伴的开场</span>
            </div>
            <div className="whitespace-pre-wrap text-sm leading-relaxed text-neutral-700">
              {OPENING.replace(/\*\*(.*?)\*\*/g, "$1")}
            </div>
            <div className="mt-5 flex flex-wrap gap-2">
              {QUICK_STARTS.map((s) => (
                <button
                  key={s}
                  onClick={() => send(s)}
                  disabled={sending}
                  className="rounded-full border border-neutral-300 bg-white px-3.5 py-1.5 text-xs text-neutral-700 hover:border-blue-400 hover:text-blue-700 disabled:opacity-40"
                >
                  {s}
                </button>
              ))}
            </div>
            <div className="mt-4 rounded-xl border border-blue-200 bg-white/70 px-3.5 py-2.5 text-xs leading-relaxed text-neutral-700">
              有微信聊天记录 / 手机笔记 / 截图 / 录音？
              <Link href="/student/materials" className="ml-1 font-medium text-blue-700 underline">
                先导入「我的素材」→
              </Link>
              <span className="block text-neutral-600">然后在输入框旁点「📎 素材」，勾选后随消息一起发给 AI 学伴。</span>
            </div>
          </div>
        ) : (
          <div className="mx-auto max-w-2xl space-y-4">
            {messages.map((m) => {
              const badge = m.role === "assistant" ? tagBadge(m.tag) : null;
              return (
                <div key={m.id} className={m.role === "user" ? "flex justify-end" : ""}>
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-3 ${
                      m.role === "user"
                        ? "bg-blue-600 text-white"
                        : "border border-neutral-200 bg-white"
                    }`}
                  >
                    {m.role === "assistant" && (
                      <div className="mb-1.5 flex items-center gap-2">
                        <span className="text-xs font-medium text-neutral-500">AI 学伴</span>
                        {badge && (
                          <span className={`rounded border px-1.5 py-0.5 text-xs ${badge.cls}`}>
                            {badge.text}
                          </span>
                        )}
                      </div>
                    )}
                    <div
                      className={`whitespace-pre-wrap text-sm leading-relaxed ${
                        m.role === "user" ? "text-white" : "text-neutral-800"
                      }`}
                    >
                      {m.role === "assistant" ? (
                        <AssistantBody content={m.content} />
                      ) : (
                        renderBold(m.content)
                      )}
                    </div>
                    {m.role === "assistant" && !m.rated && (
                      <div className="mt-3 flex items-center gap-1 border-t border-neutral-100 pt-2">
                        <span className="mr-1 text-xs text-neutral-500">这条有帮助吗</span>
                        {[1, 2, 3, 4, 5].map((n) => (
                          <button
                            key={n}
                            onClick={() => rate(m.id, n)}
                            className="h-6 w-6 rounded-full border border-neutral-200 text-xs text-neutral-600 hover:border-amber-400 hover:bg-amber-50 hover:text-amber-700"
                          >
                            {n}
                          </button>
                        ))}
                      </div>
                    )}
                    {m.role === "assistant" && m.rated && (
                      <div className="mt-2 text-xs text-emerald-600">✓ 已评价 · 已入记录卡</div>
                    )}
                  </div>
                </div>
              );
            })}
            {sending && (
              <div className="flex items-center gap-2 text-sm text-neutral-500">
                <span className="flex gap-1">
                  <span className="h-2 w-2 animate-bounce rounded-full bg-neutral-300" />
                  <span
                    className="h-2 w-2 animate-bounce rounded-full bg-neutral-300"
                    style={{ animationDelay: "150ms" }}
                  />
                  <span
                    className="h-2 w-2 animate-bounce rounded-full bg-neutral-300"
                    style={{ animationDelay: "300ms" }}
                  />
                </span>
                AI 学伴在看你的证据…
              </div>
            )}
            <div ref={bottomRef} />
          </div>
        )}
      </div>

      {/* 输入区 */}
      <div className="relative border-t border-neutral-200 bg-white px-4 py-4 sm:px-8">
        {msg && (
          <div className="mx-auto mb-2 max-w-2xl rounded-lg bg-neutral-100 px-3 py-1.5 text-xs text-neutral-700">
            {msg}
          </div>
        )}
        {selectedIds.length > 0 && (
          <div className="mx-auto mb-2 flex max-w-2xl flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-neutral-600">已附带素材：</span>
            {selectedIds.map((id) => {
              const mat = materials.find((m) => m.id === id);
              return (
                <span
                  key={id}
                  className="inline-flex max-w-[70%] items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] text-blue-800"
                >
                  <span className="truncate">📚 {mat?.title ?? "素材"}</span>
                  <button
                    type="button"
                    onClick={() => toggleMaterial(id)}
                    aria-label="移除素材"
                    className="ml-0.5 text-blue-600"
                  >
                    ✕
                  </button>
                </span>
              );
            })}
          </div>
        )}
        <div className="mx-auto flex max-w-2xl flex-col gap-2 sm:flex-row sm:items-end">
          {/* 隐藏镜像：与 textarea 同宽同字体，用来测出内容的真实高度。
              注意不能加 h-0 —— 那会把测量高度钉死为 0 */}
          <div
            ref={mirrorRef}
            aria-hidden="true"
            className="pointer-events-none invisible absolute overflow-hidden whitespace-pre-wrap break-words px-4 py-3 text-sm leading-relaxed"
          />
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              autoGrow(e.target);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send();
              }
            }}
            placeholder="汇报你查到的东西（越具体越好：谁说的、在哪看到的、原话是什么）"
            className="max-h-48 min-h-[84px] w-full min-w-0 resize-none overflow-y-auto rounded-xl border border-neutral-200 px-4 py-3 text-sm leading-relaxed focus:border-blue-400 focus:outline-none sm:flex-1"
            disabled={sending}
            style={{ height: MIN_INPUT_H }}
          />
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPickerOpen(true)}
              disabled={sending}
              className="h-[44px] shrink-0 rounded-xl border border-neutral-300 px-3 text-sm text-neutral-700 hover:border-blue-400 hover:text-blue-700 disabled:opacity-40"
            >
              📎 素材{selectedIds.length > 0 ? ` ${selectedIds.length}` : ""}
            </button>
            <button
              onClick={clearChat}
              className="h-[44px] shrink-0 rounded-xl border border-neutral-200 px-3 text-xs text-neutral-600 hover:bg-neutral-50"
              title="清空对话"
            >
              清空
            </button>
            <button
              onClick={() => send()}
              disabled={sending || !input.trim()}
              className="h-[44px] flex-1 shrink-0 rounded-xl bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-40 sm:flex-none sm:px-6"
            >
              {sending ? "…" : "发送"}
            </button>
          </div>
        </div>
        <p className="mx-auto mt-1.5 hidden max-w-2xl text-right text-[11px] text-neutral-500 sm:block">
          Enter 发送 · Shift+Enter 换行
        </p>
      </div>

      {/* 素材选择弹层（手机从底部弹出，桌面居中） */}
      {pickerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center"
          onClick={() => setPickerOpen(false)}
        >
          <div
            role="dialog"
            aria-label="选择素材"
            className="max-h-[75dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <div className="text-sm font-semibold text-neutral-900">选择要附带给 AI 的素材</div>
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                className="rounded-lg border border-neutral-200 px-2.5 py-1.5 text-xs text-neutral-700"
              >
                完成
              </button>
            </div>
            {materials.length === 0 ? (
              <div className="rounded-xl border border-dashed border-neutral-300 px-4 py-6 text-center text-sm text-neutral-600">
                还没有素材。
                <Link href="/student/materials" className="ml-1 text-blue-700 underline">
                  去「我的素材」导入 →
                </Link>
              </div>
            ) : (
              <ul className="space-y-2">
                {materials.map((m) => {
                  const on = selectedIds.includes(m.id);
                  return (
                    <li key={m.id}>
                      <button
                        type="button"
                        onClick={() => toggleMaterial(m.id)}
                        className={`flex w-full items-start gap-3 rounded-xl border px-3 py-2.5 text-left ${
                          on ? "border-blue-400 bg-blue-50" : "border-neutral-200 bg-white"
                        }`}
                      >
                        <span
                          className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border text-xs ${
                            on
                              ? "border-blue-600 bg-blue-600 text-white"
                              : "border-neutral-300 text-transparent"
                          }`}
                        >
                          ✓
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-neutral-900">
                            {m.title}
                          </span>
                          <span className="mt-0.5 block text-[11px] text-neutral-600">
                            {m.charCount} 字 · {m.preview}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            <p className="mt-3 text-[11px] leading-relaxed text-neutral-600">
              最多同时附带 5 条素材，每条最多带入 6000 字。素材内容会随这条消息一起发给 AI。
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
