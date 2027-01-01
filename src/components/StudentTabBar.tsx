"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/student/home", label: "首页", icon: "🏠" },
  { href: "/student/chat", label: "AI 学伴", icon: "🤝" },
  { href: "/student/bp", label: "画布", icon: "📝" },
  { href: "/student/me", label: "我的", icon: "👤" },
];

/**
 * 学生端手机底部 Tab 栏（2027-01-01 移动优先）
 * 只在 <md（768px）显示；桌面仍用左侧固定侧栏。
 * 高度 3.5rem = 56px，与 globals.css 的 .student-main 底部留白、chat 页高度扣减保持一致。
 */
export default function StudentTabBar() {
  const pathname = usePathname();

  function isActive(href: string): boolean {
    if (pathname === href || pathname.startsWith(`${href}/`)) return true;
    // 「我的」也算上它下面的素材库
    if (href === "/student/me" && pathname.startsWith("/student/materials")) return true;
    return false;
  }

  return (
    <nav
      aria-label="学生端底部导航"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-neutral-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
    >
      <div className="grid h-14 grid-cols-4">
        {TABS.map((t) => {
          const active = isActive(t.href);
          return (
            <Link
              key={t.href}
              href={t.href}
              aria-current={active ? "page" : undefined}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] leading-none transition-colors ${
                active ? "font-semibold text-blue-700" : "text-neutral-600"
              }`}
            >
              <span className="text-lg leading-none" aria-hidden="true">
                {t.icon}
              </span>
              <span>{t.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
