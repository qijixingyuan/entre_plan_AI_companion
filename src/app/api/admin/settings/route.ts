import { NextRequest, NextResponse } from "next/server";
import { denyUnlessAdmin, getAccessCodeStatus } from "@/lib/auth";
import {
  getSettings,
  updateSettings,
  validateSettings,
  type AppSettings,
} from "@/lib/settings";

export const dynamic = "force-dynamic";

/** GET /api/admin/settings —— 闸门与阈值配置 + 口令配置状态 */
export async function GET() {
  const deny = await denyUnlessAdmin();
  if (deny) return deny;

  const [settings, teacherCode, adminCode] = await Promise.all([
    getSettings(),
    getAccessCodeStatus("teacher"),
    getAccessCodeStatus("admin"),
  ]);
  return NextResponse.json({
    ok: true,
    data: { settings, accessCodes: { teacher: teacherCode, admin: adminCode } },
  });
}

/** PUT /api/admin/settings —— 保存配置（只接受已知字段，校验通过才整体写入） */
export async function PUT(req: NextRequest) {
  const deny = await denyUnlessAdmin();
  if (deny) return deny;

  let body: Partial<AppSettings>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "请求格式错误" }, { status: 400 });
  }

  const patch: Partial<AppSettings> = {};
  if (body.task_repeat_threshold !== undefined) {
    patch.task_repeat_threshold = Number(body.task_repeat_threshold);
  }
  if (body.sequence_gate_enabled !== undefined) {
    patch.sequence_gate_enabled = Boolean(body.sequence_gate_enabled);
  }
  if (body.quote_gate_enabled !== undefined) {
    patch.quote_gate_enabled = Boolean(body.quote_gate_enabled);
  }
  if (body.quote_gate_threshold !== undefined) {
    patch.quote_gate_threshold = Number(body.quote_gate_threshold);
  }
  if (body.history_message_limit !== undefined) {
    patch.history_message_limit = Number(body.history_message_limit);
  }
  if (body.guard_extra_instruction !== undefined) {
    patch.guard_extra_instruction = String(body.guard_extra_instruction).slice(0, 4000);
  }

  const errors = validateSettings(patch);
  if (errors.length > 0) {
    return NextResponse.json({ ok: false, error: errors.join("；") }, { status: 400 });
  }

  await updateSettings(patch);
  const settings = await getSettings();
  return NextResponse.json({ ok: true, data: { settings } });
}
