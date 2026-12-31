import { NextRequest, NextResponse } from "next/server";
import { setAccessCode } from "@/lib/auth";

/** POST /api/admin/access-code —— 修改教师端口令（存哈希，不存明文；管理后台免登，无口令） */
export async function POST(req: NextRequest) {

  let body: { role?: string; code?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "请求格式错误" }, { status: 400 });
  }
  const role = "teacher" as const;
  const result = await setAccessCode(role, body.code || "");
  if (!result.ok) {
    return NextResponse.json({ ok: false, error: result.error || "修改失败" }, { status: 400 });
  }
  return NextResponse.json({ ok: true });
}
