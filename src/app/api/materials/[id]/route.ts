import { NextRequest, NextResponse } from "next/server";
import { getSessionUserId } from "@/lib/session";
import { getMaterial, updateMaterial, deleteMaterial } from "@/lib/materials";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function bad(msg: string, status = 400) {
  return NextResponse.json({ ok: false, error: msg }, { status });
}

/** GET /api/materials/:id — 单条素材全文 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const userId = await getSessionUserId();
  if (!userId) return bad("未登录或会话已过期，请重新登录", 401);
  const { id } = await params;
  const row = await getMaterial(userId, id);
  if (!row) return bad("素材不存在", 404);
  return NextResponse.json({ ok: true, data: { material: row } });
}

/** PATCH /api/materials/:id — 改标题/改内容 */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const userId = await getSessionUserId();
  if (!userId) return bad("未登录或会话已过期，请重新登录", 401);
  const { id } = await params;
  let body: { title?: string; content?: string };
  try {
    body = await req.json();
  } catch {
    return bad("请求格式错误");
  }
  const res = await updateMaterial(userId, id, body);
  if (!res.ok) return bad(res.error, res.error.includes("不存在") ? 404 : 400);
  return NextResponse.json({ ok: true });
}

/** DELETE /api/materials/:id — 删除 */
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const userId = await getSessionUserId();
  if (!userId) return bad("未登录或会话已过期，请重新登录", 401);
  const { id } = await params;
  const ok = await deleteMaterial(userId, id);
  if (!ok) return bad("素材不存在", 404);
  return NextResponse.json({ ok: true });
}
