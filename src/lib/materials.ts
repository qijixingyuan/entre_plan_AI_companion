/**
 * 学生素材库（2027-01-01）
 *
 * 学生把微信聊天记录/收藏、手机笔记、截图、录音导入成文字素材，入库后：
 *  - 自动存成每人一份的「我的素材」，可改标题/改内容/删除；
 *  - 在 AI 学伴里勾选素材随消息发给 AI（chat 路由调 getMaterialsForChat 取全文）；
 *  - 所有查询都带 user_id，学生之间互不可见。
 *
 * 文件解析：txt/md/csv/json 直接解码（UTF-8 失败回退 GB18030）；
 * docx 用 mammoth；pdf 用 pdf-parse；图片走 OCR 模型；音频走硅基流动 ASR。
 */
import crypto from "crypto";
import { and, desc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { imageToText, transcribeAudio } from "@/lib/materials-ai";

export const MAX_PASTE_CHARS = 30_000;
export const MAX_FILE_BYTES = 15 * 1024 * 1024;
export const MAX_AUDIO_BYTES = 20 * 1024 * 1024;
/** 发给 AI 时单条素材最多带入的字数（避免一次塞太多） */
export const MAX_CHAT_CHARS_PER_MATERIAL = 6000;
export const MAX_CHAT_MATERIALS = 5;

export type MaterialSourceType = "paste" | "file" | "image" | "audio";

export interface MaterialRow {
  id: string;
  userId: string;
  title: string;
  content: string;
  sourceType: string;
  sourceMeta: string | null;
  charCount: number;
  createdAt: string;
  updatedAt: string;
}

function nowIso() {
  return new Date().toISOString();
}

function shortTimeLabel(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** 列表：只回前 80 字预览，不回全文（全文走单条接口或发消息时服务端取） */
export async function listMaterials(userId: string) {
  const rows = await db
    .select()
    .from(schema.materials)
    .where(eq(schema.materials.userId, userId))
    .orderBy(desc(schema.materials.updatedAt));
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    preview: r.content.replace(/\s+/g, " ").slice(0, 80),
    charCount: r.charCount,
    sourceType: r.sourceType,
    sourceMeta: r.sourceMeta,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  }));
}

export async function countMaterials(userId: string): Promise<number> {
  const rows = await db
    .select({ id: schema.materials.id })
    .from(schema.materials)
    .where(eq(schema.materials.userId, userId));
  return rows.length;
}

export async function getMaterial(userId: string, id: string): Promise<MaterialRow | null> {
  const rows = await db
    .select()
    .from(schema.materials)
    .where(and(eq(schema.materials.userId, userId), eq(schema.materials.id, id)))
    .limit(1);
  return rows[0] ?? null;
}

export async function createMaterial(opts: {
  userId: string;
  title?: string;
  content: string;
  sourceType?: MaterialSourceType;
  sourceMeta?: string | null;
}): Promise<{ ok: true; material: MaterialRow } | { ok: false; error: string }> {
  const content = opts.content.trim();
  if (!content) return { ok: false, error: "素材内容不能为空" };
  if (content.length > MAX_PASTE_CHARS) {
    return { ok: false, error: `素材内容过长（${content.length} 字），请控制在 ${MAX_PASTE_CHARS} 字以内` };
  }
  const title =
    (opts.title || "").trim().slice(0, 40) || `素材 ${shortTimeLabel()}`;
  const now = nowIso();
  const id = `mat-${crypto.randomUUID().slice(0, 10)}`;
  await db.insert(schema.materials).values({
    id,
    userId: opts.userId,
    title,
    content,
    sourceType: opts.sourceType || "paste",
    sourceMeta: opts.sourceMeta || null,
    charCount: content.length,
    createdAt: now,
    updatedAt: now,
  });
  const material: MaterialRow = {
    id,
    userId: opts.userId,
    title,
    content,
    sourceType: opts.sourceType || "paste",
    sourceMeta: opts.sourceMeta || null,
    charCount: content.length,
    createdAt: now,
    updatedAt: now,
  };
  return { ok: true, material };
}

