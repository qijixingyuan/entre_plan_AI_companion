"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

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
 *
 * 移动端适配（2026-12-31）：
 *  - 桌面（md 及以上）保持固定左侧栏 w-60；
 *  - 手机（< md）收成顶部条（品牌 + 菜单按钮），点开为左侧抽屉 + 遮罩；
 *  - 切换页面后抽屉自动关闭。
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
  overviewHref,
  hideMobileHeader,
}: {
  brand: string;
  brandSub: string;
  sectionLabel: string;
  accent: Accent;
  links: SidebarLink[];
  footerName: string;
  footerSub?: string;
  logoutApi?: string;
  loginHref?: string;
  extraFooterLink?: { href: string; label: string };
  overviewHref?: string;
  /** 学生端手机改用底部 Tab 栏（2027-01-01）：隐藏手机顶部条，桌面侧栏不受影响 */
  hideMobileHeader?: boolean;
}) {
  const pathname = usePathname();
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const c = ACCENTS[accent];

  // 切换路由自动收起抽屉
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  // 抽屉打开时锁定背景滚动
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  async function logout() {
    if (!logoutApi || !loginHref) return;
    setBusy(true);
    try {
      await fetch(logoutApi, { method: "POST" });
    } catch {
      // 即使请求失败也回到登录页
    }
    window.location.href = loginHref;
  }

  const nav = (
    <>
      <div className="flex items-center justify-between border-b border-neutral-100 px-4 py-4">
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold tracking-tight text-neutral-900">
            {brand}
          </div>
          <div className="mt-0.5 truncate text-xs text-neutral-500">{brandSub}</div>
        </div>
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="关闭菜单"
          className="ml-2 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-neutral-200 text-neutral-600 md:hidden"
        >
          ✕
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4">
        <div className={`mb-2 px-2 text-xs font-medium ${c.section}`}>{sectionLabel}</div>
        {links.map((l) => {
          const active = pathname === l.href || pathname.startsWith(`${l.href}/`);
          return (
            <Link
              key={l.href}
              href={l.href}
              className={`flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm leading-tight transition-colors md:py-2 ${
                active ? c.active : c.idle
              }`}
            >
              <span className="text-base">{l.icon}</span>
              {l.label}
            </Link>
          );
        })}
        {overviewHref ? (
          <Link
            href={overviewHref}
            className="mt-4 flex items-center gap-2 rounded-lg border border-dashed border-neutral-300 px-3 py-2 text-xs text-neutral-600 hover:bg-neutral-50"
          >
            总页面
          </Link>
        ) : null}
        {extraFooterLink ? (
          <Link
            href={extraFooterLink.href}
            className="mt-2 flex items-center gap-2 rounded-lg border border-dashed border-neutral-300 px-3 py-2 text-xs text-neutral-600 hover:bg-neutral-50"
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
        {logoutApi && loginHref ? (
          <button
            type="button"
            onClick={logout}
            disabled={busy}
            className={`mt-2 w-full rounded-lg border px-3 py-2 text-xs transition-colors disabled:opacity-50 md:py-1.5 ${c.ring} text-neutral-700 hover:bg-neutral-50`}
          >
            {busy ? "正在退出…" : "退出登录"}
          </button>
        ) : null}
      </div>
    </>
  );

  return (
    <>
      {/* 手机顶部条：只在小屏出现（学生端改用底部 Tab 栏时隐藏） */}
      {hideMobileHeader ? null : (
        <header className="fixed inset-x-0 top-0 z-30 flex h-14 items-center gap-3 border-b border-neutral-200 bg-white px-4 md:hidden">
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-label="打开菜单"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-neutral-200 text-lg text-neutral-700"
          >
            ☰
          </button>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold text-neutral-900">{brand}</div>
          </div>
          <div className="max-w-[40%] truncate text-right text-xs text-neutral-500">
            {footerName}
          </div>
        </header>
      )}

      {/* 手机抽屉遮罩 */}
      {open ? (
        <div
          aria-hidden="true"
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-40 bg-black/40 md:hidden"
        />
      ) : null}

      {/* 侧边栏：桌面固定显示；手机为可滑出的抽屉 */}
      <aside
        className={`fixed left-0 top-0 z-50 flex h-dvh w-60 flex-col border-r border-neutral-200 bg-white transition-transform duration-200 md:z-20 md:h-screen md:translate-x-0 ${
          open ? "translate-x-0 shadow-xl md:shadow-none" : "-translate-x-full"
        }`}
      >
        {nav}
      </aside>
    </>
  );
}
