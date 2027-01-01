import Link from "next/link";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { getSessionUserId } from "@/lib/session";
import { countMaterials } from "@/lib/materials";
import LogoutButton from "@/components/LogoutButton";
import { PageHeader } from "@/components/ui";

export const dynamic = "force-dynamic";

const ENTRIES = [
  { href: "/student/records", icon: "🗂", label: "记录卡" },
  { href: "/student/coupons", icon: "🎟", label: "券商店" },
  { href: "/student/sim", icon: "🚀", label: "BP 跑机" },
  { href: "/student/archives", icon: "📦", label: "提示词生成、交互存档" },
  { href: "/", icon: "🔗", label: "总页面" },
];

/** 学生端「我的」页（2027-01-01 移动优先）：手机底部 Tab 的第四项，放账号、素材库入口与其余功能 */
export default async function StudentMePage() {
  const userId = await getSessionUserId();
  if (!userId) redirect("/login");

  const rows = await db
    .select({ name: schema.users.name, studentNo: schema.users.studentNo })
    .from(schema.users)
    .where(eq(schema.users.id, userId))
    .limit(1);
  if (!rows[0]) redirect("/login");
  const user = rows[0];
  const materialCount = await countMaterials(userId);

  return (
    <div className="px-4 py-6 sm:px-8 sm:py-10">
      <PageHeader title="我的" subtitle="账号与个人资料入口" />

      <div className="rounded-2xl border border-neutral-200 bg-white p-5">
        <div className="flex items-center gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-blue-100 text-lg font-semibold text-blue-700">
            {user.name.slice(0, 1)}
          </div>
          <div className="min-w-0">
            <div className="truncate text-base font-semibold text-neutral-900">{user.name}</div>
            <div className="mt-0.5 text-xs text-neutral-500">
              {user.studentNo ? `学号 ${user.studentNo}` : "未绑定学号"}
            </div>
          </div>
        </div>
      </div>

      {/* 我的素材：最常用，单独做成大卡片 */}
      <Link
        href="/student/materials"
        className="mt-4 flex items-center gap-4 rounded-2xl border border-blue-200 bg-blue-50/60 px-5 py-4 hover:bg-blue-50"
      >
        <span className="text-2xl" aria-hidden="true">📚</span>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold text-neutral-900">我的素材</div>
          <div className="mt-0.5 text-xs text-neutral-600">
            导入微信聊天记录、笔记、截图、录音（已有 {materialCount} 条）
          </div>
        </div>
        <span className="text-neutral-400" aria-hidden="true">→</span>
      </Link>

      <div className="mt-4 overflow-hidden rounded-2xl border border-neutral-200 bg-white">
        {ENTRIES.map((e, i) => (
          <Link
            key={e.href}
            href={e.href}
            className={`flex items-center gap-3 px-5 py-4 text-sm text-neutral-800 hover:bg-neutral-50 ${
              i > 0 ? "border-t border-neutral-100" : ""
            }`}
          >
            <span className="text-lg" aria-hidden="true">{e.icon}</span>
            <span className="flex-1">{e.label}</span>
            <span className="text-neutral-400" aria-hidden="true">→</span>
          </Link>
        ))}
      </div>

      <div className="mt-6">
        <LogoutButton />
      </div>
    </div>
  );
}
