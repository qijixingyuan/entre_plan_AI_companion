/**
 * 模型供应商预设 + 模型名自动识别（2026-12-31 新增）
 *
 * 起因：后台新增通道要手填「通道名 / 接口地址 / 模型名」四项，模型名写错（如把
 * deepseek 写成模型名）保存时发现不了，直到学生调用才报 HTTP 400：
 * 「The supported API model names are deepseek-flash, deepseek-v4-pro, but you passed deepseek.」
 *
 * 现在：选供应商 → 填 API Key → 保存。接口地址与模型名自动填：
 *   1. 地址取供应商预设；
 *   2. 保存时服务端拿 Key 去问该平台 `GET /models`（OpenAI 兼容通用接口），
 *      从真实可用列表里挑一个适合课堂对话的模型（偏好见各 preset.prefer）；
 *   3. 查不到列表（个别平台不开放）时，退回预设默认模型或原填写值。
 *
 * 本文件不依赖数据库 / Node 专用模块，前后端都可直接 import。
 */

export interface ProviderPreset {
  key: string;
  label: string;
  baseUrl: string;
  /** 预设默认模型；留空表示必须靠自动识别（如火山方舟按模型名/接入点计费） */
  defaultModel: string;
  /** 自动挑选偏好：按顺序取第一个命中的；不写则用通用偏好 */
  prefer: RegExp[];
  /** 到哪儿申请 Key（界面提示用） */
  keyHint: string;
}

export const PROVIDER_PRESETS: ProviderPreset[] = [
  {
    key: "dashscope",
    label: "阿里云百炼（通义千问）",
    baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    defaultModel: "qwen-plus",
    prefer: [/^qwen[-\d.]*plus$/i, /^qwen[-\d.]*flash$/i, /^qwen[-\d.]*turbo$/i, /^qwen[-\d.]*max$/i, /^qwen/i],
    keyHint: "阿里云百炼控制台 → API-KEY 管理 → 创建 API-KEY",
  },
  {
    key: "deepseek",
    label: "DeepSeek 官方",
    baseUrl: "https://api.deepseek.com/v1",
    defaultModel: "deepseek-chat",
    prefer: [/^deepseek-chat$/i, /^deepseek[-a-z\d.]*flash/i, /^deepseek/i],
    keyHint: "platform.deepseek.com → API keys → 创建 API key",
  },
  {
    key: "siliconflow",
    label: "硅基流动 SiliconFlow",
    baseUrl: "https://api.siliconflow.cn/v1",
    defaultModel: "deepseek-ai/DeepSeek-V4.1-Flash",
    prefer: [
      /^deepseek-ai\/DeepSeek-V4\.1-Flash$/i,
      /^deepseek-ai\/DeepSeek-V4\.1-Flash-\d+$/i,
      /^deepseek-ai\/.*flash/i,
      /^deepseek-ai\/deepseek/i,
      /^Qwen\/Qwen[\d.]*[-.](plus|turbo)$/i,
      /^zai-org\/GLM-[\d.]*-Flash$/i,
      /^moonshotai\/Kimi/i,
    ],
    keyHint: "cloud.siliconflow.cn → API 密钥 → 新建密钥（模型名带 deepseek-ai/ 前缀）",
  },
  {
    key: "ark",
    label: "火山方舟（豆包）",
    baseUrl: "https://ark.cn-beijing.volces.com/api/v3",
    defaultModel: "",
    prefer: [/^doubao[-\w.]*seed/i, /^doubao/i],
    keyHint: "火山引擎方舟控制台 → API Key 管理（需先开通模型）",
  },
  {
    key: "moonshot",
    label: "月之暗面 Kimi",
    baseUrl: "https://api.moonshot.cn/v1",
    defaultModel: "moonshot-v1-8k",
    prefer: [/^kimi-k\d/i, /^moonshot-v1-8k$/i, /^moonshot/i],
    keyHint: "platform.moonshot.cn → API Key 管理 → 新建",
  },
  {
    key: "zhipu",
    label: "智谱 GLM",
    baseUrl: "https://open.bigmodel.cn/api/paas/v4",
    defaultModel: "glm-4-flash",
    prefer: [/^glm-4-flash$/i, /^glm-4-air$/i, /^glm-[\d.]+flash/i, /^glm/i],
    keyHint: "智谱开放平台 bigmodel.cn → API 密钥 → 添加",
  },
];

