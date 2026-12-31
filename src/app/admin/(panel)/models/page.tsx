"use client";
import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/ui";
import {
  PROVIDER_PRESETS,
  CUSTOM_PROVIDER_KEY,
  findPreset,
  findPresetByBaseUrl,
} from "@/lib/model-presets";

interface ChannelRow {
  id: string;
  name: string;
  baseUrl: string;
  apiKeyHint: string;
  model: string;
  priority: number;
  enabled: number;
  note: string | null;
  createdAt: string;
  updatedAt: string;
}

interface ChannelsData {
  channels: ChannelRow[];
  activeSource: "db" | "env" | "none";
  activeChannelIds: string[];
  activeChannelNames: string[];
}

interface FormState {
  id: string | null;
  provider: string;
  name: string;
  baseUrl: string;
  apiKey: string;
  model: string;
  priority: string;
  enabled: boolean;
  note: string;
}

/** 默认选第一个供应商（阿里云百炼），地址与模型名随供应商自动带出 */
function makeEmptyForm(): FormState {
  const p = PROVIDER_PRESETS[0];
  return {
    id: null,
    provider: p.key,
    name: p.label,
    baseUrl: p.baseUrl,
    apiKey: "",
    model: p.defaultModel,
    priority: "10",
    enabled: true,
    note: "",
  };
}

/** 切换供应商：名称 / 接口地址 / 模型名三项自动换成该供应商预设；选「其他」保留手填 */
function applyProvider(f: FormState, key: string): FormState {
  const p = findPreset(key);
  if (p) {
    return { ...f, provider: key, name: p.label, baseUrl: p.baseUrl, model: p.defaultModel };
  }
  return { ...f, provider: CUSTOM_PROVIDER_KEY };
}

const inputCls =
  "w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm text-neutral-900 outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-100";

