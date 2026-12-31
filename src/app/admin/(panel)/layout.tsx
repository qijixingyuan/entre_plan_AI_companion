import AppSidebar from "@/components/AppSidebar";

export const dynamic = "force-dynamic";

const ADMIN_LINKS = [
  { href: "/admin/models", label: "模型配置", icon: "🤖" },
  { href: "/admin/settings", label: "闸门与阈值", icon: "🎚" },
  { href: "/admin/students", label: "班级与学生", icon: "👥" },
];

/** 管理后台独立布局（2026-12-31）：免登直达，无口令、无退出 */
export default function AdminLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <>
      <AppSidebar
        brand="⚙️ BP Harness"
        brandSub="系统管理后台"
        sectionLabel="管理后台"
        accent="violet"
        links={ADMIN_LINKS}
        footerName="管理后台"
        overviewHref="/"
        extraFooterLink={{ href: "/teacher/dashboard", label: "进入教师端" }}
      />
      <main className="min-w-0 flex-1 pt-14 md:ml-60 md:pt-0">{children}</main>
    </>
  );
}
