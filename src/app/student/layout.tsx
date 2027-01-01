import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { getSessionUserId } from "@/lib/session";
import AppSidebar from "@/components/AppSidebar";
import StudentTabBar from "@/components/StudentTabBar";
import OnboardingTour from "@/components/OnboardingTour";

export const dynamic = "force-dynamic";

const STUDENT_LINKS = [
  { href: "/student/home", label: "学习主页", icon: "📊" },
  { href: "/student/chat", label: "AI 学伴", icon: "🤝" },
  { href: "/student/bp", label: "BP 文档", icon: "📝" },
  { href: "/student/materials", label: "我的素材", icon: "📚" },
  { href: "/student/records", label: "记录卡", icon: "🗂" },
  { href: "/student/coupons", label: "券商店", icon: "🎟" },
  { href: "/student/sim", label: "BP 跑机", icon: "🚀" },
  { href: "/student/archives", label: "提示词生成、交互存档", icon: "📦" },
  { href: "/student/me", label: "我的", icon: "👤" },
];

/**
 * 学生端独立布局（2026-12-31 三端分离）
 * 侧边栏只放学生自己的入口；底部显示当前登录学生的真实姓名与学号
 * （替换原来硬编码的「演示学生 student-demo」）。
 *
 * 2027-01-01 移动优先：手机端不再用顶部条 + 抽屉，改为底部 4 个 Tab
 * （首页 / AI 学伴 / 画布 / 我的，见 StudentTabBar）；桌面端仍用左侧固定栏。
 */
export default async function StudentLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const userId = await getSessionUserId();
  if (!userId) redirect("/login");

  const rows = await db
    .select({ name: schema.users.name, studentNo: schema.users.studentNo })
    .from(schema.users)
    .where(eq(schema.users.id, userId))
    .limit(1);
  if (!rows[0]) redirect("/login");

  return (
    <>
      <AppSidebar
        brand="🧠 BP Harness"
        brandSub="创业计划书 AI 协作"
        sectionLabel="学生端"
        accent="blue"
        links={STUDENT_LINKS}
        footerName={rows[0].name}
        footerSub={rows[0].studentNo ? `学号 ${rows[0].studentNo}` : undefined}
        logoutApi="/api/auth/logout"
        loginHref="/login"
        overviewHref="/"
        hideMobileHeader
      />
      <main className="student-main min-w-0 flex-1 md:ml-60">{children}</main>
      <StudentTabBar />
      <OnboardingTour />
    </>
  );
}
