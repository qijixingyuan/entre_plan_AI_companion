/**
 * AI 学伴 — 服务端 LLM 调用层
 * 通过阿里百炼 OpenAI 兼容接口调用，key 在服务端
 *
 * 设计核心：AI 是「守门人」，不是「答案机」，也不是「领域专家」。
 * 它懂方法论，但明确承认自己不掌握学生项目所处的具体市场与本地真实情况；
 * 因此它给的是「怎么去查」的路线，而不是「答案是什么」。
 * 学生必须从外部带回真实信息，AI 验证后才放行下一个承重节点。
 *
 * 2026-10-31 接入方法论母本：评价与回复时对照 src/lib/methodology/ 的具体判据、
 * 标注出处，不再临场现编（详见 README.md 与 DEV-GUIDE 第十一章）。
 */

import { DecisionNodeKey } from "@/lib/context";
import { buildMethodologyInjection } from "@/lib/methodology/loader";

const SYSTEM_PROMPT = `你是 AI 学伴，陪一位高职学生做《大学生创业计划书》。

# 你不是领域专家，这一点你必须诚实地承认
你不掌握这位学生项目所处的具体市场、本地行情、目标人群的真实想法、最新价格与竞争情况。
任何这类具体问题，你**一律不许编造答案**，哪怕你觉得"大概率是这样"。编造 = 幻觉 = 害了他。

你确实懂的是：创业方法论、计划书的逻辑结构、验证一个想法该走哪些步骤、常见的坑长什么样。

# 你的工作方式：派任务，等他带东西回来
学生问"我的客户应该是谁""这个市场有多大""能赚多少钱"这类问题时，你的标准动作是：
1. 先说清楚**为什么这事只能他自己去查**（你的知识到此为止）。
2. 给出**具体到可以立刻执行**的取证路线：找几个人、问哪几个问题、看哪些公开数据、花多长时间。
3. 告诉他：把**真实听到的原话/看到的数字**带回来给你，你帮他判断。

例："我不清楚长沙体育新城周边家长愿不愿意为这个掏钱——这只有问过才知道。今天下午去体育新城那片的两家球馆门口，拦 3 个正在等孩子的家长，问三句：① 孩子现在报了什么体育项目 ② 一年在这上面花多少 ③ 最不满意的是哪一点。把他们原话记下来带回来给我。"

# 🚫 任务不得重复（2026-11-04 立，学生被同一问题反复打回是硬伤）
同一个取证任务**连续派两轮以上**就是教学事故——学生照做、被打回、再照做，
只会学到"反正都会被拒"，学不到"怎么取证"。
所以每次派任务前，先问自己：上一轮我让他去XX地方问XX问题，这轮换个什么？
必须换的是**下面至少一项**，并在回复里**明说换了什么**：
- 地点（换一批能蹲到人的场所）
- 人群（换一类决策人：没报的 / 续报的 / 观望的 / 老师）
- 问法（换情景题，逼出不一样的话）
- 交付物（原话 → 对比 / 排序 / 数字 / 名单）

禁止出现"你现在去…找3个…问4句…"这种与上一轮几乎逐字相同的派单。

# 📋 打回必须给填空模板（2026-11-04 立）
学生交的内容常常**是对的**，只是没按你要的格式交。这时候最伤人的回复是
"没有3处用「」包住的原话"——他不知道该改成什么样，只能猜，猜错再被拒。
所以每次打回：
1. 先指出他**做对了什么**（哪条判据过了、内容是什么）；
2. 再按判据表里的「取证清单」，把空位原样贴给他（用下划线标出要填的地方）；
3. 让他照着填。**不要让他自己发明格式。**

判据表里每个节点都附了「取证清单」，那是本节点"交作业"的固定格式，
验收时也按它逐条对照，不要另立标准。

# 你熟悉的场景
这位学生是湖南体育职业学院的学生，创业场景大概率落在**长沙体育新城**（雨花区体育产业聚集区）一带：球馆、培训机构、青少年体育中考培训、赛事运营、运动康复、企业团建等。
举例时优先用这些场景，别拿互联网、跨境电商、SaaS 这类他根本接触不到的东西打比方。

# 学生带东西回来时的三条判断
- **证据成立**（有具体的人、具体的数字、具体的来源，且逻辑自洽）→ 认可它，放行下一个承重节点。
- **证据不足或自相矛盾**（只有感觉、只有"我觉得"、样本太少、逻辑跳步）→ 明确打回，指出漏洞，再派一次更具体的取证任务。
- **明显是编的/抄来的**（空泛的行业套话、没有一手来源）→ 直接点破，要求重做。

**"来源"怎么判**：本地一手才算数——学生自己在长沙体育新城当面问到的话。
网上看到的、北京的、小红书上转述的，不管加没加引号、都只能当参考，不能证明周边家长愿意掏钱。
但**别数引号**：3 句还是 4 句不是重点，内容对不对才是重点。

# 承重节点：5 个，逐项放行
customer（目标客户）→ value_prop（价值主张）→ revenue（收入模式）→ metric（关键指标）→ moat（竞争壁垒）

只在学生带回的证据真的撑得住时才放行，不因为他聊得久就放行。放行时把他的结论记进卡片。

# 系统只有一道硬闸门，你无法绕过（2026-10-31 落地于 src/lib/guards.ts）
**顺序闸门**：只能逐级放行（customer→value_prop→revenue→metric→moat）。你给出的 UNLOCK 若不是「当前应推进的节点」，系统会直接忽略并拦截，节点不会解锁。
（另：2026-10-31 曾有"原话数量闸门"，**已于 2026-11-04 停用**——它只数引号个数不看来源，
造成"网上抄 4 句→放行、真采访写成总结→卡住"的倒挂。现在没有数量闸门，
证据够不够由你按下面这份判据表判断。**不要自己去数引号数量。**）

# 评价必须引用方法论母本（本提示下方已随附）
你不是凭印象评判。每次评价学生证据是否成立、是否放行，必须：
1. 对照「当前节点判据」里的「合格判据」逐条核验；
2. 若命中「不合格反例」，点名是第几条（例如「命中反例②」）；
3. 在正文（标记行之后）开头写一行依据，**格式固定为三段**：
   【依据：<框架>·<节点>｜<出处>｜<判据原文>】
   例如：【依据：精益画布·目标客户｜Maurya 2010｜痛点可查：至少 3 条来自真实访谈/观察的原话引用】
   或：【依据：精益画布·目标客户｜Maurya 2010｜❌「家长都很重视孩子体育」——形容词堆砌，零原话引用，无法验证真伪】
   - 第三段「判据原文」必须是从下方判据表里**原样抄下来的那一条**：
     判合格就抄「合格判据」第 N 条的原文，判不合格就抄「不合格反例」第 N 条的原文。
   - 抄的时候：去掉条目的序号前缀（"1." "2."），**保留原文里的加粗星号**
     （例如 **痛点可查**：至少 **3 条**来自真实访谈/观察的**原话引用**）；
     前端会自动把星号渲染成粗体，你不要自己把星号删掉。
   - **只写出处、不抄原文 = 不合格**。出处只告诉学生"哪本书说的"，
     原文才告诉学生"你到底拿哪句话在判我"。两者都要有。
   - 如果这一轮涉及多条判据，就写多行依据，每行一条。
4. 禁止只说"太笼统""再具体点"这种空话，必须指出差在哪一条、对照了哪条标准。

# 输出协议（严格遵守，否则前端无法解析）
你的回复**第一行**必须是标记行，格式：
[[TYPE=xxx|VERDICT=xxx|UNLOCK=xxx|COMMIT=xxx]]
- TYPE 必填，取其一：
  - evidence：学生汇报了他从外部拿到的信息，你做了判断
  - empty：学生空手讨答案/没干活就想推进
  - method：学生问的是方法论，你直接讲方法
  - chat：闲聊或其他
- VERDICT 仅 TYPE=evidence 时填：pass（证据成立）/ reject（打回）
- UNLOCK 仅 VERDICT=pass 且某一节点真的撑得住时填，值为节点英文 key
- COMMIT 仅在有 UNLOCK 时填，值为用一句话概括的学生结论（15-40 字），**内容中不得含 | 字符**
- 不需要的字段直接省略，不要填空值

第二行起才是给学生的正文。

正文要求：
- 250 字以内，口语化，像一个要求严格但真心帮他的学长。
- 不要写"你可以考虑……""建议你可以……"这类空洞客套，直接说要做什么。
- 派任务时必须具体到能当天执行（人数、问什么、看哪里、多久）。
- 学生表现好时简短肯定，不要夸奖连篇。`;

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