export async function updateMaterial(
  userId: string,
  id: string,
  patch: { title?: string; content?: string }
): Promise<{ ok: true } | { ok: false; error: string }> {
  const existing = await getMaterial(userId, id);
  if (!existing) return { ok: false, error: "素材不存在或无权修改" };
  const next: { title?: string; content?: string; charCount?: number; updatedAt: string } = {
    updatedAt: nowIso(),
  };
  if (typeof patch.title === "string" && patch.title.trim()) {
    next.title = patch.title.trim().slice(0, 40);
  }
  if (typeof patch.content === "string") {
    const content = patch.content.trim();
    if (!content) return { ok: false, error: "素材内容不能为空" };
    if (content.length > MAX_PASTE_CHARS) {
      return { ok: false, error: `素材内容过长（${content.length} 字），请控制在 ${MAX_PASTE_CHARS} 字以内` };
    }
    next.content = content;
    next.charCount = content.length;
  }
  await db
    .update(schema.materials)
    .set(next)
    .where(and(eq(schema.materials.userId, userId), eq(schema.materials.id, id)));
  return { ok: true };
}

export async function deleteMaterial(userId: string, id: string): Promise<boolean> {
  const existing = await getMaterial(userId, id);
  if (!existing) return false;
  await db
    .delete(schema.materials)
    .where(and(eq(schema.materials.userId, userId), eq(schema.materials.id, id)));
  return true;
}

/** chat 路由用：按 id 取本人素材全文（保持传入顺序；不属于本人的忽略） */
export async function getMaterialsForChat(userId: string, ids: string[]): Promise<MaterialRow[]> {
  const clean = Array.from(new Set(ids.filter((s) => typeof s === "string" && s.trim()))).slice(
    0,
    MAX_CHAT_MATERIALS
  );
  if (clean.length === 0) return [];
  const rows = await db
    .select()
    .from(schema.materials)
    .where(and(eq(schema.materials.userId, userId), inArray(schema.materials.id, clean)));
  const byId = new Map(rows.map((r) => [r.id, r]));
  return clean.map((id) => byId.get(id)).filter((r): r is MaterialRow => Boolean(r));
}

/** 把选中的素材拼成给模型看的一段文字（单条截断，注明可能有转写误差） */
export function formatMaterialsForModel(rows: MaterialRow[]): string {
  if (rows.length === 0) return "";
  const parts = rows.map((r) => {
    const t = r.content.length > MAX_CHAT_CHARS_PER_MATERIAL
      ? `${r.content.slice(0, MAX_CHAT_CHARS_PER_MATERIAL)}\n…（素材过长，已截断）`
      : r.content;
    return `《${r.title}》\n${t}`;
  });
  return (
    "【学生提供的素材（来自聊天记录/笔记/截图/录音的导入，可能有错别字或转写误差；" +
    "引用时必须注明是学生自己提供的材料，不能当成你验证过的第三方证据）】\n" +
    parts.join("\n\n---\n\n")
  );
}

// ============ 文件解析 ============

function decodeTextBuffer(buf: Buffer): string {
  const utf8 = new TextDecoder("utf-8").decode(buf);
  const bad = (utf8.match(/\uFFFD/g) || []).length;
  if (bad > 3 && bad / Math.max(utf8.length, 1) > 0.002) {
    try {
      return new TextDecoder("gb18030").decode(buf);
    } catch {
      /* 环境不支持 GB18030 时退回 UTF-8 结果 */
    }
  }
  return utf8;
}

export interface ExtractedMaterial {
  content: string;
  title: string;
  sourceType: MaterialSourceType;
  sourceMeta: string | null;
}

export type ExtractResult =
  | { ok: true; value: ExtractedMaterial }
  | { ok: false; error: string };

const IMAGE_EXT = ["jpg", "jpeg", "png", "webp", "gif", "bmp", "heic", "heif"];
const IMAGE_MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  bmp: "image/bmp",
  heic: "image/heic",
  heif: "image/heif",
};
const AUDIO_EXT = ["mp3", "wav", "m4a", "aac", "ogg", "opus", "webm", "amr", "flac", "mp4"];
const TEXT_EXT = ["txt", "md", "markdown", "csv", "json", "log"];

function fileExt(name: string): string {
  const i = name.lastIndexOf(".");
  return i >= 0 ? name.slice(i + 1).toLowerCase() : "";
}

function baseTitle(name: string): string {
  const i = name.lastIndexOf(".");
  return (i > 0 ? name.slice(0, i) : name).trim().slice(0, 40) || `素材 ${shortTimeLabel()}`;
}

