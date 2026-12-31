import { redirect } from "next/navigation";
import AppSidebar from "@/components/AppSidebar";
import { hasRole } from "@/lib/auth";

export const dynamic = "force-dynamic";

const ADMIN_LINKS = [
  { href: "/admin/models", label: "模型配置", icon: "🤖" },
  { href: "/admin/settings", label: "闸门与阈值", icon: "🎚" },
  { href: "/admin/students", label: "班级与学生", icon: "👥" },
];

/** 管理后台独立布局（2026-12-31）：仅管理员 Cookie 可进入 */
export default async function AdminLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  if (!(await hasRole("admin"))) redirect("/admin/login");

  return (
    <>
      <AppSidebar
        brand="⚙️ BP Harness"
        brandSub="系统管理后台"
        sectionLabel="管理后台"
        accent="violet"
        links={ADMIN_LINKS}
        footerName="管理员"
        footerSub="口令登录会话"
        logoutApi="/api/admin/logout"
        loginHref="/admin/login"
        overviewHref="/overview"
        extraFooterLink={{ href: "/teacher/dashboard", label: "进入教师端" }}
      />
      <main className="min-w-0 flex-1 pt-14 md:ml-60 md:pt-0">{children}</main>
    </>
  );
}
