import Link from "next/link";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { hasRole } from "@/lib/auth";
import { getSessionUserId } from "@/lib/session";

export const dynamic = "force-dynamic";

type Status = "ready" | "partial" | "shell";

interface PageItem {
  href: string;
  icon: string;
  name: string;
  desc: string;
  status: Status;
}

interface Section {
  key: "student" | "teacher" | "admin";
  title: string;
  subtitle: string;
  loginHref: string;
  loginLabel: string;
  pages: PageItem[];
  dot: string;
  chip: string;
  linkHover: string;
}

const STATUS_META: Record<Status, { label: string; cls: string }> = {
  ready: {
    label: "可用",
    cls: "border-emerald-200 bg-emerald-50 text-emerald-700",
  },
  partial: {
    label: "半接入",
    cls: "border-amber-200 bg-amber-50 text-amber-700",
  },
  shell: {
    label: "空壳",
    cls: "border-neutral-200 bg-neutral-100 text-neutral-600",
  },
};

const SECTIONS: Section[] = [
  {
    key: "student",
    title: "学生端",
    subtitle: "学生姓名 + 学号免密登录 · 7 个页面",
    loginHref: "/login",
    loginLabel: "学生登录",
    dot: "bg-blue-500",
    chip: "border-blue-200 bg-blue-50 text-blue-700",
    linkHover: "hover:border-blue-300 hover:shadow-sm",
    pages: [
      {
        href: "/student/home",
        icon: "📊",
        name: "学习主页",
        desc: "五节点进度、当前该做什么、快捷入口",
        status: "ready",
      },
      {
        href: "/student/chat",
        icon: "🤝",
        name: "AI 学伴（守门人）",
        desc: "逐节点取证放行 · 依据带判据原文 · 顶部可展开取证清单",
        status: "ready",
      },
      {
        href: "/student/bp",
        icon: "📝",
        name: "BP 文档",
        desc: "汇总五个承重承诺，生成与查看计划书",
        status: "ready",
      },
      {
        href: "/student/records",
        icon: "🗂",
        name: "记录卡",
        desc: "评分、反思与判断证据链，未达标项给补做入口",
        status: "ready",
      },
      {
        href: "/student/coupons",
        icon: "🎟",
        name: "券商店",
        desc: "5 点启动金换券，六选一，同券限购 2 次",
        status: "ready",
      },
      {
        href: "/student/sim",
        icon: "🚀",
        name: "BP 跑机",
        desc: "4 个月度回合的冲击测试，三选一或自提策略",
        status: "ready",
      },
      {
        href: "/student/archives",
        icon: "📦",
        name: "提示词生成、交互存档",
        desc: "可迁移提示词与历史版本存档",
        status: "ready",
      },
    ],
  },
  {
    key: "teacher",
    title: "教师端",
    subtitle: "口令登录 · 5 个页面",
    loginHref: "/teacher/login",
    loginLabel: "教师登录",
    dot: "bg-emerald-500",
    chip: "border-emerald-200 bg-emerald-50 text-emerald-700",
    linkHover: "hover:border-emerald-300 hover:shadow-sm",
    pages: [
      {
        href: "/teacher/dashboard",
        icon: "📈",
        name: "班级看板",
        desc: "六项统计 + 五道反博弈闸门当前状态",
        status: "ready",
      },
      {
        href: "/teacher/rubric",
        icon: "⚖",
        name: "量规配置",
        desc: "四项权重与判据表全文（展示判据原文）",
        status: "partial",
      },
      {
        href: "/teacher/review",
        icon: "🔍",
        name: "抽样覆核",
        desc: "20% 抽样、低分卡 100% 入池、口试名单",
        status: "shell",
      },
      {
        href: "/teacher/events",
        icon: "📚",
        name: "事件库",
        desc: "湖南情境冲击事件（当前静态展示 6 条，不可编辑）",
        status: "partial",
      },
      {
        href: "/teacher/archives",
        icon: "📦",
        name: "交互存档",
        desc: "查看全班学生存档并下载",
        status: "ready",
      },
    ],
  },
  {
    key: "admin",
    title: "管理后台",
    subtitle: "管理员口令登录 · 3 个页面",
    loginHref: "/admin/login",
    loginLabel: "管理员登录",
    dot: "bg-violet-500",
    chip: "border-violet-200 bg-violet-50 text-violet-700",
    linkHover: "hover:border-violet-300 hover:shadow-sm",
    pages: [
      {
        href: "/admin/models",
        icon: "🤖",
        name: "模型配置",
        desc: "多通道增删改、测试连接、欠费/限流自动切换",
        status: "ready",
      },
      {
        href: "/admin/settings",
        icon: "🎚",
        name: "闸门与阈值",
        desc: "任务重复阈值、顺序/原话闸门、历史条数、登录口令",
        status: "ready",
      },
      {
        href: "/admin/students",
        icon: "👥",
        name: "班级与学生",
        desc: "班级管理、学生批量导入、调班、解锁进度",
        status: "ready",
      },
    ],
  },
];

const STATUS_LEGEND: { status: Status; hint: string }[] = [
  { status: "ready", hint: "已接通后端数据，可正常使用" },
  { status: "partial", hint: "页面能看，但保存/编辑尚未接线" },
  { status: "shell", hint: "占位界面，尚未接后端" },
];

