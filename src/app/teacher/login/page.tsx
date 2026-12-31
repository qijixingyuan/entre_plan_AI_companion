"use client";
import Link from "next/link";
import { useState } from "react";

/** 教师端口令登录页（2026-12-31，口令由管理员设置或服务器环境变量提供） */
export default function TeacherLoginPage() {
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!code.trim()) {
      setError("请输入教师口令");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/teacher/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: code.trim() }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setError(json.error || "登录失败，请重试");
        setBusy(false);
        return;
      }
      window.location.href = "/teacher/dashboard";
    } catch {
      setError("网络错误，请重试");
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-neutral-50 px-4 py-16">
      <div className="mx-auto max-w-md">
        <div className="text-center">
          <div className="text-3xl">👩‍🏫</div>
          <h1 className="mt-3 text-xl font-semibold text-neutral-900">教师工作台</h1>
          <p className="mt-2 text-sm text-neutral-600">输入教师口令进入</p>
        </div>

        <form
          onSubmit={submit}
          className="mt-8 space-y-4 rounded-2xl border border-neutral-200 bg-white p-6 shadow-sm"
        >
          <label className="block text-sm font-medium text-neutral-700" htmlFor="teacher-code">
            教师口令
          </label>
          <input
            id="teacher-code"
            type="password"
            autoComplete="current-password"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="请输入口令"
            className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm text-neutral-900 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
          />
          {error ? <div className="text-sm text-red-600">{error}</div> : null}
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-60"
          >
            {busy ? "登录中…" : "进入教师端"}
          </button>
          <div className="text-center text-xs text-neutral-500">
            <Link href="/" className="hover:text-neutral-700">
              ← 返回首页
            </Link>
          </div>
        </form>
      </div>
    </div>
  );
}
