import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { decryptSecret, encryptSecret, maskApiKey, normalizeBaseUrl } from "@/lib/model-config";
import { findPreset, resolveChannelModel } from "@/lib/model-presets";

function bad(msg: string, status = 400) {
  return NextResponse.json({ ok: false, error: msg }, { status });
}

/** PATCH /api/admin/channels/:id —— 修改通道（apiKey 留空 = 不改密钥） */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  const rows = await db
    .select()
    .from(schema.modelChannels)
    .where(eq(schema.modelChannels.id, id))
    .limit(1);
  if (!rows[0]) return bad("通道不存在", 404);
  const row = rows[0];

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

  const patch: Partial<typeof schema.modelChannels.$inferInsert> = {
    updatedAt: new Date().toISOString(),
  };

  const providerKey = (body.provider || "").trim();
  const preset = findPreset(providerKey);
  // 选了供应商但没给地址 → 用预设地址（切换供应商时自动带出）
  const incomingBaseUrl = normalizeBaseUrl(body.baseUrl || "") || preset?.baseUrl || "";

  if (body.name !== undefined) {
    const name = body.name.trim() || preset?.label || "";
    if (!name) return bad("通道名称不能为空");
    patch.name = name;
  }
  if (body.baseUrl !== undefined || (providerKey && incomingBaseUrl && incomingBaseUrl !== row.baseUrl)) {
    if (!/^https?:\/\//i.test(incomingBaseUrl)) return bad("接口地址须以 http:// 或 https:// 开头");
    patch.baseUrl = incomingBaseUrl;
  }
  let newApiKey = "";
  if (body.apiKey !== undefined && body.apiKey.trim()) {
    newApiKey = body.apiKey.trim();
    patch.apiKeyEnc = encryptSecret(newApiKey);
    patch.apiKeyHint = maskApiKey(newApiKey);
  }
  if (body.priority !== undefined) {
    const priority = Number(body.priority);
    if (!Number.isInteger(priority) || priority < 0 || priority > 999) {
      return bad("优先级须为 0 ~ 999 的整数（数字越小越先用）");
    }
    patch.priority = priority;
  }
  if (body.enabled !== undefined) patch.enabled = body.enabled ? 1 : 0;
  if (body.note !== undefined) patch.note = body.note.trim() || null;

  // 只在「供应商 / 密钥 / 模型」有变动时才去问平台模型列表（启停、备注等不触发网络请求）
  const modelTouched = body.provider !== undefined || body.model !== undefined || newApiKey !== "";
  if (modelTouched) {
    const apiKey = newApiKey || decryptSecret(row.apiKeyEnc);
    const baseUrl = patch.baseUrl ?? normalizeBaseUrl(row.baseUrl);
    const requestedModel = body.model !== undefined ? body.model.trim() : row.model;
    const resolved = await resolveChannelModel({ baseUrl, apiKey, requestedModel, providerKey });
    if (resolved.authFailed) return bad(resolved.note || "API Key 无效");
    if (!resolved.model) {
      return bad(`无法自动识别模型名称，请手动填写${resolved.note ? `（${resolved.note}）` : ""}`);
    }
    patch.model = resolved.model;
    await db.update(schema.modelChannels).set(patch).where(eq(schema.modelChannels.id, id));
    return NextResponse.json({
      ok: true,
      data: { model: resolved.model, modelNote: resolved.note },
    });
  }

  await db.update(schema.modelChannels).set(patch).where(eq(schema.modelChannels.id, id));
  return NextResponse.json({ ok: true, data: {} });
}

/** DELETE /api/admin/channels/:id —— 删除通道 */
export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  await db.delete(schema.modelChannels).where(eq(schema.modelChannels.id, id));
  return NextResponse.json({ ok: true });
}
