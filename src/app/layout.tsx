import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "创业计划书 AI 协作 Harness",
  description: "认知伙伴 · 5 点启动金 · BP 跑机 4 回合",
};

/**
 * 根布局只留页面骨架（2026-12-31 三端分离）。
 * 侧边栏按端各自维护：student/layout.tsx、teacher/(panel)/layout.tsx、admin/(panel)/layout.tsx，
 * 学生登录后不再看到教师端入口与「演示学生 student-demo」占位名。
 */
export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body className="flex min-h-screen bg-neutral-50 text-neutral-900 antialiased">
        {children}
      </body>
    </html>
  );
}
