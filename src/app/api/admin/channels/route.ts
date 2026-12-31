import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { db, schema } from "@/db";
import { denyUnlessAdmin } from "@/lib/auth";
import {
  listChannels,
  encryptSecret,
  maskApiKey,
  normalizeBaseUrl,
  resolveChannels,
} from "@/lib/model-config";

export const dynamic = "force-dynamic";

function bad(msg: string, status = 400) {
  return NextResponse.json({ ok: false, error: msg }, { status });
}

/** GET /api/admin/channels —— 通道列表（密钥只给尾号）+ 当前生效来源 */
export async function GET() {
  const deny = await denyUnlessAdmin();
  if (deny) return deny;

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

/** POST /api/admin/channels —— 新增模型通道 */
export async function POST(req: NextRequest) {
  const deny = await denyUnlessAdmin();
  if (deny) return deny;

  let body: {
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

  const name = (body.name || "").trim();
  const baseUrl = normalizeBaseUrl(body.baseUrl || "");
  const apiKey = (body.apiKey || "").trim();
  const model = (body.model || "").trim();
  const priority = Number(body.priority ?? 100);
  const note = (body.note || "").trim() || null;

  if (!name) return bad("请填写通道名称");
  if (!/^https?:\/\//i.test(baseUrl)) return bad("接口地址须以 http:// 或 https:// 开头");
  if (!apiKey) return bad("请填写 API Key");
  if (!model) return bad("请填写模型名称");
  if (!Number.isInteger(priority) || priority < 0 || priority > 999) {
    return bad("优先级须为 0 ~ 999 的整数（数字越小越先用）");
  }

  const now = new Date().toISOString();
  const id = `mc-${crypto.randomUUID().slice(0, 8)}`;
  await db.insert(schema.modelChannels).values({
    id,
    name,
    baseUrl,
    apiKeyEnc: encryptSecret(apiKey),
    apiKeyHint: maskApiKey(apiKey),
    model,
    priority,
    enabled: body.enabled === false ? 0 : 1,
    note,
    createdAt: now,
    updatedAt: now,
  });

  return NextResponse.json({ ok: true, data: { id } });
}