/** 「其他（手动填写）」占位项，不在 PROVIDER_PRESETS 内 */
export const CUSTOM_PROVIDER_KEY = "custom";

export function findPreset(key: string | undefined | null): ProviderPreset | undefined {
  if (!key) return undefined;
  return PROVIDER_PRESETS.find((p) => p.key === key);
}

/** 按接口地址反查供应商（编辑已有通道时用），查不到返回空 */
export function findPresetByBaseUrl(baseUrl: string): ProviderPreset | undefined {
  const u = (baseUrl || "").trim().replace(/\/+$/, "").toLowerCase();
  if (!u) return undefined;
  return PROVIDER_PRESETS.find((p) => p.baseUrl.toLowerCase() === u);
}

/** 不是通用对话用的模型（向量、语音、生图、审核、翻译、代码、文档/研究专用等），自动挑模型时排除 */
const NON_CHAT_RE =
  /(embed|rerank|tts|whisper|asr|speech|audio|realtime|image|video|ocr|translat|moderation|safety|guard|voice|sora|character|research|intent|doc-turbo|document|coder|-code\b|\bcode\b)/i;

/** 同一档里怎么排：快而便宜的一档优先（课堂多人并发，限流风险低）；带预览标记的往后排 */
const FAST_RE = /(flash|turbo|lite|mini|air|haiku|fast)/i;
const MID_RE = /(plus|chat)/i;
const CAPABLE_RE = /(pro|max|ultra|opus|sonnet)/i;
const PREVIEW_RE = /(preview|beta|experimental|alpha|exp\b)/i;
const THINK_RE = /(reasoner|thinking|-r1\b|^r1\b|^o1\b|^o3\b)/i;

function scoreModel(id: string): number {
  let score = 0;
  if (FAST_RE.test(id)) score += 22;
  else if (MID_RE.test(id)) score += 20;
  else if (CAPABLE_RE.test(id)) score += 8;
  if (PREVIEW_RE.test(id)) score -= 6;
  if (THINK_RE.test(id)) score -= 15;
  return score;
}

/**
 * 从平台返回的模型列表里挑一个模型名；挑不出返回空串。
 * 规则：先按供应商偏好（preset.prefer，精确锚定的正则）找；没有命中再按通用打分
 * （快模型 > 强模型 > 未知 > 思考/推理模型 > 预览版），同分取名字最短的（通常是官方主名，如 qwen3.8-flash 优于 ZHIPU/GLM-5.4）。
 */
export function pickModel(ids: string[], preset?: ProviderPreset): string {
  const clean = ids.map((s) => s.trim()).filter(Boolean);
  if (clean.length === 0) return "";
  const chat = clean.filter((id) => !NON_CHAT_RE.test(id));
  const pool = chat.length > 0 ? chat : clean;

  if (preset) {
    for (const re of preset.prefer) {
      const hit = pool.find((id) => re.test(id));
      if (hit) return hit;
    }
  }
  let best = pool[0];
  let bestScore = scoreModel(best);
  for (const id of pool.slice(1)) {
    const s = scoreModel(id);
    if (s > bestScore || (s === bestScore && id.length < best.length)) {
      best = id;
      bestScore = s;
    }
  }
  return best;
}

export interface ModelDiscovery {
  ids: string[];
  /** 接口是否通（拿没拿到 HTTP 状态码） */
  reached: boolean;
  status: number;
  /** 鉴权失败（Key 不对）——保存前就能拦下来 */
  authFailed: boolean;
  error?: string;
}

