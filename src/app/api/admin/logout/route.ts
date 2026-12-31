import { NextResponse } from "next/server";
import { clearRoleCookie } from "@/lib/auth";

/** POST /api/admin/logout —— 管理员退出登录 */
export async function POST() {
  await clearRoleCookie("admin");
  return NextResponse.json({ ok: true });
}
