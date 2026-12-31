"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

export interface SidebarLink {
  href: string;
  label: string;
  icon: string;
}

type Accent = "blue" | "emerald" | "violet";

const ACCENTS: Record<
  Accent,
  { active: string; idle: string; section: string; ring: string }
> = {
  blue: {
    active: "bg-blue-50 text-blue-700 font-medium",
    idle: "text-neutral-700 hover:bg-blue-50 hover:text-blue-700",
    section: "text-blue-600",
    ring: "border-blue-200",
  },
  emerald: {
    active: "bg-emerald-50 text-emerald-700 font-medium",
    idle: "text-neutral-700 hover:bg-emerald-50 hover:text-emerald-700",
    section: "text-emerald-600",
    ring: "border-emerald-200",
  },
  violet: {
    active: "bg-violet-50 text-violet-700 font-medium",
    idle: "text-neutral-700 hover:bg-violet-50 hover:text-violet-700",
    section: "text-violet-600",
    ring: "border-violet-200",
  },
};

/**
 * 三端共用侧边栏（2026-12-31）：学生端 / 教师端 / 管理后台各自传自己的链接与配色，
 * 不再把两端菜单混在同一个侧边栏里，也不会显示硬编码的「演示学生」。
 */
export default function AppSidebar({
  brand,
  brandSub,
  sectionLabel,
  accent,
  links,
  footerName,
  footerSub,
  logoutApi,
  loginHref,
  extraFooterLink,
}: {
  brand: string;
  brandSub: string;
  sectionLabel: string;
  accent: Accent;
  links: SidebarLink[];
  footerName: string;
  footerSub?: string;
  logoutApi: string;
  loginHref: string;
  extraFooterLink?: { href: string; label: string };
}) {
  const pathname = usePathname();
  const [busy, setBusy] = useState(false);
  const c = ACCENTS[accent];

  async function logout() {
    setBusy(true);
    try {
      await fetch(logoutApi, { method: "POST" });
    } catch {
      // 即使请求失败也回到登录页
    }
    window.location.href = loginHref;
  }

  return (
    <aside className="fixed left-0 top-0 z-20 flex h-screen w-60 flex-col border-r border-neutral-200 bg-white">
      <div className="border-b border-neutral-100 px-4 py-4">
        <div className="text-sm font-semibold tracking-tight text-neutral-900">
          {brand}
        </div>
        <div className="mt-0.5 text-xs text-neutral-500">{brandSub}</div>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4">
        <div className={`mb-2 px-2 text-xs font-medium ${c.section}`}>
          {sectionLabel}
        </div>
        {links.map((l) => {
          const active = pathname === l.href || pathname.startsWith(`${l.href}/`);
          return (
            <Link
              key={l.href}
              href={l.href}
              className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm leading-tight transition-colors ${
                active ? c.active : c.idle
              }`}
            >
              <span className="text-base">{l.icon}</span>
              {l.label}
            </Link>
          );
        })}
        {extraFooterLink ? (
          <Link
            href={extraFooterLink.href}
            className="mt-4 flex items-center gap-2 rounded-lg border border-dashed border-neutral-300 px-3 py-2 text-xs text-neutral-600 hover:bg-neutral-50"
          >
            ↩ {extraFooterLink.label}
          </Link>
        ) : null}
      </nav>

      <div className="border-t border-neutral-100 px-4 py-3">
        <div className="text-xs text-neutral-500">{footerName}</div>
        {footerSub ? (
          <div className="text-sm font-medium text-neutral-800">{footerSub}</div>
        ) : null}
        <button
          type="button"
          onClick={logout}
          disabled={busy}
          className={`mt-2 w-full rounded-lg border px-3 py-1.5 text-xs transition-colors disabled:opacity-50 ${c.ring} text-neutral-700 hover:bg-neutral-50`}
        >
          {busy ? "正在退出…" : "退出登录"}
        </button>
      </div>
    </aside>
  );
}
