import { NextResponse } from "next/server";
import { clearRoleCookie, hasRole } from "@/lib/auth";

/**
 * POST /api/teacher/logout —— 教师退出登录。
 * 若当前是管理员从后台进入教师端，一并清掉管理员会话（避免退出后仍能回教师端）。
 */
export async function POST() {
  await clearRoleCookie("teacher");
  if (await hasRole("admin")) await clearRoleCookie("admin");
  return NextResponse.json({ ok: true });
}
