/**
 * 教师端 / 管理后台口令鉴权 —— 2026-12-31
 *
 * 方案（用户拍板：口令登录）：
 *  - 教师、管理员各一个口令，不建账号表；登录后签发 HMAC 签名 Cookie；
 *  - 口令优先读库里的哈希（管理员可在后台修改），库里没有则回退 .env.local 的
 *    TEACHER_ACCESS_CODE / ADMIN_ACCESS_CODE（首次部署用）；
 *  - 学生 Cookie（bp_session）与教师/管理员 Cookie 分名、分域，学生进不了教师端和后台。
 *
 * 注意：middleware 只做「Cookie 是否存在」的粗判（edge 环境无 node crypto），
 * 签名校验在各 API 路由（denyUnlessTeacher / denyUnlessAdmin）与页面 layout 里做。
 */
import crypto from "crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { getSessionSecret } from "@/lib/session";

export type PortalRole = "teacher" | "admin";

export const ROLE_COOKIES: Record<PortalRole, string> = {
  teacher: "bp_teacher",
  admin: "bp_admin",
};

const ROLE_TTL_SECONDS = 7 * 24 * 3600;

function hmac(payload: string): string {
  return crypto.createHmac("sha256", getSessionSecret()).update(payload).digest("hex");
}

function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

/** 角色会话 token：base64url(role-portal|exp).hmac */
export function createRoleToken(role: PortalRole): string {
  const exp = Math.floor(Date.now() / 1000) + ROLE_TTL_SECONDS;
  const body = Buffer.from(`${role}-portal|${exp}`).toString("base64url");
  return `${body}.${hmac(`role:${body}`)}`;
}

export function verifyRoleToken(role: PortalRole, token: string | undefined | null): boolean {
  if (!token) return false;
  const dot = token.lastIndexOf(".");
  if (dot <= 0) return false;
  const body = token.slice(0, dot);
  const mac = token.slice(dot + 1);
  if (!safeEqual(mac, hmac(`role:${body}`))) return false;
  try {
    const decoded = Buffer.from(body, "base64url").toString("utf8");
    const [tag, expStr] = decoded.split("|");
    if (tag !== `${role}-portal`) return false;
    const exp = Number(expStr);
    return Number.isFinite(exp) && exp * 1000 > Date.now();
  } catch {
    return false;
  }
}

export const isRoleCookieValid = verifyRoleToken;

/** 读取 Cookie 并验签 */
export async function hasRole(role: PortalRole): Promise<boolean> {
  const store = await cookies();
  return verifyRoleToken(role, store.get(ROLE_COOKIES[role])?.value);
}

/** 教师端允许教师或管理员进入 */
export async function isTeacherOrAdmin(): Promise<boolean> {
  return (await hasRole("teacher")) || (await hasRole("admin"));
}

export async function setRoleCookie(role: PortalRole): Promise<void> {
  const store = await cookies();
  store.set(ROLE_COOKIES[role], createRoleToken(role), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: ROLE_TTL_SECONDS,
    secure: false, // 线上当前是 http://47.107.31.231:3005，上 HTTPS 后改 true
  });
}

export async function clearRoleCookie(role: PortalRole): Promise<void> {
  const store = await cookies();
  store.set(ROLE_COOKIES[role], "", { path: "/", maxAge: 0 });
}

// ---------- 口令 ----------

const CODE_SETTING_KEYS: Record<PortalRole, string> = {
  teacher: "teacher_access_code_hash",
  admin: "admin_access_code_hash",
};

const CODE_ENV_KEYS: Record<PortalRole, string> = {
  teacher: "TEACHER_ACCESS_CODE",
  admin: "ADMIN_ACCESS_CODE",
};

function hashCode(code: string): string {
  return crypto.createHmac("sha256", getSessionSecret()).update(`access-code:${code}`).digest("hex");
}

async function readSetting(key: string): Promise<string | null> {
  const rows = await db
    .select()
    .from(schema.appSettings)
    .where(eq(schema.appSettings.key, key))
    .limit(1);
  return rows[0]?.value ?? null;
}