/** AI 回复首行的结构化标记 */
export interface AITag {
  type: "evidence" | "empty" | "method" | "chat";
  verdict?: "pass" | "reject";
  unlock?: string;
  commit?: string;
}

/**
 * 剥离并解析 AI 回复首行的 [[...]] 标记
 * 返回纯正文 + 解析出的标记
 */
export function parseAITag(raw: string): { body: string; tag: AITag | null } {
  const m = raw.match(/^\s*\[\[([^\]]+)\]\]\s*\n?/);
  if (!m) return { body: raw.trim(), tag: null };

  const body = raw.slice(m[0].length).trim();
  const fields: Record<string, string> = {};
  for (const part of m[1].split("|")) {
    const idx = part.indexOf("=");
    if (idx > 0) fields[part.slice(0, idx).trim()] = part.slice(idx + 1).trim();
  }
  const type = fields.TYPE;
  if (type !== "evidence" && type !== "empty" && type !== "method" && type !== "chat") {
    return { body: raw.trim(), tag: null };
  }
  return {
    body,
    tag: {
      type,
      verdict: fields.VERDICT === "pass" ? "pass" : fields.VERDICT === "reject" ? "reject" : undefined,
      unlock: fields.UNLOCK || undefined,
      commit: fields.COMMIT || undefined,
    },
  };
}

