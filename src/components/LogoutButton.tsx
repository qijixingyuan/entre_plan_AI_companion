"use client";
import { useState } from "react";

/** 学生端「我的」页的退出登录按钮（POST /api/auth/logout 后回登录页） */
export default function LogoutButton() {
  const [busy, setBusy] = useState(false);

  async function logout() {
    setBusy(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      /* 即使请求失败也回登录页 */
    }
    window.location.href = "/login";
  }

  return (
    <button
      type="button"
      onClick={logout}
      disabled={busy}
      className="w-full rounded-xl border border-neutral-300 bg-white px-4 py-3 text-sm font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-50"
    >
      {busy ? "正在退出…" : "退出登录"}
    </button>
  );
}