async function writeSetting(key: string, value: string): Promise<void> {
  const now = new Date().toISOString();
  await db
    .insert(schema.appSettings)
    .values({ key, value, updatedAt: now })
    .onConflictDoUpdate({ target: schema.appSettings.key, set: { value, updatedAt: now } });
}

export async function getAccessCodeStatus(
  role: PortalRole
): Promise<{ configured: boolean; source: "db" | "env" | "none" }> {
  const stored = await readSetting(CODE_SETTING_KEYS[role]);
  if (stored) return { configured: true, source: "db" };
  if (process.env[CODE_ENV_KEYS[role]]) return { configured: true, source: "env" };
  return { configured: false, source: "none" };
}

export async function verifyAccessCode(
  role: PortalRole,
  code: string
): Promise<{ ok: boolean; error?: string }> {
  const c = (code || "").trim();
  if (!c) return { ok: false, error: "请输入口令" };

  const stored = await readSetting(CODE_SETTING_KEYS[role]);
  if (stored) {
    return safeEqual(hashCode(c), stored)
      ? { ok: true }
      : { ok: false, error: "口令不正确" };
  }
  const envCode = process.env[CODE_ENV_KEYS[role]];
  if (envCode) {
    return safeEqual(c, envCode) ? { ok: true } : { ok: false, error: "口令不正确" };
  }
  return {
    ok: false,
    error: `尚未配置${role === "admin" ? "管理员" : "教师"}口令：请在服务器 .env.local 设置 ${CODE_ENV_KEYS[role]} 后重启服务。`,
  };
}

/** 修改口令（存哈希，不存明文）；长度至少 6 位 */
export async function setAccessCode(
  role: PortalRole,
  code: string
): Promise<{ ok: boolean; error?: string }> {
  const c = (code || "").trim();
  if (c.length < 6) return { ok: false, error: "口令至少 6 位" };
  if (c.length > 64) return { ok: false, error: "口令最多 64 位" };
  await writeSetting(CODE_SETTING_KEYS[role], hashCode(c));
  return { ok: true };
}

// ---------- 登录失败节流（进程内，防暴力猜口令） ----------

const failures = new Map<string, { count: number; firstAt: number }>();
const LOCK_WINDOW_MS = 5 * 60 * 1000;
const MAX_FAILS = 10;

export function checkLoginThrottle(key: string): { locked: boolean; retryAfterSec: number } {
  const rec = failures.get(key);
  if (!rec) return { locked: false, retryAfterSec: 0 };
  const elapsed = Date.now() - rec.firstAt;
  if (elapsed > LOCK_WINDOW_MS) {
    failures.delete(key);
    return { locked: false, retryAfterSec: 0 };
  }
  if (rec.count >= MAX_FAILS) {
    return { locked: true, retryAfterSec: Math.ceil((LOCK_WINDOW_MS - elapsed) / 1000) };
  }
  return { locked: false, retryAfterSec: 0 };
}

export function recordLoginFailure(key: string): void {
  const rec = failures.get(key);
  if (!rec || Date.now() - rec.firstAt > LOCK_WINDOW_MS) {
    failures.set(key, { count: 1, firstAt: Date.now() });
  } else {
    rec.count += 1;
  }
}

export function clearLoginFailures(key: string): void {
  failures.delete(key);
}

// ---------- API 路由统一守卫 ----------

/** 教师端 API：非教师/管理员返回 401 JSON，通过返回 null */
export async function denyUnlessTeacher(): Promise<NextResponse | null> {
  if (await isTeacherOrAdmin()) return null;
  return NextResponse.json(
    { ok: false, error: "需要教师登录（请先访问 /teacher/login）" },
    { status: 401 }
  );
}

/** 管理后台 API：非管理员返回 401 JSON，通过返回 null */
export async function denyUnlessAdmin(): Promise<NextResponse | null> {
  if (await hasRole("admin")) return null;
  return NextResponse.json(
    { ok: false, error: "需要管理员登录（请先访问 /admin/login）" },
    { status: 401 }
  );
}
