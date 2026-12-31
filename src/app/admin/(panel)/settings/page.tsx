"use client";
import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/ui";

interface AccessStatus {
  configured: boolean;
  source: "db" | "env" | "none";
}

interface SettingsData {
  settings: {
    task_repeat_threshold: number;
    sequence_gate_enabled: boolean;
    quote_gate_enabled: boolean;
    quote_gate_threshold: number;
    history_message_limit: number;
    guard_extra_instruction: string;
  };
  accessCodes: { teacher: AccessStatus; admin: AccessStatus };
}

interface FormState {
  task_repeat_threshold: string;
  sequence_gate_enabled: boolean;
  quote_gate_enabled: boolean;
  quote_gate_threshold: string;
  history_message_limit: string;
  guard_extra_instruction: string;
}

const inputCls =
  "w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm text-neutral-900 outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-100";

function sourceLabel(s: AccessStatus): string {
  if (!s.configured) return "未配置（该端无法登录）";
  return s.source === "db"
    ? "已配置 · 来自后台设置"
    : "已配置 · 来自服务器环境变量";
}

export default function AdminSettingsPage() {
  const [data, setData] = useState<SettingsData | null>(null);
  const [form, setForm] = useState<FormState | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [newCodes, setNewCodes] = useState<{ teacher: string; admin: string }>({
    teacher: "",
    admin: "",
  });
  const [codeMsg, setCodeMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/admin/settings");
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setError(json.error || "加载失败");
        return;
      }
      const d = json.data as SettingsData;
      setData(d);
      setForm({
        task_repeat_threshold: String(d.settings.task_repeat_threshold),
        sequence_gate_enabled: d.settings.sequence_gate_enabled,
        quote_gate_enabled: d.settings.quote_gate_enabled,
        quote_gate_threshold: String(d.settings.quote_gate_threshold),
        history_message_limit: String(d.settings.history_message_limit),
        guard_extra_instruction: d.settings.guard_extra_instruction,
      });
    } catch {
      setError("网络错误，加载失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    setMsg(null);
    setSaving(true);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          task_repeat_threshold: Number(form.task_repeat_threshold),
          sequence_gate_enabled: form.sequence_gate_enabled,
          quote_gate_enabled: form.quote_gate_enabled,
          quote_gate_threshold: Number(form.quote_gate_threshold),
          history_message_limit: Number(form.history_message_limit),
          guard_extra_instruction: form.guard_extra_instruction,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setMsg({ kind: "err", text: json.error || "保存失败" });
        return;
      }
      setMsg({ kind: "ok", text: "已保存，下一轮对话立即生效" });
      await load();
    } catch {
      setMsg({ kind: "err", text: "网络错误，保存失败" });
    } finally {
      setSaving(false);
    }
  }

  async function changeCode(role: "teacher" | "admin") {
    setCodeMsg(null);
    const code = newCodes[role].trim();
    if (code.length < 6) {
      setCodeMsg({ kind: "err", text: "口令至少 6 位" });
      return;
    }
    try {
      const res = await fetch("/api/admin/access-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role, code }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setCodeMsg({ kind: "err", text: json.error || "修改失败" });
        return;
      }
      setNewCodes((c) => ({ ...c, [role]: "" }));
      setCodeMsg({
        kind: "ok",
        text: `${role === "teacher" ? "教师" : "管理员"}口令已修改（存为哈希，不存明文）。下次登录用新口令。`,
      });
      await load();
    } catch {
      setCodeMsg({ kind: "err", text: "网络错误，修改失败" });
    }
  }

  if (loading && !form) {
    return (
      <div className="px-4 py-6 sm:px-8 sm:py-10">
        <div className="mx-auto max-w-3xl text-sm text-neutral-500">加载中…</div>
      </div>
    );
  }
  if (error || !form || !data) {
    return (
      <div className="px-4 py-6 sm:px-8 sm:py-10">
        <div className="mx-auto max-w-3xl rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error || "加载失败"}
        </div>
      </div>
    );
  }

  return (
    <div className="px-4 py-6 sm:px-8 sm:py-10">
      <div className="mx-auto max-w-3xl space-y-8">
        <PageHeader
          title="闸门与阈值"
          subtitle="调整守门人 AI 的判定门槛与提示词补充要求。保存后下一轮学生对话立即生效，无需重启服务。"
        />

        <form onSubmit={save} className="space-y-6">
          <div className="rounded-xl border border-neutral-200 bg-white p-5">
            <div className="text-sm font-medium text-neutral-800">任务去重</div>
            <div className="mt-3">
              <label className="mb-1 block text-xs font-medium text-neutral-600" htmlFor="s-threshold">
                任务重复判定阈值（0.30 ~ 1.00，默认 0.68）
              </label>
              <input
                id="s-threshold"
                type="number"
                step="0.01"
                min="0.3"
                max="1"
                value={form.task_repeat_threshold}
                onChange={(e) =>
                  setForm({ ...form, task_repeat_threshold: e.target.value })
                }
                className={inputCls}
              />
              <div className="mt-1 text-xs text-neutral-500">
                新任务与上一轮任务相似度 ≥ 此值，判定为「重复派单」，系统会要求 AI 换地点/人群/问法/交付物并重跑一次。
                调高＝更宽松（更容易放过相似任务）；调低＝更严格（更容易触发重跑）。
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-neutral-200 bg-white p-5">
            <div className="text-sm font-medium text-neutral-800">硬闸门</div>
            <div className="mt-4 space-y-4">
              <label className="flex items-start gap-3 text-sm text-neutral-800">
                <input
                  type="checkbox"
                  checked={form.sequence_gate_enabled}
                  onChange={(e) =>
                    setForm({ ...form, sequence_gate_enabled: e.target.checked })
                  }
                  className="mt-0.5 h-4 w-4 accent-violet-600"
                />
                <span>
                  顺序闸门
                  <span className="mt-0.5 block text-xs font-normal text-neutral-500">
                    只允许逐级放行：目标客户 → 价值主张 → 收入模式 → 关键指标 → 竞争壁垒。关闭后仍由 AI 按判据表判断，但系统不再强制拦越级放行。
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-3 text-sm text-neutral-800">
                <input
                  type="checkbox"
                  checked={form.quote_gate_enabled}
                  onChange={(e) =>
                    setForm({ ...form, quote_gate_enabled: e.target.checked })
                  }
                  className="mt-0.5 h-4 w-4 accent-violet-600"
                />
                <span>
                  原话数量硬闸门（2026-11-04 起默认停用）
                  <span className="mt-0.5 block text-xs font-normal text-neutral-500">
                    启用后：目标客户节点放行前，系统强制统计学生提交内容里带引号的原话条数。注意它只数引号、不看来源，曾造成「网上抄 4 句放行、真采访写成总结被卡」的倒挂，如无必要建议保持关闭。
                  </span>
                </span>
              </label>

              <div>
                <label className="mb-1 block text-xs font-medium text-neutral-600" htmlFor="s-quote">
                  原话条数门槛（1 ~ 20，默认 3）
                </label>
                <input
                  id="s-quote"
                  type="number"
                  min="1"
                  max="20"
                  value={form.quote_gate_threshold}
                  onChange={(e) =>
                    setForm({ ...form, quote_gate_threshold: e.target.value })
                  }
                  className={inputCls}
                />
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-neutral-200 bg-white p-5">
            <div className="text-sm font-medium text-neutral-800">对话上下文与提示词</div>
            <div className="mt-4 space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-neutral-600" htmlFor="s-history">
                  每次调用带入的历史消息条数（2 ~ 60，默认 20）
                </label>
                <input
                  id="s-history"
                  type="number"
                  min="2"
                  max="60"
                  value={form.history_message_limit}
                  onChange={(e) =>
                    setForm({ ...form, history_message_limit: e.target.value })
                  }
                  className={inputCls}
                />
                <div className="mt-1 text-xs text-neutral-500">
                  调小可省 token，但 AI 容易忘记前几轮派过的任务；调大会增加调用费用。
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-neutral-600" htmlFor="s-extra">
                  教师补充指令（追加到守门人系统提示末尾，可留空）
                </label>
                <textarea
                  id="s-extra"
                  rows={5}
                  value={form.guard_extra_instruction}
                  onChange={(e) =>
                    setForm({ ...form, guard_extra_instruction: e.target.value })
                  }
                  placeholder="例：本学期重点考察「本地一手证据」，对只在网上查找的资料一律要求补现场访谈。"
                  className={`${inputCls} min-h-[120px] resize-y`}
                />
                <div className="mt-1 text-xs text-neutral-500">
                  仅影响 AI 学伴（守门人）对话；不会改动判据表原文。建议用一两句可执行的要求。
                </div>
              </div>
            </div>
          </div>

          {msg ? (
            <div
              className={`rounded-lg px-3 py-2 text-sm ${
                msg.kind === "ok"
                  ? "border border-emerald-200 bg-emerald-50 text-emerald-800"
                  : "border border-red-200 bg-red-50 text-red-700"
              }`}
            >
              {msg.text}
            </div>
          ) : null}

          <div>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-violet-600 px-4 py-2 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-60"
            >
              {saving ? "保存中…" : "保存设置"}
            </button>
          </div>
        </form>

        <div className="rounded-xl border border-neutral-200 bg-white p-5">
          <div className="text-sm font-medium text-neutral-800">登录口令</div>
          <div className="mt-1 text-xs text-neutral-500">
            教师口令用于进入教师工作台；管理员口令用于进入本后台。修改后立即生效，旧口令作废。
          </div>

          {(["teacher", "admin"] as const).map((role) => (
            <div key={role} className="mt-4 border-t border-neutral-100 pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm text-neutral-800">
                  {role === "teacher" ? "教师端口令" : "管理后台口令"}
                </div>
                <div className="text-xs text-neutral-600">
                  {sourceLabel(data.accessCodes[role])}
                </div>
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                <input
                  type="password"
                  autoComplete="new-password"
                  value={newCodes[role]}
                  onChange={(e) =>
                    setNewCodes((c) => ({ ...c, [role]: e.target.value }))
                  }
                  placeholder="输入新口令（至少 6 位）"
                  className={`${inputCls} max-w-xs flex-1`}
                />
                <button
                  type="button"
                  onClick={() => changeCode(role)}
                  className="rounded-lg border border-neutral-300 px-4 py-2 text-sm text-neutral-700 hover:bg-neutral-50"
                >
                  修改{role === "teacher" ? "教师" : "管理员"}口令
                </button>
              </div>
            </div>
          ))}

          {codeMsg ? (
            <div
              className={`mt-4 rounded-lg px-3 py-2 text-sm ${
                codeMsg.kind === "ok"
                  ? "border border-emerald-200 bg-emerald-50 text-emerald-800"
                  : "border border-red-200 bg-red-50 text-red-700"
              }`}
            >
              {codeMsg.text}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