export default async function OverviewPage() {
  const [isAdmin, isTeacher, studentId] = await Promise.all([
    hasRole("admin"),
    hasRole("teacher"),
    getSessionUserId(),
  ]);

  let studentLabel: string | null = null;
  if (studentId) {
    const rows = await db
      .select({ name: schema.users.name, studentNo: schema.users.studentNo })
      .from(schema.users)
      .where(eq(schema.users.id, studentId))
      .limit(1);
    if (rows[0]) {
      studentLabel = rows[0].studentNo
        ? `${rows[0].name}（学号 ${rows[0].studentNo}）`
        : rows[0].name;
    }
  }

  const identity = isAdmin
    ? "管理员"
    : isTeacher
      ? "教师"
      : studentLabel
        ? `学生 · ${studentLabel}`
        : "未登录";

  const canEnter: Record<Section["key"], boolean> = {
    student: Boolean(studentLabel),
    teacher: isTeacher || isAdmin,
    admin: isAdmin,
  };

  const totalPages = SECTIONS.reduce((n, s) => n + s.pages.length, 0);

  return (
    <div className="min-h-dvh w-full bg-neutral-50 px-4 py-8 sm:px-8 sm:py-12">
      <div className="mx-auto max-w-6xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs font-medium tracking-wide text-neutral-500">
              BP HARNESS · 全站导航
            </div>
            <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
              🗺️ 全站页面总览
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-neutral-600">
              三端共 {totalPages} 个业务页面，外加 4 个入口页。下面按端列出每个页面做什么、是否可用，点卡片直达。
            </p>
          </div>
          <Link
            href="/"
            className="rounded-lg border border-neutral-300 bg-white px-4 py-2 text-sm text-neutral-700 transition hover:bg-neutral-100"
          >
            ← 返回首页
          </Link>
        </div>

        {/* 当前身份 */}
        <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-neutral-200 bg-white px-4 py-3 text-sm sm:px-5">
          <span className="text-neutral-500">当前身份</span>
          <span className="font-medium text-neutral-900">{identity}</span>
          <span className="hidden h-4 w-px bg-neutral-200 sm:inline-block" />
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
            <Link href="/login" className="text-blue-700 hover:underline">
              学生登录
            </Link>
            <Link href="/teacher/login" className="text-emerald-700 hover:underline">
              教师登录
            </Link>
            <Link href="/admin/login" className="text-violet-700 hover:underline">
              管理员登录
            </Link>
          </div>
        </div>

        {/* 状态图例 */}
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-neutral-500">
          <span>状态说明：</span>
          {STATUS_LEGEND.map((s) => (
            <span key={s.status} className="flex items-center gap-1.5">
              <span
                className={`rounded border px-1.5 py-0.5 text-[11px] font-medium ${STATUS_META[s.status].cls}`}
              >
                {STATUS_META[s.status].label}
              </span>
              <span>{s.hint}</span>
            </span>
          ))}
        </div>

        {/* 三端分区 */}
        <div className="mt-8 space-y-10">
          {SECTIONS.map((sec) => (
            <section key={sec.key} aria-labelledby={`sec-${sec.key}`}>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className={`h-2.5 w-2.5 rounded-full ${sec.dot}`} />
                  <h2
                    id={`sec-${sec.key}`}
                    className="text-base font-semibold text-neutral-900 sm:text-lg"
                  >
                    {sec.title}
                  </h2>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${sec.chip}`}
                  >
                    {sec.pages.length} 页
                  </span>
                </div>
                <div className="flex items-center gap-3 text-xs">
                  <span className="text-neutral-500">{sec.subtitle}</span>
                  {canEnter[sec.key] ? (
                    <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700">
                      当前可进入
                    </span>
                  ) : (
                    <Link
                      href={sec.loginHref}
                      className="font-medium text-neutral-700 underline decoration-neutral-300 underline-offset-2 hover:text-neutral-900"
                    >
                      {sec.loginLabel} →
                    </Link>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {sec.pages.map((p) => {
                  const st = STATUS_META[p.status];
                  return (
                    <Link
                      key={p.href}
                      href={p.href}
                      className={`group flex flex-col rounded-2xl border border-neutral-200 bg-white p-4 transition ${sec.linkHover}`}
                    >
                      <div className="flex items-start gap-3">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-xl">
                          {p.icon}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span className="text-sm font-semibold text-neutral-900">
                              {p.name}
                            </span>
                            <span
                              className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${st.cls}`}
                            >
                              {st.label}
                            </span>
                          </div>
                          <div className="mt-0.5 truncate font-mono text-[11px] text-neutral-400">
                            {p.href}
                          </div>
                        </div>
                      </div>
                      <p className="mt-2.5 text-xs leading-relaxed text-neutral-600">
                        {p.desc}
                      </p>
                      <div className="mt-3 text-xs font-medium text-neutral-500 group-hover:text-neutral-800">
                        打开页面 →
                      </div>
                    </Link>
                  );
                })}
              </div>
            </section>
          ))}
        </div>

        {/* 入口页 */}
        <section className="mt-10">
          <h2 className="text-base font-semibold text-neutral-900 sm:text-lg">
            入口与登录页
          </h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {[
              { href: "/", label: "首页 /" },
              { href: "/login", label: "学生登录 /login" },
              { href: "/teacher/login", label: "教师登录 /teacher/login" },
              { href: "/admin/login", label: "管理员登录 /admin/login" },
            ].map((e) => (
              <Link
                key={e.href}
                href={e.href}
                className="rounded-full border border-neutral-200 bg-white px-3.5 py-1.5 text-xs text-neutral-700 transition hover:border-neutral-400 hover:text-neutral-900"
              >
                {e.label}
              </Link>
            ))}
          </div>
        </section>

        <p className="mt-10 text-xs leading-relaxed text-neutral-400">
          说明：未登录对应端的页面时，点卡片会先跳转到该端登录页，这是正常的访问守卫。
        </p>
      </div>
    </div>
  );
}
