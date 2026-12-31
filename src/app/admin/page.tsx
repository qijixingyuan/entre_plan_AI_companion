import { redirect } from "next/navigation";

/** /admin 直接进模型配置（管理后台免登直达，2026-12-31） */
export default function AdminIndex() {
  redirect("/admin/models");
}
