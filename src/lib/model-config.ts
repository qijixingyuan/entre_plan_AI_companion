/**
 * 模型通道配置 —— 2026-12-31（管理后台「模型配置」页的数据层）
 *
 * 背景：原 ai.ts 只读 .env.local 的 DASHSCOPE_API_KEY / BASE_URL / MODEL，
 * 换模型或密钥必须登服务器改文件 + 重启。现在支持在后台配多条 OpenAI 兼容通道，
 * 调用时按 priority 升序逐条尝试；一条欠费/鉴权失败/限流时自动切下一条。
 *
 * 安全：
 *  - 密钥用 AES-256-GCM 加密后入库（key 由会话密钥派生），数据库里没有明文；
 *  - 管理页只返回尾号（****3f2a），任何接口都不回传明文密钥。
 */
import crypto from "crypto";
import { db, schema } from "@/db";
import { asc, eq } from "drizzle-orm";
import { getSessionSecret } from "@/lib/session";

export const DEFAULT_BASE_URL = "https://dashscope.aliyuncs.com/compatible-mode/v1";
export const DEFAULT_MODEL = "deepseek-chat";

export interface ChannelRow {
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

export interface RuntimeChannel {
  id: string;
  name: string;
  baseUrl: string;
  apiKey: string;
  model: string;
  source: "db" | "env";
}

function deriveEncKey(): Buffer {
  return crypto.createHash("sha256").update(`bp-model-key:${getSessionSecret()}`).digest();
}

/** AES-256-GCM 加密，输出 v1:<iv>:<tag>:<密文>（均为 base64） */
export function encryptSecret(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", deriveEncKey(), iv);
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString("base64")}:${tag.toString("base64")}:${ct.toString("base64")}`;
}

export function decryptSecret(enc: string): string {
  const parts = enc.split(":");
  if (parts.length !== 4 || parts[0] !== "v1") return "";
  try {
    const decipher = crypto.createDecipheriv(
      "aes-256-gcm",
      deriveEncKey(),
      Buffer.from(parts[1], "base64")
    );
    decipher.setAuthTag(Buffer.from(parts[2], "base64"));
    return Buffer.concat([
      decipher.update(Buffer.from(parts[3], "base64")),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    return "";
  }
}

/** 只保留尾号用于界面展示 */
export function maskApiKey(key: string): string {
  const k = key.trim();
  if (k.length <= 4) return "****";
  return `****${k.slice(-4)}`;
}

export function normalizeBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, "");
}

/** 后台列表：不含密文与明文密钥 */
export async function listChannels(): Promise<ChannelRow[]> {
  const rows = await db
    .select({
      id: schema.modelChannels.id,
      name: schema.modelChannels.name,
      baseUrl: schema.modelChannels.baseUrl,
      apiKeyHint: schema.modelChannels.apiKeyHint,
      model: schema.modelChannels.model,
      priority: schema.modelChannels.priority,
      enabled: schema.modelChannels.enabled,
      note: schema.modelChannels.note,
      createdAt: schema.modelChannels.createdAt,
      updatedAt: schema.modelChannels.updatedAt,
    })
    .from(schema.modelChannels)
    .orderBy(asc(schema.modelChannels.priority), asc(schema.modelChannels.createdAt));
  return rows;
}

/**
 * 取本次调用可用的通道（按优先级）。
 * 规则：库里只要有「启用」的通道，就以库为准（env 不再参与）；
 * 库里一条启用的都没有时，才回退到 .env.local 的旧配置，保证老部署不破。
 */
export async function resolveChannels(): Promise<{
  channels: RuntimeChannel[];
  source: "db" | "env" | "none";
}> {
  const rows = await db
    .select()
    .from(schema.modelChannels)
    .where(eq(schema.modelChannels.enabled, 1))
    .orderBy(asc(schema.modelChannels.priority), asc(schema.modelChannels.createdAt));

  const dbChannels: RuntimeChannel[] = rows
    .map((r) => ({
      id: r.id,
      name: r.name,
      baseUrl: normalizeBaseUrl(r.baseUrl),
      apiKey: decryptSecret(r.apiKeyEnc),
      model: r.model,
      source: "db" as const,
    }))
    .filter((c) => c.apiKey && c.baseUrl && c.model);

  if (dbChannels.length > 0) return { channels: dbChannels, source: "db" };

  // 回退：环境变量（主 key + 备用 key 各算一条通道，兼容原有轮换逻辑）
  const primary = process.env.DASHSCOPE_API_KEY?.trim();
  const backups = (process.env.DASHSCOPE_API_KEY_BACKUP || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const keys = [primary, ...backups].filter((k): k is string => Boolean(k));
  if (keys.length === 0) return { channels: [], source: "none" };

  const baseUrl = normalizeBaseUrl(process.env.DASHSCOPE_BASE_URL || DEFAULT_BASE_URL);
  const model = process.env.DASHSCOPE_MODEL || DEFAULT_MODEL;
  const envChannels: RuntimeChannel[] = keys.map((apiKey, i) => ({
    id: `env-${i + 1}`,
    name: i === 0 ? "环境变量主通道" : `环境变量备用通道 ${i}`,
    baseUrl,
    apiKey,
    model,
    source: "env" as const,
  }));
  return { channels: envChannels, source: "env" };
}

/** 解析 / 归类上游返回，供故障切换与错误提示使用 */
export type ModelErrorKind = "quota" | "auth" | "rate" | "server" | "bad_request" | "network";

export function classifyModelError(status: number, text: string): ModelErrorKind {
  const t = (text || "").toLowerCase();
  if (/arrearage|overdue|insufficient[_\s-]?quota|quota|balance|欠费|余额不足|额度/.test(t)) {
    return "quota";
  }
  if (status === 401 || status === 403 || /invalid[_\s-]?api[_\s-]?key|unauthorized|invalidapikey/.test(t)) {
    return "auth";
  }
  if (status === 429) return "rate";
  if (status >= 500) return "server";
  if (status >= 400) return "bad_request";
  return "network";
}

export function describeModelError(kind: ModelErrorKind): string {
  switch (kind) {
    case "quota":
      return "账户欠费或额度用尽";
    case "auth":
      return "密钥无效或无权限";
    case "rate":
      return "请求被限流";
    case "server":
      return "上游服务异常";
    case "bad_request":
      return "请求被拒绝（检查模型名/地址）";
    default:
      return "网络连接失败";
  }
}

/** 通道连通性测试：发一次最小请求，返回是否可用与原因 */
export async function testChannel(channel: {
  baseUrl: string;
  apiKey: string;
  model: string;
}): Promise<{ ok: boolean; kind?: ModelErrorKind; detail: string }> {
  const baseUrl = normalizeBaseUrl(channel.baseUrl);
  if (!baseUrl || !channel.apiKey || !channel.model) {
    return { ok: false, kind: "bad_request", detail: "地址、密钥、模型名都不能为空" };
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20000);
  try {
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${channel.apiKey}`,
      },
      body: JSON.stringify({
        model: channel.model,
        messages: [{ role: "user", content: "ping" }],
        max_tokens: 1,
      }),
      signal: ctrl.signal,
    });
    const text = await res.text();
    if (res.ok) return { ok: true, detail: "连接成功，模型可正常返回" };
    const kind = classifyModelError(res.status, text);
    // 截取上游错误要点，避免整段响应塞进前端
    const brief = text.replace(/\s+/g, " ").slice(0, 180);
    return { ok: false, kind, detail: `${describeModelError(kind)}（HTTP ${res.status}）：${brief}` };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { ok: false, kind: "network", detail: `连接失败：${msg}` };
  } finally {
    clearTimeout(timer);
  }
}