export default function AdminModelsPage() {
  const [data, setData] = useState<ChannelsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [form, setForm] = useState<FormState>(makeEmptyForm);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formMsg, setFormMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<Record<string, string>>({});
  const [listMsg, setListMsg] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/admin/channels");
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setError(json.error || "加载失败");
        setData(null);
      } else {
        setData(json.data);
      }
    } catch {
      setError("网络错误，加载失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  const currentPreset = findPreset(form.provider);
  const isCustom = form.provider === CUSTOM_PROVIDER_KEY;

  function startEdit(c: ChannelRow) {
    const p = findPresetByBaseUrl(c.baseUrl);
    setForm({
      id: c.id,
      provider: p ? p.key : CUSTOM_PROVIDER_KEY,
      name: c.name,
      baseUrl: c.baseUrl,
      apiKey: "",
      model: c.model,
      priority: String(c.priority),
      enabled: c.enabled === 1,
      note: c.note || "",
    });
    setShowAdvanced(true);
    setFormMsg(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setFormMsg(null);
    if (!form.apiKey.trim() && !form.id) {
      setFormMsg({ kind: "err", text: "请填写 API Key" });
      return;
    }
    if (isCustom) {
      if (!form.baseUrl.trim() || !form.model.trim()) {
        setFormMsg({ kind: "err", text: "选择「其他」时，请在高级选项里填写接口地址和模型名称" });
        return;
      }
    }
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        provider: form.provider,
        name: form.name.trim(),
        baseUrl: form.baseUrl.trim(),
        model: form.model.trim(),
        priority: Number(form.priority),
        enabled: form.enabled,
        note: form.note.trim(),
      };
      if (form.apiKey.trim()) payload.apiKey = form.apiKey.trim();

      const res = await fetch(
        form.id ? `/api/admin/channels/${form.id}` : "/api/admin/channels",
        {
          method: form.id ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setFormMsg({ kind: "err", text: json.error || "保存失败" });
        return;
      }
      const d = (json.data || {}) as { model?: string; modelNote?: string };
      const used = d.model ? `，使用模型「${d.model}」` : "";
      const noteText = d.modelNote ? `（${d.modelNote}）` : "";
      const wasEdit = Boolean(form.id);
      setForm(makeEmptyForm());
      setShowAdvanced(false);
      setFormMsg({
        kind: "ok",
        text: `${wasEdit ? "通道已更新" : "通道已新增"}${used}${noteText}`,
      });
      await load();
    } catch {
      setFormMsg({ kind: "err", text: "网络错误，保存失败" });
    } finally {
      setSaving(false);
    }
  }

  async function testSaved(c: ChannelRow) {
    setTestingId(c.id);
    setTestResults((r) => ({ ...r, [c.id]: "测试中…" }));
    try {
      const res = await fetch("/api/admin/channels/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: c.id }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setTestResults((r) => ({ ...r, [c.id]: json.error || "测试失败" }));
      } else {
        const d = json.data as { reachable: boolean; detail: string };
        setTestResults((r) => ({
          ...r,
          [c.id]: `${d.reachable ? "✅ " : "❌ "}${d.detail}`,
        }));
      }
    } catch {
      setTestResults((r) => ({ ...r, [c.id]: "❌ 网络错误" }));
    } finally {
      setTestingId(null);
    }
  }

  async function toggleEnabled(c: ChannelRow) {
    const res = await fetch(`/api/admin/channels/${c.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: c.enabled !== 1 }),
    });
    const json = await res.json();
    if (!res.ok || !json.ok) {
      setListMsg(json.error || "操作失败");
      return;
    }
    setListMsg("");
    await load();
  }

  async function remove(c: ChannelRow) {
    if (!window.confirm(`确定删除通道「${c.name}」？删除后无法恢复。`)) return;
    const res = await fetch(`/api/admin/channels/${c.id}`, { method: "DELETE" });
    const json = await res.json();
    if (!res.ok || !json.ok) {
      setListMsg(json.error || "删除失败");
      return;
    }
    if (form.id === c.id) {
      setForm(makeEmptyForm());
      setShowAdvanced(false);
    }
    setListMsg("");
    await load();
  }

  return (
    <div className="px-4 py-6 sm:px-8 sm:py-10">
      <div className="mx-auto max-w-4xl">
        <PageHeader
          title="模型配置"
          subtitle="选供应商、填密钥即可新增。系统自动填写接口地址并从平台可用列表里识别模型名；调用时按优先级从小到大依次尝试，一条欠费、密钥失效或被限流会自动切到下一条。"
        />

        {loading ? (
          <div className="text-sm text-neutral-500">加载中…</div>
        ) : error ? (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        ) : data ? (
          <div className="space-y-6">
            {/* 当前生效状态 */}
            {data.activeSource === "none" ? (
              <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                ⚠️ 当前没有可用的模型通道，学生在 AI 学伴里会看到「AI 服务未配置」。
                请在下方新增一条通道并保持启用。
              </div>
            ) : data.activeSource === "env" ? (
              <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
                当前生效的是服务器环境变量里的旧配置（{data.activeChannelNames.length} 条）。
                下方只要有一条「启用」的通道，就会改用下方通道列表，环境变量配置自动停用。
              </div>
            ) : (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
                当前生效：{data.activeChannelNames.length} 条启用通道，第一顺位「
                {data.activeChannelNames[0] ?? "—"}」。调用失败会自动顺延到下一条。
              </div>
            )}

            {/* 新增 / 编辑表单 */}
            <form
              onSubmit={save}
              className="rounded-xl border border-neutral-200 bg-white p-5"
            >
              <div className="flex items-center justify-between">
                <div className="text-sm font-medium text-neutral-800">
                  {form.id ? "编辑通道" : "新增通道"}
                </div>
                {form.id ? (
                  <button
                    type="button"
                    onClick={() => {
                      setForm(makeEmptyForm());
                      setShowAdvanced(false);
                      setFormMsg(null);
                    }}
                    className="text-xs text-neutral-500 hover:text-neutral-800"
                  >
                    取消编辑
                  </button>
                ) : null}
              </div>

              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-neutral-600" htmlFor="ch-provider">
                    模型供应商
                  </label>
                  <select
                    id="ch-provider"
                    value={form.provider}
                    onChange={(e) => setForm((f) => applyProvider(f, e.target.value))}
                    className={inputCls}
                  >
                    {PROVIDER_PRESETS.map((p) => (
                      <option key={p.key} value={p.key}>
                        {p.label}
                      </option>
                    ))}
                    <option value={CUSTOM_PROVIDER_KEY}>其他（手动填写地址和模型名）</option>
                  </select>
                  <div className="mt-1 text-xs text-neutral-500">
                    {currentPreset ? currentPreset.keyHint : "自行填写 OpenAI 兼容接口地址与模型名称"}
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-neutral-600" htmlFor="ch-key">
                    API Key {form.id ? "（留空表示不修改现有密钥）" : ""}
                  </label>
                  <input
                    id="ch-key"
                    type="password"
                    autoComplete="new-password"
                    value={form.apiKey}
                    onChange={(e) => set("apiKey", e.target.value)}
                    placeholder={form.id ? "留空则不修改" : "粘贴该平台的 API Key"}
                    className={inputCls}
                  />
                  <div className="mt-1 text-xs text-neutral-500">
                    密钥加密保存，页面只显示尾号；保存时会自动校验密钥并识别模型。
                  </div>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                <button
                  type="button"
                  onClick={() => setShowAdvanced((v) => !v)}
                  className="text-violet-700 hover:underline"
                >
                  {showAdvanced ? "收起高级选项" : "高级选项（改名称 / 地址 / 模型名 / 优先级）"}
                </button>
                {!showAdvanced && !isCustom ? (
                  <span className="text-neutral-500">
                    接口地址与模型名已按所选供应商自动填好
                    {form.model ? `（预设模型：${form.model}）` : ""}
                  </span>
                ) : null}
              </div>

              {showAdvanced ? (
                <div className="mt-3 grid grid-cols-1 gap-4 border-t border-neutral-100 pt-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-neutral-600" htmlFor="ch-name">
                      通道名称
                    </label>
                    <input
                      id="ch-name"
                      value={form.name}
                      onChange={(e) => set("name", e.target.value)}
                      placeholder="自动使用供应商名称，可改"
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-neutral-600" htmlFor="ch-model">
                      模型名称
                    </label>
                    <input
                      id="ch-model"
                      value={form.model}
                      onChange={(e) => set("model", e.target.value)}
                      placeholder="留空或填错都会按平台可用列表自动识别"
                      className={inputCls}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-medium text-neutral-600" htmlFor="ch-url">
                      接口地址（OpenAI 兼容 baseUrl，不含 /chat/completions）
                    </label>
                    <input
                      id="ch-url"
                      value={form.baseUrl}
                      onChange={(e) => set("baseUrl", e.target.value)}
                      placeholder="选择供应商后自动填好"
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-neutral-600" htmlFor="ch-prio">
                      优先级（数字越小越先用）
                    </label>
                    <input
                      id="ch-prio"
                      type="number"
                      min={0}
                      max={999}
                      value={form.priority}
                      onChange={(e) => set("priority", e.target.value)}
                      className={inputCls}
                    />
                  </div>
                  <div className="flex items-end">
                    <label className="flex items-center gap-2 text-sm text-neutral-700">
                      <input
                        type="checkbox"
                        checked={form.enabled}
                        onChange={(e) => set("enabled", e.target.checked)}
                        className="h-4 w-4 accent-violet-600"
                      />
                      启用该通道
                    </label>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-medium text-neutral-600" htmlFor="ch-note">
                      备注（可选）
                    </label>
                    <input
                      id="ch-note"
                      value={form.note}
                      onChange={(e) => set("note", e.target.value)}
                      placeholder="如：账号归属、余额提醒"
                      className={inputCls}
                    />
                  </div>
                </div>
              ) : null}

              {formMsg ? (
                <div
                  className={`mt-3 rounded-lg px-3 py-2 text-sm ${
                    formMsg.kind === "ok"
                      ? "border border-emerald-200 bg-emerald-50 text-emerald-800"
                      : "border border-red-200 bg-red-50 text-red-700"
                  }`}
                >
                  {formMsg.text}
                </div>
              ) : null}

              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-violet-600 px-4 py-2 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-60"
                >
                  {saving ? "识别模型中…" : form.id ? "保存修改" : "新增通道"}
                </button>
              </div>
            </form>

            {/* 通道列表 */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <div className="text-sm font-medium text-neutral-800">
                  通道列表（{data.channels.length}）
                </div>
                {listMsg ? <div className="text-xs text-red-600">{listMsg}</div> : null}
              </div>
              {data.channels.length === 0 ? (
                <div className="rounded-xl border border-dashed border-neutral-300 bg-white px-6 py-10 text-center text-sm text-neutral-500">
                  还没有配置通道。选好供应商、填入 API Key，点「新增通道」即可。
                </div>
              ) : (
                <div className="space-y-3">
                  {data.channels.map((c) => {
                    const active = data.activeSource === "db" && data.activeChannelIds.includes(c.id);
                    const testText = testResults[c.id];
                    return (
                      <div
                        key={c.id}
                        className={`rounded-xl border bg-white p-4 ${
                          active ? "border-emerald-300" : "border-neutral-200"
                        }`}
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <div className="text-sm font-medium text-neutral-900">{c.name}</div>
                          <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-xs text-neutral-600">
                            优先级 {c.priority}
                          </span>
                          {c.enabled === 1 ? (
                            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-emerald-800">
                              已启用
                            </span>
                          ) : (
                            <span className="rounded-full bg-neutral-200 px-2 py-0.5 text-xs text-neutral-700">
                              已停用
                            </span>
                          )}
                          {active ? (
                            <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-xs text-white">
                              当前生效
                            </span>
                          ) : null}
                        </div>
                        <div className="mt-2 grid grid-cols-1 gap-1 text-xs text-neutral-600 sm:grid-cols-2">
                          <div>模型：{c.model}</div>
                          <div>密钥：{c.apiKeyHint}</div>
                          <div className="break-all sm:col-span-2">地址：{c.baseUrl}</div>
                          {c.note ? <div className="sm:col-span-2">备注：{c.note}</div> : null}
                        </div>
                        {testText ? (
                          <div className="mt-2 break-all rounded-lg bg-neutral-50 px-3 py-2 text-xs text-neutral-700">
                            {testText}
                          </div>
                        ) : null}
                        <div className="mt-3 flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => startEdit(c)}
                            className="rounded-lg border border-neutral-300 px-3 py-1.5 text-xs text-neutral-700 hover:bg-neutral-50"
                          >
                            编辑
                          </button>
                          <button
                            type="button"
                            onClick={() => testSaved(c)}
                            disabled={testingId === c.id}
                            className="rounded-lg border border-neutral-300 px-3 py-1.5 text-xs text-neutral-700 hover:bg-neutral-50 disabled:opacity-60"
                          >
                            {testingId === c.id ? "测试中…" : "测试连接"}
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleEnabled(c)}
                            className="rounded-lg border border-neutral-300 px-3 py-1.5 text-xs text-neutral-700 hover:bg-neutral-50"
                          >
                            {c.enabled === 1 ? "停用" : "启用"}
                          </button>
                          <button
                            type="button"
                            onClick={() => remove(c)}
                            className="rounded-lg border border-red-200 px-3 py-1.5 text-xs text-red-700 hover:bg-red-50"
                          >
                            删除
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-neutral-200 bg-white p-4 text-xs leading-relaxed text-neutral-600">
              新增通道只需两步：① 选供应商；② 填该供应商的 API Key，点「新增通道」。
              接口地址与模型名自动填好（模型名以平台实时可用列表为准，填错会被自动纠正）；
              只有供应商不在列表里时才需要展开「高级选项」手填地址和模型名。
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
