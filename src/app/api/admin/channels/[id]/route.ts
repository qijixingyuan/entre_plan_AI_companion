import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { denyUnlessAdmin } from "@/lib/auth";
import { encryptSecret, maskApiKey, normalizeBaseUrl } from "@/lib/model-config";

function bad(msg: string, status = 400) {
  return NextResponse.json({ ok: false, error: msg }, { status });
}

/** PATCH /api/admin/channels/:id —— 修改通道（apiKey 留空 = 不改密钥） */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const deny = await denyUnlessAdmin();
  if (deny) return deny;
  const { id } = await params;

  const rows = await db
    .select()
    .from(schema.modelChannels)
    .where(eq(schema.modelChannels.id, id))
    .limit(1);
  if (!rows[0]) return bad("通道不存在", 404);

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

  const patch: Partial<typeof schema.modelChannels.$inferInsert> = {
    updatedAt: new Date().toISOString(),
  };

  if (body.name !== undefined) {
    const name = body.name.trim();
    if (!name) return bad("通道名称不能为空");
    patch.name = name;
  }
  if (body.baseUrl !== undefined) {
    const baseUrl = normalizeBaseUrl(body.baseUrl);
    if (!/^https?:\/\//i.test(baseUrl)) return bad("接口地址须以 http:// 或 https:// 开头");
    patch.baseUrl = baseUrl;
  }
  if (body.apiKey !== undefined && body.apiKey.trim()) {
    const key = body.apiKey.trim();
    patch.apiKeyEnc = encryptSecret(key);
    patch.apiKeyHint = maskApiKey(key);
  }
  if (body.model !== undefined) {
    const model = body.model.trim();
    if (!model) return bad("模型名称不能为空");
    patch.model = model;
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

  await db
    .update(schema.modelChannels)
    .set(patch)
    .where(eq(schema.modelChannels.id, id));

  return NextResponse.json({ ok: true });
}

/** DELETE /api/admin/channels/:id —— 删除通道 */
export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const deny = await denyUnlessAdmin();
  if (deny) return deny;
  const { id } = await params;
  await db.delete(schema.modelChannels).where(eq(schema.modelChannels.id, id));
  return NextResponse.json({ ok: true });
}