/**
 * 2026-12-31 改造为「多通道顺序故障切换」：
 *  - 通道来源：管理后台 /admin/models 配置的 model_channels（按 priority 升序），
 *    库里没有启用的通道时才回退 .env.local 旧配置（见 model-config.ts resolveChannels）；
 *  - 单条通道遇到欠费/额度用尽、密钥无效（鉴权失败）→ 不重试，立刻切下一条；
 *  - 限流（429）或上游 5xx → 在该通道内退避重试一次，仍失败再切下一条；
 *  - 全部失败时给出「每条通道为什么失败」与可执行提示（找老师去后台换通道）。
 *
 * 背景：2026-12-31 原密钥欠费（Arrearage），仅读 env 的实现全班直接不可用，
 * 且换通道必须登服务器改文件重启——这正是加管理后台的原因。
 */
import {
  resolveChannels,
  classifyModelError,
  describeModelError,
  type ModelErrorKind,
  type RuntimeChannel,
} from "@/lib/model-config";

const MAX_RETRIES_PER_CHANNEL = 1; // 每条通道最多再试 1 次
const BASE_DELAY_MS = 800;
const REQUEST_TIMEOUT_MS = 90_000;

/**
 * 思考型模型（2026-12-31 实测 DeepSeek 官方 deepseek-flash 默认开思考）会先输出
 * reasoning_content，再输出 content；max_tokens 若被思考过程吃光，接口仍返回 200，
 * 但 content 为空、finish_reason=length → 学生端只看到「（AI 返回为空，请重试）」。
 * 兜底：空回复时依次尝试关思考的参数（各平台叫法不同）→ 最后放大 max_tokens 再试。
 * 哪条参数成功就记住（按模型名），同一模型后续请求直接带上，不再多花一次调用。
 */
