import Link from "next/link";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { hasRole } from "@/lib/auth";
import { getSessionUserId } from "@/lib/session";

export const dynamic = "force-dynamic";

interface PageLink {
  href: string;
  icon: string;
  name: string;
}

const STUDENT_LINKS: PageLink[] = [
  { href: "/student/home", icon: "📊", name: "学习主页" },
  { href: "/student/chat", icon: "🤝", name: "AI 学伴" },
  { href: "/student/bp", icon: "📝", name: "BP 文档" },
  { href: "/student/records", icon: "🗂", name: "记录卡" },
  { href: "/student/coupons", icon: "🎟", name: "券商店" },
  { href: "/student/sim", icon: "🚀", name: "BP 跑机" },
  { href: "/student/archives", icon: "📦", name: "交互存档" },
];

const TEACHER_LINKS: PageLink[] = [
  { href: "/teacher/dashboard", icon: "📈", name: "班级看板" },
  { href: "/teacher/rubric", icon: "⚖", name: "量规配置" },
  { href: "/teacher/review", icon: "🔍", name: "抽样覆核" },
  { href: "/teacher/events", icon: "📚", name: "事件库" },
  { href: "/teacher/archives", icon: "📦", name: "交互存档" },
];

const ADMIN_LINKS: PageLink[] = [
  { href: "/admin/models", icon: "🤖", name: "模型配置" },
  { href: "/admin/settings", icon: "🎚", name: "闸门与阈值" },
  { href: "/admin/students", icon: "👥", name: "班级与学生" },
];

const LOGIN_ENTRIES = [
  { href: "/login", icon: "🎓", name: "学生端", hint: "姓名 + 学号" },
  { href: "/teacher/login", icon: "👩‍🏫", name: "教师端", hint: "教师口令" },
  { href: "/admin/login", icon: "⚙️", name: "管理后台", hint: "管理员口令" },
];

/**
 * 总页面（2026-12-31）：
 *  - 简洁、方便跳转：只有「图标 + 页面名」的链接行，不放说明、状态标签、路由；
 *  - 按身份隔离：未登录只显三个登录入口；学生只看学生端；教师只看教师端；
 *    管理员看三端全部（方便统筹）。
 *  - 三端侧边栏底部都有「总页面」入口，随时可回。
 */
export default async function Home() {
  const [isAdmin, isTeacher, studentId] = await Promise.all([
    hasRole("admin"),
    hasRole("teacher"),
    getSessionUserId(),
  ]);

  let studentName: string | null = null;
  if (studentId) {
    const rows = await db
      .select({ name: schema.users.name })
      .from(schema.users)
      .where(eq(schema.users.id, studentId))
      .limit(1);
    if (rows[0]) studentName = rows[0].name;
  }

  const identity = isAdmin
    ? "管理员"
    : isTeacher
      ? "教师"
      : studentName
        ? `学生 · ${studentName}`
        : null;

  // 管理员看全部三端；教师只看教师端；学生只看学生端；未登录只看登录入口
  const sections = isAdmin
    ? [
        { key: "student", title: "学生端", links: STUDENT_LINKS, note: "需学生账号登录" },
        { key: "teacher", title: "教师端", links: TEACHER_LINKS },
        { key: "admin", title: "管理后台", links: ADMIN_LINKS },
      ]
    : isTeacher
      ? [{ key: "teacher", title: "教师端", links: TEACHER_LINKS }]
      : studentName
        ? [{ key: "student", title: "学生端", links: STUDENT_LINKS }]
        : [];

  const rowClass =
    "flex items-center gap-3 rounded-xl border border-neutral-200 bg-white px-4 py-3 transition hover:border-neutral-400 hover:bg-neutral-50";

  return (
    <div className="min-h-dvh w-full bg-neutral-50 px-4 py-8 sm:px-8 sm:py-12">
      <div className="mx-auto max-w-3xl">
        <header className="mb-8 flex flex-wrap items-end justify-between gap-2">
          <div>
            <div className="text-xs font-medium tracking-wide text-neutral-500">
              BP HARNESS
            </div>
            <h1 className="mt-1 text-xl font-semibold text-neutral-900 sm:text-2xl">
              总页面
            </h1>
          </div>
          {identity ? (
            <div className="text-xs text-neutral-500">
              当前身份：<span className="font-medium text-neutral-700">{identity}</span>
            </div>
          ) : null}
        </header>

        {sections.length === 0 ? (
          <div className="grid gap-2 sm:grid-cols-3">
            {LOGIN_ENTRIES.map((e) => (
              <Link key={e.href} href={e.href} className={rowClass}>
                <span className="text-base">{e.icon}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-neutral-800">
                    {e.name}
                  </span>
                  <span className="block text-[11px] text-neutral-400">{e.hint}</span>
                </span>
                <span className="text-sm text-neutral-400">→</span>
              </Link>
            ))}
          </div>
        ) : (
          <div className="space-y-8">
            {sections.map((sec) => (
              <section key={sec.key}>
                <div className="mb-2 flex items-baseline gap-2">
                  <h2 className="text-xs font-medium text-neutral-500">{sec.title}</h2>
                  {"note" in sec && sec.note ? (
                    <span className="text-[11px] text-neutral-400">{sec.note}</span>
                  ) : null}
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {sec.links.map((l) => (
                    <Link key={l.href} href={l.href} className={rowClass}>
                      <span className="w-5 text-center text-base">{l.icon}</span>
                      <span className="text-sm font-medium text-neutral-800">{l.name}</span>
                      <span className="ml-auto text-sm text-neutral-400">→</span>
                    </Link>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}

        {identity ? (
          <div className="mt-10 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-400">
            <span>切换登录：</span>
            <Link href="/login" className="hover:text-neutral-700 hover:underline">
              学生
            </Link>
            <Link href="/teacher/login" className="hover:text-neutral-700 hover:underline">
              教师
            </Link>
            <Link href="/admin/login" className="hover:text-neutral-700 hover:underline">
              管理员
            </Link>
          </div>
        ) : null}
      </div>
    </div>
  );
}
