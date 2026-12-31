/**
 * 系统配置（app_settings 表）—— 2026-12-31 管理后台可调项
 *
 * 背景：阈值/闸门开关原本写死在源码里（如 TASK_REPEAT_THRESHOLD = 0.68），
 * 教师想调一个数就得改代码 + 重新部署。现在收敛到一张 key-value 表，
 * 管理后台可改、即时生效；代码里保留同一份默认值，库中没记录时按默认走。
 */
import { db, schema } from "@/db";
import { eq } from "drizzle-orm";

export interface AppSettings {
  /** 任务重复判定阈值（0-1，越高越宽松）：见 src/lib/task-fingerprint.ts */
  task_repeat_threshold: number;
  /** 承重节点顺序硬闸门开关（默认开） */
  sequence_gate_enabled: boolean;
  /** 原话数量硬闸门开关（2026-11-04 停用，默认关；教师可重新启用） */
  quote_gate_enabled: boolean;
  /** 原话数量硬闸门门槛（条） */
  quote_gate_threshold: number;
  /** 每次调用 AI 时带入的历史消息条数上限 */
  history_message_limit: number;
  /** 追加到守门人 system prompt 末尾的补充指令（空 = 不追加） */
  guard_extra_instruction: string;
}

export const SETTING_DEFAULTS: AppSettings = {
  task_repeat_threshold: 0.68,
  sequence_gate_enabled: true,
  quote_gate_enabled: false,
  quote_gate_threshold: 3,
  history_message_limit: 20,
  guard_extra_instruction: "",
};

type SettingKey = keyof AppSettings;

function parseSetting<K extends SettingKey>(key: K, raw: string | undefined): AppSettings[K] {
  const def = SETTING_DEFAULTS[key];
  if (raw === undefined) return def;
  if (typeof def === "boolean") return (raw === "1" || raw === "true") as AppSettings[K];
  if (typeof def === "number") {
    const n = Number(raw);
    return (Number.isFinite(n) ? n : def) as AppSettings[K];
  }
  return raw as AppSettings[K];
}

/** 读取全部配置（库中没有的 key 用默认值补齐） */
export async function getSettings(): Promise<AppSettings> {
  const rows = await db.select().from(schema.appSettings);
  const map = new Map(rows.map((r) => [r.key, r.value]));
  const out = { ...SETTING_DEFAULTS };
  (Object.keys(SETTING_DEFAULTS) as SettingKey[]).forEach((k) => {
    if (map.has(k)) (out as Record<string, unknown>)[k] = parseSetting(k, map.get(k));
  });
  return out;
}

/** 写回若干项配置（仅接受已知 key；值统一转字符串存储） */
export async function updateSettings(patch: Partial<AppSettings>): Promise<void> {
  const now = new Date().toISOString();
  for (const key of Object.keys(patch)) {
    if (!(key in SETTING_DEFAULTS)) continue;
    const value = patch[key as SettingKey];
    if (value === undefined) continue;
    const str = typeof value === "boolean" ? (value ? "1" : "0") : String(value);
    await db
      .insert(schema.appSettings)
      .values({ key, value: str, updatedAt: now })
      .onConflictDoUpdate({
        target: schema.appSettings.key,
        set: { value: str, updatedAt: now },
      });
  }
}

/** 校验并夹取配置值，返回错误列表（空数组 = 全部合法） */
export function validateSettings(patch: Partial<AppSettings>): string[] {
  const errors: string[] = [];
  if (patch.task_repeat_threshold !== undefined) {
    const v = patch.task_repeat_threshold;
    if (!Number.isFinite(v) || v < 0.3 || v > 1) errors.push("任务重复阈值须在 0.30 ~ 1.00 之间");
  }
  if (patch.quote_gate_threshold !== undefined) {
    const v = patch.quote_gate_threshold;
    if (!Number.isInteger(v) || v < 1 || v > 20) errors.push("原话条数门槛须为 1 ~ 20 的整数");
  }
  if (patch.history_message_limit !== undefined) {
    const v = patch.history_message_limit;
    if (!Number.isInteger(v) || v < 2 || v > 60) errors.push("历史消息条数须为 2 ~ 60 的整数");
  }
  if (patch.guard_extra_instruction !== undefined) {
    if (typeof patch.guard_extra_instruction !== "string" || patch.guard_extra_instruction.length > 2000) {
      errors.push("补充指令须为文本且不超过 2000 字");
    }
  }
  return errors;
}

/** 单条读取辅助（其他地方按需取一个值时用） */
export async function getSetting<K extends SettingKey>(key: K): Promise<AppSettings[K]> {
  const rows = await db
    .select()
    .from(schema.appSettings)
    .where(eq(schema.appSettings.key, key))
    .limit(1);
  return parseSetting(key, rows[0]?.value);
}
