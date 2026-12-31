import { NextResponse, type NextRequest } from "next/server";
import {
  verifyAccessCode,
  setRoleCookie,
  checkLoginThrottle,
  recordLoginFailure,
  clearLoginFailures,
} from "@/lib/auth";

function clientKey(req: NextRequest, role: string): string {
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "local";
  return `${ip}:${role}`;
}

/** POST /api/teacher/login —— 教师口令登录 */
export async function POST(req: NextRequest) {
  let body: { code?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "请求格式错误" }, { status: 400 });
  }
  const key = clientKey(req, "teacher");
  const throttle = checkLoginThrottle(key);
  if (throttle.locked) {
    return NextResponse.json(
      { ok: false, error: `尝试次数过多，请 ${throttle.retryAfterSec} 秒后再试` },
      { status: 429 }
    );
  }
  const result = await verifyAccessCode("teacher", body.code || "");
  if (!result.ok) {
    recordLoginFailure(key);
    return NextResponse.json({ ok: false, error: result.error || "口令不正确" }, { status: 401 });
  }
  clearLoginFailures(key);
  await setRoleCookie("teacher");
  return NextResponse.json({ ok: true, data: { role: "teacher" } });
}
