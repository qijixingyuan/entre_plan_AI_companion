import { redirect } from "next/navigation";
import AppSidebar from "@/components/AppSidebar";
import { isTeacherOrAdmin, hasRole } from "@/lib/auth";

export const dynamic = "force-dynamic";

const TEACHER_LINKS = [
  { href: "/teacher/dashboard", label: "班级看板", icon: "📈" },
  { href: "/teacher/rubric", label: "量规配置", icon: "⚖" },
  { href: "/teacher/review", label: "抽样覆核", icon: "🔍" },
  { href: "/teacher/events", label: "事件库", icon: "📚" },
  { href: "/teacher/archives", label: "交互存档", icon: "📦" },
];

/** 教师端独立布局（2026-12-31）：需教师或管理员 Cookie，未登录跳 /teacher/login */
export default async function TeacherLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  if (!(await isTeacherOrAdmin())) redirect("/teacher/login");
  const admin = await hasRole("admin");

  return (
    <>
      <AppSidebar
        brand="👩‍🏫 BP Harness"
        brandSub="教师工作台"
        sectionLabel="教师端"
        accent="emerald"
        links={TEACHER_LINKS}
        footerName={admin ? "管理员" : "教师"}
        footerSub="口令登录会话"
        logoutApi="/api/teacher/logout"
        loginHref="/teacher/login"
        overviewHref="/overview"
        extraFooterLink={admin ? { href: "/admin/models", label: "进入管理后台" } : undefined}
      />
      <main className="min-w-0 flex-1 pt-14 md:ml-60 md:pt-0">{children}</main>
    </>
  );
}
