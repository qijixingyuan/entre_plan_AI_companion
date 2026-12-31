import { NextResponse } from "next/server";
import { clearRoleCookie } from "@/lib/auth";

/** POST /api/teacher/logout —— 教师退出登录 */
export async function POST() {
  await clearRoleCookie("teacher");
  return NextResponse.json({ ok: true });
}
