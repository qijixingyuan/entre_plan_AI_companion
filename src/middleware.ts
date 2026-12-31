import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/**
 * 分域守卫（2026-12-31 三端分离；同日后台改为免登直达）
 *
 *  - 学生端 /student 与其余业务 API：要求学生 Cookie（bp_session）
 *  - 教师端 /teacher 与 /api/teacher：要求教师 Cookie（bp_teacher）
 *  - 管理后台 /admin 与 /api/admin：**直接放行，无需登录**（配置台只在内部使用）
 *
 * 这里只做「有没有登录」的粗判（Cookie 是否存在且格式正确）——middleware 跑在 edge，
 * 没有 node crypto 做 HMAC 验签。真正的身份校验在各 API 路由（denyUnlessTeacher）
 * 与教师端 layout 的 verifyRoleToken 里完成。
 */
const SESSION_COOKIE = "bp_session";
const TEACHER_COOKIE = "bp_teacher";

function hasCookie(req: NextRequest, name: string): boolean {
  const v = req.cookies.get(name)?.value;
  return Boolean(v && v.includes(".") && v.length > 20);
}

function unauthorizedApi(message: string) {
  return NextResponse.json({ ok: false, error: message }, { status: 401 });
}

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const isApi = pathname.startsWith("/api/");

  // 管理后台免登直达
  if (pathname.startsWith("/admin") || pathname.startsWith("/api/admin")) {
    return NextResponse.next();
  }

  // 登录入口与登录/登出接口本身放行，否则会死循环
  const publicPrefixes = [
    "/login",
    "/teacher/login",
    "/api/auth/",
    "/api/teacher/login",
    "/api/teacher/logout",
  ];
  if (publicPrefixes.some((p) => pathname === p || pathname.startsWith(p))) {
    return NextResponse.next();
  }

  // 教师端：只认教师 Cookie
  if (pathname.startsWith("/teacher") || pathname.startsWith("/api/teacher")) {
    if (hasCookie(req, TEACHER_COOKIE)) return NextResponse.next();
    if (isApi) return unauthorizedApi("需要教师登录（/teacher/login）");
    const url = req.nextUrl.clone();
    url.pathname = "/teacher/login";
    return NextResponse.redirect(url);
  }

  // 学生端与其他业务 API：只认学生 Cookie
  if (pathname.startsWith("/student") || isApi) {
    if (hasCookie(req, SESSION_COOKIE)) return NextResponse.next();
    if (isApi) return unauthorizedApi("未登录或会话已过期，请重新登录");
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/student/:path*", "/teacher/:path*", "/admin/:path*", "/api/:path*"],
};
