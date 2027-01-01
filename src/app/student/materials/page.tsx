"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { PageHeader } from "@/components/ui";

interface MaterialItem {
  id: string;
  title: string;
  preview: string;
  charCount: number;
  sourceType: string;
  sourceMeta: string | null;
  createdAt: string;
  updatedAt: string;
}

const SOURCE_BADGE: Record<string, { icon: string; label: string; cls: string }> = {
  paste: { icon: "📋", label: "粘贴", cls: "bg-neutral-100 text-neutral-700" },
  file: { icon: "📄", label: "文件", cls: "bg-blue-50 text-blue-700" },
  image: { icon: "🖼", label: "图片", cls: "bg-emerald-50 text-emerald-700" },
  audio: { icon: "🎙", label: "录音", cls: "bg-violet-50 text-violet-700" },
};

function fmtTime(iso: string): string {
  if (!iso) return "";
  return `${iso.slice(5, 10)} ${iso.slice(11, 16)}`;
}

/**
 * 我的素材（2027-01-01）
 * 学生把微信聊天记录/收藏、手机笔记、截图、录音导入成文字素材：
 *  - 粘贴文字（微信长按复制 → 直接粘）；
 *  - 拍照/相册（截图 → 视觉模型识别文字）；
 *  - 文件（txt / md / docx / pdf）与音频（mp3 / m4a / wav…）上传；
 *  - 网页直接录音（仅 HTTPS 安全上下文可用，HTTP 下提示改用手机录音机录后上传）。
 */