/**
 * 问平台「你有哪些模型」：GET {baseUrl}/models（OpenAI 兼容平台通用）。
 * 任何异常都不抛，只把原因放进 error，由调用方决定退回预设还是报错。
 */
export async function discoverModels(
  baseUrl: string,
  apiKey: string,
  timeoutMs = 10000
): Promise<ModelDiscovery> {
  const url = `${(baseUrl || "").trim().replace(/\/+$/, "")}/models`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: "GET",
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: ctrl.signal,
    });
    const text = await res.text();
    if (!res.ok) {
      const brief = text.replace(/\s+/g, " ").slice(0, 160);
      return {
        ids: [],
        reached: true,
        status: res.status,
        authFailed: res.status === 401 || res.status === 403,
        error: `查询模型列表失败（HTTP ${res.status}）：${brief}`,
      };
    }
    let ids: string[] = [];
    try {
      const json = JSON.parse(text) as {
        data?: Array<{ id?: string }>;
        models?: Array<{ id?: string; name?: string; model?: string }>;
      };
      const list = Array.isArray(json.data) ? json.data : Array.isArray(json.models) ? json.models : [];
      ids = list
        .map((m) => (m as { id?: string; name?: string; model?: string }).id
          || (m as { name?: string }).name
          || (m as { model?: string }).model
          || "")
        .filter((s): s is string => Boolean(s));
    } catch {
      return { ids: [], reached: true, status: res.status, authFailed: false, error: "平台返回的不是合法 JSON" };
    }
    return { ids, reached: true, status: res.status, authFailed: false };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { ids: [], reached: false, status: 0, authFailed: false, error: `连接失败：${msg}` };
  } finally {
    clearTimeout(timer);
  }
}

export interface ChannelModelResolution {
  /** 最终采用的模型名；空串 = 确实定不下来，需要人填 */
  model: string;
  /** 来源：given=沿用填写值 / discovered=自动识别 / preset=预设默认 / none=失败 */
  source: "given" | "discovered" | "preset" | "none";
  /** Key 鉴权失败（服务端应直接拒绝保存） */
  authFailed: boolean;
  /** 给人看的一句说明（自动改写了模型名、识别失败原因等） */
  note: string;
}

/**
 * 决定一条通道最终用哪个模型：
 *  - 能拿到平台模型列表：填写值在列表里就用它；不在列表里就自动换成一个可用的；
 *  - 拿不到列表（平台没开 / 网络不通）：用填写值，没有就用预设默认。
 */
export async function resolveChannelModel(opts: {
  baseUrl: string;
  apiKey: string;
  requestedModel?: string;
  providerKey?: string;
}): Promise<ChannelModelResolution> {
  const preset = findPreset(opts.providerKey);
  const requested = (opts.requestedModel || "").trim();
  const found = await discoverModels(opts.baseUrl, opts.apiKey);

  if (found.authFailed) {
    return {
      model: "",
      source: "none",
      authFailed: true,
      note: `API Key 无效或无权限（HTTP ${found.status}），请检查是否复制完整`,
    };
  }

  if (found.ids.length > 0) {
    if (requested && found.ids.includes(requested)) {
      return { model: requested, source: "given", authFailed: false, note: "" };
    }
    const picked = pickModel(found.ids, preset);
    if (picked) {
      return {
        model: picked,
        source: "discovered",
        authFailed: false,
        note: requested
          ? `原填模型名「${requested}」在该平台不可用，已自动改为「${picked}」`
          : `已从平台可用列表自动识别模型「${picked}」`,
      };
    }
  }

  if (requested) return { model: requested, source: "given", authFailed: false, note: "" };
  if (preset?.defaultModel) {
    return {
      model: preset.defaultModel,
      source: "preset",
      authFailed: false,
      note: `未能查询平台模型列表，已使用预设默认模型「${preset.defaultModel}」`,
    };
  }
  return {
    model: "",
    source: "none",
    authFailed: false,
    note: found.error || "未能查询到该平台的可用模型",
  };
}