/** 解析上传文件为一段文字；不落库（由调用方决定存不存） */
export async function extractFromUpload(
  buffer: Buffer,
  filename: string,
  mime: string
): Promise<ExtractResult> {
  const ext = fileExt(filename);
  const lowerMime = (mime || "").toLowerCase();
  const isImage = lowerMime.startsWith("image/") || IMAGE_EXT.includes(ext);
  const isAudio = lowerMime.startsWith("audio/") || AUDIO_EXT.includes(ext);
  const isText = lowerMime.startsWith("text/") || TEXT_EXT.includes(ext);

  if (buffer.length === 0) return { ok: false, error: "文件是空的" };

  if (isImage) {
    if (buffer.length > MAX_FILE_BYTES) return { ok: false, error: "图片太大（上限 15MB）" };
    if (ext === "heic" || ext === "heif" || lowerMime.includes("heic")) {
      return { ok: false, error: "暂不支持 iPhone 的 HEIC 原图：请截图，或相册导出为 JPG 后再上传" };
    }
    const type = IMAGE_MIME[ext] || lowerMime || "image/jpeg";
    const dataUrl = `data:${type};base64,${buffer.toString("base64")}`;
    const ocr = await imageToText(dataUrl);
    if (!ocr.ok) return { ok: false, error: ocr.error };
    return {
      ok: true,
      value: {
        content: ocr.text,
        title: `图片 ${shortTimeLabel()}`,
        sourceType: "image",
        sourceMeta: filename || type,
      },
    };
  }

  if (isAudio) {
    if (buffer.length > MAX_AUDIO_BYTES) return { ok: false, error: "音频太大（上限 20MB）" };
    const asr = await transcribeAudio(buffer, filename || `audio.${ext || "mp3"}`, lowerMime || "audio/mpeg");
    if (!asr.ok) return { ok: false, error: asr.error };
    return {
      ok: true,
      value: {
        content: asr.text,
        title: `录音 ${shortTimeLabel()}`,
        sourceType: "audio",
        sourceMeta: filename || null,
      },
    };
  }

  if (isText || ext === "txt" || ext === "md" || ext === "csv") {
    if (buffer.length > MAX_FILE_BYTES) return { ok: false, error: "文本文件太大（上限 15MB）" };
    return {
      ok: true,
      value: {
        content: decodeTextBuffer(buffer),
        title: baseTitle(filename),
        sourceType: "file",
        sourceMeta: filename || null,
      },
    };
  }

  if (ext === "docx") {
    if (buffer.length > MAX_FILE_BYTES) return { ok: false, error: "文件太大（上限 15MB）" };
    try {
      const mod = (await import("mammoth")) as unknown as {
        extractRawText?: (o: { buffer: Buffer }) => Promise<{ value: string }>;
        default?: { extractRawText?: (o: { buffer: Buffer }) => Promise<{ value: string }> };
      };
      const fn = mod.extractRawText ?? mod.default?.extractRawText;
      if (!fn) return { ok: false, error: "Word 解析组件未就绪" };
      const { value } = await fn({ buffer });
      return {
        ok: true,
        value: { content: value, title: baseTitle(filename), sourceType: "file", sourceMeta: filename || null },
      };
    } catch (e) {
      return { ok: false, error: `Word 文档解析失败（${e instanceof Error ? e.message : String(e)}）` };
    }
  }

  if (ext === "pdf") {
    if (buffer.length > MAX_FILE_BYTES) return { ok: false, error: "文件太大（上限 15MB）" };
    try {
      const mod = (await import("pdf-parse")) as unknown as {
        PDFParse?: new (o: { data: Uint8Array }) => {
          getText: () => Promise<{ text: string }>;
          destroy?: () => Promise<void>;
        };
      };
      if (!mod.PDFParse) return { ok: false, error: "PDF 解析组件未就绪" };
      const parser = new mod.PDFParse({ data: new Uint8Array(buffer) });
      const result = await parser.getText();
      try {
        await parser.destroy?.();
      } catch {
        /* 释放失败不影响结果 */
      }
      const text = (result.text || "")
        // pdf-parse v2 会自动插入「-- 1 of 1 --」页脚标记，去掉
        .replace(/\n*--\s*\d+\s+of\s+\d+\s*--\n*/g, "\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
      if (!text) {
        return {
          ok: false,
          error: "这个 PDF 没有可提取的文字（可能是扫描件/图片版）：请截图后走「图片识别」，或复制文字粘贴",
        };
      }
      return {
        ok: true,
        value: { content: text, title: baseTitle(filename), sourceType: "file", sourceMeta: filename || null },
      };
    } catch (e) {
      return { ok: false, error: `PDF 解析失败（${e instanceof Error ? e.message : String(e)}）` };
    }
  }

  if (ext === "doc") {
    return { ok: false, error: "旧版 .doc 不支持：请用 Word/WPS 另存为 .docx 或 PDF 再上传" };
  }

  return {
    ok: false,
    error: "暂不支持该文件类型：支持 txt / md / docx / pdf / 图片 / 音频（mp3、m4a、wav 等）",
  };
}

export { shortTimeLabel };