export default function MaterialsPage() {
  const [items, setItems] = useState<MaterialItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteTitle, setPasteTitle] = useState("");
  const [pasteContent, setPasteContent] = useState("");

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editContent, setEditContent] = useState("");
  const [editBusy, setEditBusy] = useState(false);

  const [canRecord, setCanRecord] = useState(false);
  const [recording, setRecording] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const photoInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/materials");
      const json = await res.json();
      if (json.ok) setItems(json.data.materials);
      else setErr(json.error || "加载素材失败");
    } catch {
      setErr("网络异常，未能加载素材");
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    // 直接录音只在安全上下文（HTTPS 或 localhost）可用；HTTP 下浏览器不给麦克风
    const ok =
      typeof window !== "undefined" &&
      window.isSecureContext &&
      typeof navigator !== "undefined" &&
      Boolean(navigator.mediaDevices?.getUserMedia) &&
      typeof MediaRecorder !== "undefined";
    setCanRecord(ok);
  }, []);

  function flash(text: string) {
    setNotice(text);
    setTimeout(() => setNotice(""), 4000);
  }

  function fail(text: string) {
    setErr(text);
    setTimeout(() => setErr(""), 8000);
  }

  /** 上传一个文件（图片/文档/音频），服务端解析成文字后入库 */
  async function uploadFile(file: File) {
    if (busy) return;
    const isAudio = file.type.startsWith("audio/") || /\.(mp3|wav|m4a|aac|ogg|opus|webm|amr|flac)$/i.test(file.name);
    const isImage = file.type.startsWith("image/") || /\.(jpg|jpeg|png|webp|gif|bmp|heic)$/i.test(file.name);
    setErr(null);
    setBusy(
      isAudio
        ? "正在把录音转成文字（约 5–20 秒）…"
        : isImage
          ? "正在识别图片里的文字（约 5–20 秒）…"
          : "正在读取文件文字…"
    );
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/materials", { method: "POST", body: fd });
      const json = await res.json();
      if (!json.ok) {
        fail(json.error || "导入失败");
      } else {
        flash(`✓ 已导入「${json.data.title}」（${json.data.charCount} 字）`);
        await load();
      }
    } catch {
      fail("网络异常，请重试");
    }
    setBusy(null);
  }

  function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (f) uploadFile(f);
  }

  async function savePaste() {
    if (busy) return;
    if (!pasteContent.trim()) {
      fail("请先粘贴或输入文字");
      return;
    }
    setErr(null);
    setBusy("正在保存…");
    try {
      const res = await fetch("/api/materials", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: pasteTitle, content: pasteContent }),
      });
      const json = await res.json();
      if (!json.ok) {
        fail(json.error || "保存失败");
      } else {
        flash(`✓ 已保存「${json.data.title}」（${json.data.charCount} 字）`);
        setPasteTitle("");
        setPasteContent("");
        setPasteOpen(false);
        await load();
      }
    } catch {
      fail("网络异常，请重试");
    }
    setBusy(null);
  }

  async function openEdit(id: string) {
    setErr(null);
    try {
      const res = await fetch(`/api/materials/${id}`);
      const json = await res.json();
      if (!json.ok) {
        fail(json.error || "读取素材失败");
        return;
      }
      setEditingId(id);
      setEditTitle(json.data.material.title);
      setEditContent(json.data.material.content);
    } catch {
      fail("网络异常，请重试");
    }
  }

  async function saveEdit() {
    if (!editingId || editBusy) return;
    if (!editContent.trim()) {
      fail("内容不能为空");
      return;
    }
    setEditBusy(true);
    try {
      const res = await fetch(`/api/materials/${editingId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: editTitle, content: editContent }),
      });
      const json = await res.json();
      if (!json.ok) {
        fail(json.error || "保存失败");
      } else {
        setEditingId(null);
        flash("✓ 已保存修改");
        await load();
      }
    } catch {
      fail("网络异常，请重试");
    }
    setEditBusy(false);
  }

  async function removeItem(id: string, title: string) {
    if (!confirm(`删除素材「${title}」？删除后不能恢复。`)) return;
    try {
      const res = await fetch(`/api/materials/${id}`, { method: "DELETE" });
      const json = await res.json();
      if (!json.ok) fail(json.error || "删除失败");
      else {
        if (editingId === id) setEditingId(null);
        flash("✓ 已删除");
        await load();
      }
    } catch {
      fail("网络异常，请重试");
    }
  }

  async function startRecord() {
    if (recording || busy) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      const rec = new MediaRecorder(stream);
      recorderRef.current = rec;
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: rec.mimeType || "audio/webm" });
        streamRef.current?.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        recorderRef.current = null;
        setRecording(false);
        if (blob.size > 0) {
          uploadFile(new File([blob], `网页录音-${Date.now()}.webm`, { type: blob.type }));
        }
      };
      rec.start();
      setRecording(true);
      setErr(null);
    } catch (e) {
      fail(`无法打开麦克风（${e instanceof Error ? e.message : "浏览器未授权"}）`);
    }
  }

  function stopRecord() {
    recorderRef.current?.stop();
  }

  const btnBase =
    "flex min-h-[48px] items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-medium transition-colors disabled:opacity-50";

  return (
    <div className="px-4 py-6 sm:px-8 sm:py-10">
      <PageHeader
        title="我的素材"
        badge={items.length > 0 ? `${items.length} 条` : undefined}
        subtitle="把微信聊天记录、手机笔记、截图、录音变成文字素材；在 AI 学伴里勾选素材，就能随消息一起发给它。"
      />

      {notice && (
        <div className="mb-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">
          {notice}
        </div>
      )}
      {err && (
        <div className="mb-3 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
          {err}
        </div>
      )}

      {/* 导入区 */}
      <div className="rounded-2xl border border-neutral-200 bg-white p-4">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setPasteOpen((v) => !v)}
            disabled={Boolean(busy)}
            className={`${btnBase} border-neutral-300 bg-white text-neutral-800 active:bg-neutral-50`}
          >
            📋 {pasteOpen ? "收起粘贴框" : "粘贴文字"}
          </button>
          <button
            type="button"
            onClick={() => photoInputRef.current?.click()}
            disabled={Boolean(busy)}
            className={`${btnBase} border-neutral-300 bg-white text-neutral-800 active:bg-neutral-50`}
          >
            📷 拍照 / 相册
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={Boolean(busy)}
            className={`${btnBase} border-neutral-300 bg-white text-neutral-800 active:bg-neutral-50`}
          >
            📄 文件（Word/PDF/文本）
          </button>
          <button
            type="button"
            onClick={() => audioInputRef.current?.click()}
            disabled={Boolean(busy)}
            className={`${btnBase} border-neutral-300 bg-white text-neutral-800 active:bg-neutral-50`}
          >
            🎵 音频（录音文件）
          </button>
          {canRecord && (
            <button
              type="button"
              onClick={recording ? stopRecord : startRecord}
              disabled={Boolean(busy)}
              className={`${btnBase} col-span-2 ${
                recording
                  ? "border-red-300 bg-red-50 text-red-700"
                  : "border-blue-300 bg-blue-50 text-blue-700"
              }`}
            >
              {recording ? "■ 停止录音并转文字" : "🎙 直接录音（点一下开始）"}
            </button>
          )}
        </div>

        <input
          ref={photoInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={onPick}
        />
        <input
          ref={fileInputRef}
          type="file"
          accept=".txt,.md,.csv,.json,.docx,.pdf,text/plain,text/markdown,application/pdf"
          className="hidden"
          onChange={onPick}
        />
        <input
          ref={audioInputRef}
          type="file"
          accept="audio/*"
          className="hidden"
          onChange={onPick}
        />

        {busy && (
          <div className="mt-3 rounded-xl bg-blue-50 px-3 py-2.5 text-sm text-blue-800">
            ⏳ {busy}
          </div>
        )}

        {!canRecord && (
          <p className="mt-3 text-xs leading-relaxed text-neutral-500">
            提示：当前不是 HTTPS 访问，浏览器不允许网页直接开麦克风。请用手机自带「录音机」录好后，点「🎵 音频」上传；
            微信语音请长按语音消息「转文字」，再复制到「📋 粘贴文字」。
          </p>
        )}

        {/* 粘贴文字 */}
        {pasteOpen && (
          <div className="mt-3 rounded-xl border border-neutral-200 bg-neutral-50/60 p-3">
            <label className="mb-1 block text-xs font-medium text-neutral-700" htmlFor="mat-title">
              标题（可不填，默认按时间命名）
            </label>
            <input
              id="mat-title"
              value={pasteTitle}
              onChange={(e) => setPasteTitle(e.target.value)}
              placeholder="例如：访谈张阿姨的微信记录"
              className="mb-2 w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-blue-400 focus:outline-none"
            />
            <label className="mb-1 block text-xs font-medium text-neutral-700" htmlFor="mat-content">
              内容
            </label>
            <textarea
              id="mat-content"
              value={pasteContent}
              onChange={(e) => setPasteContent(e.target.value)}
              rows={7}
              placeholder="把微信聊天记录 / 手机笔记里的文字粘贴到这里（最多 3 万字）"
              className="w-full resize-y rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm leading-relaxed text-neutral-900 focus:border-blue-400 focus:outline-none"
            />
            <div className="mt-2 flex items-center justify-between gap-2">
              <span className="text-xs text-neutral-500">{pasteContent.length} 字</span>
              <button
                type="button"
                onClick={savePaste}
                disabled={Boolean(busy) || !pasteContent.trim()}
                className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-40"
              >
                保存为素材
              </button>
            </div>
          </div>
        )}

        <p className="mt-3 text-xs leading-relaxed text-neutral-500">
          📌 微信聊天记录：长按消息 → 多选 → 复制，回来点「粘贴文字」；微信收藏 / 笔记截图：点「拍照 / 相册」选图；
          手机笔记：导出为 txt / Word / PDF 后用「文件」上传。
        </p>
      </div>

      {/* 素材列表 */}
      <div className="mt-6">
        {loading ? (
          <div className="text-sm text-neutral-500">载入中…</div>
        ) : items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-neutral-300 bg-white px-6 py-10 text-center">
            <div className="text-sm text-neutral-600">还没有素材</div>
            <div className="mt-1 text-xs text-neutral-500">
              先导入一条微信聊天记录或一段录音，再回 AI 学伴里勾选使用
            </div>
          </div>
        ) : (
          <ul className="space-y-3">
            {items.map((m) => {
              const badge = SOURCE_BADGE[m.sourceType] || SOURCE_BADGE.paste;
              const isEditing = editingId === m.id;
              return (
                <li key={m.id} className="rounded-2xl border border-neutral-200 bg-white p-4">
                  <div className="flex items-start gap-3">
                    <span className="text-xl" aria-hidden="true">{badge.icon}</span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="break-all text-sm font-semibold text-neutral-900">{m.title}</span>
                        <span className={`rounded px-1.5 py-0.5 text-[11px] ${badge.cls}`}>{badge.label}</span>
                      </div>
                      <div className="mt-1 text-[11px] text-neutral-500">
                        {m.charCount} 字 · {fmtTime(m.updatedAt || m.createdAt)}
                        {m.sourceMeta ? ` · ${m.sourceMeta}` : ""}
                      </div>
                      {!isEditing && (
                        <p className="mt-2 line-clamp-2 break-all text-xs leading-relaxed text-neutral-600">
                          {m.preview}
                        </p>
                      )}
                    </div>
                  </div>

                  {isEditing ? (
                    <div className="mt-3">
                      <input
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        className="mb-2 w-full rounded-lg border border-neutral-200 px-3 py-2 text-sm text-neutral-900 focus:border-blue-400 focus:outline-none"
                        placeholder="标题"
                      />
                      <textarea
                        value={editContent}
                        onChange={(e) => setEditContent(e.target.value)}
                        rows={8}
                        className="w-full resize-y rounded-lg border border-neutral-200 px-3 py-2 text-sm leading-relaxed text-neutral-900 focus:border-blue-400 focus:outline-none"
                      />
                      <div className="mt-2 flex gap-2">
                        <button
                          type="button"
                          onClick={saveEdit}
                          disabled={editBusy}
                          className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-40"
                        >
                          {editBusy ? "保存中…" : "保存修改"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="rounded-lg border border-neutral-300 px-4 py-2 text-sm text-neutral-700"
                        >
                          取消
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-3 flex gap-2">
                      <button
                        type="button"
                        onClick={() => openEdit(m.id)}
                        disabled={Boolean(busy)}
                        className="flex-1 rounded-lg border border-neutral-300 px-3 py-2 text-sm text-neutral-700 hover:bg-neutral-50 disabled:opacity-50"
                      >
                        编辑
                      </button>
                      <button
                        type="button"
                        onClick={() => removeItem(m.id, m.title)}
                        disabled={Boolean(busy)}
                        className="flex-1 rounded-lg border border-red-200 px-3 py-2 text-sm text-red-600 hover:bg-red-50 disabled:opacity-50"
                      >
                        删除
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
