import { NextRequest, NextResponse } from "next/server";
import { denyUnlessAdmin, setAccessCode } from "@/lib/auth";

/** POST /api/admin/access-code —— 修改教师/管理员口令（存哈希，不存明文） */
export async function POST(req: NextRequest) {
  const deny = await denyUnlessAdmin();
  if (deny) return deny;

  let body: { role?: string; code?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "请求格式错误" }, { status: 400 });
  }
  const role = body.role === "teacher" ? "teacher" : body.role === "admin" ? "admin" : null;
  if (!role) {
    return NextResponse.json({ ok: false, error: "角色只能是 teacher 或 admin" }, { status: 400 });
  }
  const result = await setAccessCode(role, body.code || "");
  if (!result.ok) {
    return NextResponse.json({ ok: false, error: result.error || "修改失败" }, { status: 400 });
  }
  return NextResponse.json({ ok: true });
}