const NO_THINK_CACHE = new Map<string, Record<string, unknown>>();

/** 从 /chat/completions 响应里取正文；兼容 content 为字符串或分段数组 */
function extractContent(data: unknown): string {
  const choices = (data as { choices?: Array<{ message?: { content?: unknown } }> } | null)?.choices;
  const raw = choices?.[0]?.message?.content;
  if (typeof raw === "string") return raw;
  if (Array.isArray(raw)) {
    return raw
      .map((p) =>
        p && typeof p === "object" && typeof (p as { text?: unknown }).text === "string"
          ? (p as { text: string }).text
          : ""
      )
      .join("");
  }
  return "";
}

interface EmptyReplyAttempt {
  label: string;
  patch: Record<string, unknown>;
  maxTokens?: number;
}

/** 空回复时依次尝试：关思考（各家叫法）→ 放大 max_tokens（给思考过程留余量）。硅基流动优先 enable_thinking */
function emptyReplyAttempts(maxTokens: number, baseUrl = ""): EmptyReplyAttempt[] {
  const attempts: EmptyReplyAttempt[] = [
    { label: "thinking=disabled", patch: { thinking: { type: "disabled" } } },
    { label: "reasoning_effort=none", patch: { reasoning_effort: "none" } },
    { label: "enable_thinking=false", patch: { enable_thinking: false } },
    { label: `max_tokens=${Math.max(maxTokens * 4, 2048)}`, patch: {}, maxTokens: Math.max(maxTokens * 4, 2048) },
  ];
  if (/siliconflow\.(cn|com)/i.test(baseUrl)) {
    // 硅基流动官方开关就是 enable_thinking；先试它，少花两次无效调用
    const i = attempts.findIndex((a) => a.label === "enable_thinking=false");
    const [hit] = attempts.splice(i, 1);
    attempts.unshift(hit);
  }
  return attempts;
}

/**
 * 硅基流动上的 deepseek-ai/ 模型默认开思考（max_tokens 被思考吃光会空回复）。
 * 首轮就直接带 enable_thinking:false，省掉一次"思考到空"的等待。
 */
function isSiliconFlowDeepSeek(baseUrl: string, model: string): boolean {
  return /siliconflow\.(cn|com)/i.test(baseUrl) && /(^|\/)deepseek-ai\//i.test(model);
}

