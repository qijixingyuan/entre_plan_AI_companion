/**
 * 素材库的模型调用（2027-01-01）：
 *  - 图片转文字（OCR）：走当前启用的模型通道，用多模态消息（image_url data URL）让模型转写；
 *    硅基流动的 deepseek-ai/ 模型默认开思考，这里同样带 enable_thinking:false。
 *  - 音频转文字（ASR）：硅基流动 /audio/transcriptions（OpenAI 兼容），默认用 SenseVoiceSmall。
 *
 * 任何异常都转成 { ok:false, error }，不向外抛。
 */
import { resolveChannels } from "@/lib/model-config";

const TIMEOUT_MS = 60_000;

const OCR_SYSTEM =
  "你是文字转写助手。把图片里的文字完整、准确地转写出来，保持原有顺序与换行；不要解释、不要总结、不要补写图片里没有的内容。";

const OCR_PROMPT =
  "请转写这张图片中的全部文字。如果是聊天记录截图，请保留「谁：说了什么」的说话人区分（能看出昵称就写昵称）。";

export type AiTextResult = { ok: true; text: string } | { ok: false; error: string };

function isSiliconFlow(baseUrl: string): boolean {
  return /siliconflow\.(cn|com)/i.test(baseUrl);
}

async function fetchJsonWithTimeout(url: string, init: RequestInit): Promise<{ status: number; text: string }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { ...init, signal: ctrl.signal });
    return { status: res.status, text: await res.text() };
  } finally {
    clearTimeout(timer);
  }
}

/** 图片 OCR：依次尝试已启用通道，第一个返回非空文本的即采用 */
export async function imageToText(dataUrl: string): Promise<AiTextResult> {
  const { channels } = await resolveChannels();
  if (channels.length === 0) return { ok: false, error: "未配置模型通道，请老师到管理后台添加" };

  let lastErr = "";
  for (const ch of channels) {
    const body: Record<string, unknown> = {
      model: ch.model,
      messages: [
        { role: "system", content: OCR_SYSTEM },
        {
          role: "user",
          content: [
            { type: "text", text: OCR_PROMPT },
            { type: "image_url", image_url: { url: dataUrl } },
          ],
        },
      ],
      temperature: 0,
      max_tokens: 2500,
      ...(isSiliconFlow(ch.baseUrl) && /(^|\/)deepseek-ai\//i.test(ch.model)
        ? { enable_thinking: false }
        : {}),
    };
    try {
      const { status, text } = await fetchJsonWithTimeout(`${ch.baseUrl}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${ch.apiKey}` },
        body: JSON.stringify(body),
      });
      if (status >= 200 && status < 300) {
        let content = "";
        try {
          const json = JSON.parse(text) as {
            choices?: Array<{ message?: { content?: string | Array<{ text?: string }> } }>;
          };
          const raw = json.choices?.[0]?.message?.content;
          content =
            typeof raw === "string"
              ? raw
              : Array.isArray(raw)
                ? raw.map((p) => (typeof p?.text === "string" ? p.text : "")).join("")
                : "";
        } catch {
          lastErr = "模型返回格式异常";
          continue;
        }
        content = content.trim();
        if (content) return { ok: true, text: content };
        lastErr = "模型没有返回文字（图片可能过于模糊或为空）";
      } else {
        lastErr = `HTTP ${status}：${text.replace(/\s+/g, " ").slice(0, 140)}`;
      }
    } catch (e) {
      lastErr = e instanceof Error ? e.message : String(e);
    }
  }
  return { ok: false, error: `图片识别失败（${lastErr || "未知原因"}）` };
}

/** 音频转文字：只走硅基流动的 /audio/transcriptions（其他平台无此兼容接口） */
export async function transcribeAudio(
  buffer: Buffer,
  filename: string,
  mime: string
): Promise<AiTextResult> {
  const { channels } = await resolveChannels();
  const ch = channels.find((c) => isSiliconFlow(c.baseUrl));
  if (!ch) {
    return {
      ok: false,
      error: "语音转文字需要一条硅基流动通道（管理后台 → 模型配置 → 供应商选「硅基流动 SiliconFlow」）",
    };
  }

  const model = process.env.SILICONFLOW_ASR_MODEL || "FunAudioLLM/SenseVoiceSmall";
  const fd = new FormData();
  const bytes = new Uint8Array(buffer);
  fd.append("file", new Blob([bytes], { type: mime || "application/octet-stream" }), filename || "audio.mp3");
  fd.append("model", model);

  try {
    const { status, text } = await fetchJsonWithTimeout(`${ch.baseUrl}/audio/transcriptions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${ch.apiKey}` },
      body: fd,
    });
    if (status >= 200 && status < 300) {
      try {
        const json = JSON.parse(text) as { text?: string; result?: string };
        const out = (json.text ?? json.result ?? "").trim();
        if (!out) return { ok: false, error: "没有识别到语音内容（录音可能为静音或过短）" };
        return { ok: true, text: out };
      } catch {
        return { ok: false, error: "语音识别返回格式异常" };
      }
    }
    return {
      ok: false,
      error: `语音识别失败（HTTP ${status}：${text.replace(/\s+/g, " ").slice(0, 160)}）`,
    };
  } catch (e) {
    return { ok: false, error: `语音识别失败（${e instanceof Error ? e.message : String(e)}）` };
  }
}
