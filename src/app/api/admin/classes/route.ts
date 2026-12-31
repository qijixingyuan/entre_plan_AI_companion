import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { denyUnlessAdmin } from "@/lib/auth";

function bad(msg: string, status = 400) {
  return NextResponse.json({ ok: false, error: msg }, { status });
}

/** POST /api/admin/classes —— 新建班级 { name, semester } */
export async function POST(req: NextRequest) {
  const deny = await denyUnlessAdmin();
  if (deny) return deny;

  let body: { name?: string; semester?: string };
  try {
    body = await req.json();
  } catch {
    return bad("请求格式错误");
  }
  const name = (body.name || "").trim();
  const semester = (body.semester || "").trim();
  if (!name) return bad("请填写班级名称");
  if (!semester) return bad("请填写学期，如 2026-2027-1");

  const dup = await db
    .select({ id: schema.classes.id })
    .from(schema.classes)
    .where(eq(schema.classes.name, name))
    .limit(1);
  if (dup[0]) return bad("已存在同名班级");

  const id = `cls-${Date.now().toString(36)}`;
  await db.insert(schema.classes).values({
    id,
    name,
    semester,
    createdAt: new Date().toISOString(),
  });
  return NextResponse.json({ ok: true, data: { id } });
}

/** PATCH /api/admin/classes —— 修改班级名称/学期 { id, name?, semester? } */
export async function PATCH(req: NextRequest) {
  const deny = await denyUnlessAdmin();
  if (deny) return deny;

  let body: { id?: string; name?: string; semester?: string };
  try {
    body = await req.json();
  } catch {
    return bad("请求格式错误");
  }
  if (!body.id) return bad("缺少班级 ID");
  const patch: { name?: string; semester?: string } = {};
  if (body.name !== undefined) {
    if (!body.name.trim()) return bad("班级名称不能为空");
    patch.name = body.name.trim();
  }
  if (body.semester !== undefined) {
    if (!body.semester.trim()) return bad("学期不能为空");
    patch.semester = body.semester.trim();
  }
  if (Object.keys(patch).length === 0) return bad("没有要修改的内容");
  await db.update(schema.classes).set(patch).where(eq(schema.classes.id, body.id));
  return NextResponse.json({ ok: true });
}

/** DELETE /api/admin/classes?id=xxx —— 删除班级（该班学生变为「未分班」，不删学生） */
export async function DELETE(req: NextRequest) {
  const deny = await denyUnlessAdmin();
  if (deny) return deny;

  const id = req.nextUrl.searchParams.get("id");
  if (!id) return bad("缺少班级 ID");

  await db
    .update(schema.users)
    .set({ classId: null })
    .where(eq(schema.users.classId, id));
  await db.delete(schema.classes).where(eq(schema.classes.id, id));
  return NextResponse.json({ ok: true });
}