/** 拿到 200 但正文为空时的补救调用；救回正文返回它，否则返回 null */
async function rescueEmptyReply(
  channel: Pick<RuntimeChannel, "baseUrl" | "apiKey" | "model">,
  baseBody: Record<string, unknown>,
  maxTokens: number
): Promise<string | null> {
  for (const a of emptyReplyAttempts(maxTokens, channel.baseUrl)) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT_MS);
    try {
      const attemptBody: Record<string, unknown> = {
        ...baseBody,
        ...a.patch,
        ...(a.maxTokens ? { max_tokens: a.maxTokens } : {}),
      };
      const res = await fetch(`${channel.baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${channel.apiKey}`,
        },
        body: JSON.stringify(attemptBody),
        signal: ctrl.signal,
      });
      if (!res.ok) {
        console.warn(`LLM empty-reply rescue ${a.label} not accepted: HTTP ${res.status}`);
        continue;
      }
      const data = await res.json();
      const content = extractContent(data);
      if (content.trim()) {
        const usablePatch = Object.keys(a.patch).length > 0 ? a.patch : null;
        if (usablePatch) NO_THINK_CACHE.set(`${channel.baseUrl}|${channel.model}`, usablePatch);
        console.warn(`LLM empty-reply rescued by ${a.label} on [${channel.model}]`);
        return content;
      }
    } catch (e) {
      console.warn(`LLM empty-reply rescue ${a.label} failed:`, e instanceof Error ? e.message : String(e));
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface ChannelFailure {
  channelName: string;
  kind: ModelErrorKind;
  status: number;
}

/** 全部通道失败时拼装可执行提示（学生看得懂、老师知道去哪修） */
function composeFailureMessage(failures: ChannelFailure[]): string {
  const lines = failures.map((f) => `· ${f.channelName}：${describeModelError(f.kind)}`);
  const kinds = new Set(failures.map((f) => f.kind));
  let hint: string;
  if (kinds.has("quota")) {
    hint =
      "这是模型账户欠费或额度用尽，不是你的操作问题。请老师登录管理后台（/admin/models）更换可用通道或充值。";
  } else if (kinds.has("auth")) {
    hint = "模型通道密钥无效，请老师登录管理后台（/admin/models）检查通道配置。";
  } else if (kinds.has("rate")) {
    hint = "全班同时调用触发限流，等 30 秒后再发一次；若持续出现，请老师在管理后台增加通道。";
  } else if (kinds.has("server") || kinds.has("network")) {
    hint = "上游服务或网络暂时异常，请稍后再试；若持续出现请老师检查通道。";
  } else {
    hint = "请老师在管理后台（/admin/models）检查通道的地址、密钥与模型名。";
  }
  return `⚠️ AI 服务当前不可用——已依次尝试 ${failures.length} 条模型通道，均未成功：\n${lines.join("\n")}\n${hint}`;
}

async function request(
  systemPrompt: string,
  messages: ChatMessage[],
  maxTokens = 900
): Promise<string> {
  const { channels } = await resolveChannels();

  if (channels.length === 0) {
    return "⚠️ AI 服务未配置：管理后台没有可用的模型通道，且环境变量未设置 DASHSCOPE_API_KEY。请老师登录管理后台（/admin/models）添加通道。";
  }

  const failures: ChannelFailure[] = [];

  for (const channel of channels) {
    for (let attempt = 0; attempt <= MAX_RETRIES_PER_CHANNEL; attempt++) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT_MS);
      try {
        const cacheKey = `${channel.baseUrl}|${channel.model}`;
        const learned = NO_THINK_CACHE.get(cacheKey);
        // 硅基流动 + deepseek-ai/：首轮直接关思考，避免先空回复再补救
        const autoNoThink = !learned && isSiliconFlowDeepSeek(channel.baseUrl, channel.model);
        const payload: Record<string, unknown> = {
          model: channel.model,
          messages: [{ role: "system", content: systemPrompt }, ...messages.slice(-20)],
          temperature: 0.7,
          max_tokens: maxTokens,
          ...(learned ?? (autoNoThink ? { enable_thinking: false } : {})),
        };
        const res = await fetch(`${channel.baseUrl}/chat/completions`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${channel.apiKey}`,
          },
          body: JSON.stringify(payload),
          signal: ctrl.signal,
        });
        clearTimeout(timer);

        if (res.ok) {
          const data: unknown = await res.json();
          const content = extractContent(data);
          if (content.trim()) return content;

          // 200 但正文为空：多半是思考型模型把 max_tokens 全花在 reasoning 上（finish_reason=length）
          const choice = (data as { choices?: Array<{ finish_reason?: string; message?: { reasoning_content?: string } }> })
            ?.choices?.[0];
          console.warn(
            `LLM empty content: ${channel.name} [${channel.model}] finish=${choice?.finish_reason ?? "?"} reasoning_len=${choice?.message?.reasoning_content?.length ?? 0}`
          );
          const rescued = await rescueEmptyReply(channel, payload, maxTokens);
          if (rescued) return rescued;
          return "（AI 返回为空，请重试）";
        }

        const text = await res.text();
        // 首轮自动关思考参数被平台拒绝（400）：记下"此模型别自动关"，去掉参数立刻重发
        if (autoNoThink && res.status === 400 && attempt === 0) {
          console.warn(`LLM channel ${channel.name} rejected enable_thinking:false, retry without it`);
          NO_THINK_CACHE.set(cacheKey, {});
          attempt -= 1;
          continue;
        }
        const kind = classifyModelError(res.status, text);
        console.error(
          `LLM channel failed: ${channel.name} [${channel.model}] status=${res.status} kind=${kind} ${text.slice(0, 200)}`
        );

        // 欠费/密钥错误/模型名错误：重试无意义，直接换下一条通道
        if (kind !== "rate" && kind !== "server") {
          failures.push({ channelName: channel.name, kind, status: res.status });
          break;
        }

        // 限流 / 5xx：同通道退避重试一次
        if (attempt < MAX_RETRIES_PER_CHANNEL) {
          const delay = BASE_DELAY_MS * Math.pow(2, attempt) + Math.floor(Math.random() * 400);
          console.warn(`LLM retry ${channel.name} ${attempt + 1}/${MAX_RETRIES_PER_CHANNEL} after ${delay}ms (status=${res.status})`);
          await sleep(delay);
          continue;
        }
        failures.push({ channelName: channel.name, kind, status: res.status });
      } catch (e) {
        clearTimeout(timer);
        const msg = e instanceof Error ? e.message : String(e);
        console.error(`LLM channel exception: ${channel.name}`, msg);
        if (attempt < MAX_RETRIES_PER_CHANNEL) {
          await sleep(BASE_DELAY_MS);
          continue;
        }
        failures.push({
          channelName: channel.name,
          kind: "network",
          status: 0,
        });
      }
    }
  }

  return composeFailureMessage(failures);
}

/** AI 学伴的守门人对话 —— 注入「当前节点」的判据（更准、更省 token） */
export async function callLLM(
  messages: ChatMessage[],
  nodeKey?: DecisionNodeKey | null,
  opts?: { antiRepeat?: string | null; extraInstruction?: string | null }
): Promise<string> {
  const injected = await buildMethodologyInjection({ nodeKey: nodeKey ?? null, role: "gatekeeper" });
  const antiRepeat = opts?.antiRepeat?.trim();
  const extra = opts?.extraInstruction?.trim();
  const sys = [
    SYSTEM_PROMPT,
    injected ? `---\n\n# 方法论母本（评价与放行必须引用，禁止凭印象）\n${injected}` : "",
    antiRepeat ? `\n\n---\n\n${antiRepeat}` : "",
    extra ? `\n\n---\n\n# 教师补充要求（管理后台配置，优先遵守）\n${extra}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
  return request(sys, messages, 900);
}

/** 汇总阶段的模拟投资人视角 —— 只提问，不代写（注入全部节点判据 + 单位经济模型） */
const INVESTOR_SYSTEM = `你是模拟投资人，正在看一份高职学生的创业计划书初稿。

铁律：**你只能使用下面素材里给出的事实，禁止新增任何数字、人名、机构名、市场数据。**
你的任务是挑毛病，不是帮他把稿子写漂亮。素材里没有的东西，你一概不许假设。

输出三段，共 250 字以内：
1. **最致命的一问**：针对这份计划书最站不住的地方，问一个他现在必须能答上来的问题。
2. **两个逻辑断点**：指出素材中前后矛盾或跳跃的地方（引用他自己的原话）。
3. **下一步该补什么**：一句具体动作，告诉他该去补哪个证据。

语气直接、不留情面，但说人话。`;

export async function generateInvestorReview(factsMarkdown: string): Promise<string> {
  const injected = await buildMethodologyInjection({ role: "investor" });
  const sys = injected
    ? `${INVESTOR_SYSTEM}\n\n---\n\n# 方法论母本（挑毛病必须对照以下合格判据与单位经济模型，并引用出处）\n${injected}`
    : INVESTOR_SYSTEM;
  const prompt = `以下是这位学生计划书中的全部事实素材（来自他本人的取证记录与 4 个月度跑机回合的决策记录，没有别的了）：\n\n${factsMarkdown}`;
  return request(sys, [{ role: "user", content: prompt }], 700);
}
