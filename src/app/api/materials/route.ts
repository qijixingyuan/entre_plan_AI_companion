import { NextRequest, NextResponse } from "next/server";
import { getSessionUserId } from "@/lib/session";
import {
  listMaterials,
  createMaterial,
  extractFromUpload,
  MAX_FILE_BYTES,
  MAX_AUDIO_BYTES,
} from "@/lib/materials";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function bad(msg: string, status = 400) {
  return NextResponse.json({ ok: false, error: msg }, { status });
}

/** GET /api/materials — 我的素材列表（不含全文，只给预览） */
export async function GET() {
  const userId = await getSessionUserId();
  if (!userId) return bad("未登录或会话已过期，请重新登录", 401);
  const materials = await listMaterials(userId);
  return NextResponse.json({ ok: true, data: { materials } });
}

/**
 * POST /api/materials — 新增素材
 *  - JSON：{ title?, content } —— 粘贴的文本（微信聊天记录/笔记复制）
 *  - multipart：file=<文件>（txt/md/docx/pdf/图片/音频）—— 解析成文字后入库
 */
export async function POST(req: NextRequest) {
  const userId = await getSessionUserId();
  if (!userId) return bad("未登录或会话已过期，请重新登录", 401);

  const ct = (req.headers.get("content-type") || "").toLowerCase();

  if (ct.includes("multipart/form-data")) {
    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      return bad("上传内容格式错误");
    }
    const file = form.get("file");
    if (!(file instanceof File)) return bad("没有收到文件");
    if (file.size > Math.max(MAX_FILE_BYTES, MAX_AUDIO_BYTES)) {
      return bad("文件太大（上限 15MB，音频 20MB）");
    }
    const buffer = Buffer.from(await file.arrayBuffer());
    const extracted = await extractFromUpload(buffer, file.name || "", file.type || "");
    if (!extracted.ok) return bad(extracted.error);

    const title = String(form.get("title") || "").trim() || extracted.value.title;
    const saved = await createMaterial({
      userId,
      title,
      content: extracted.value.content,
      sourceType: extracted.value.sourceType,
      sourceMeta: extracted.value.sourceMeta,
    });
    if (!saved.ok) return bad(saved.error);
    return NextResponse.json({
      ok: true,
      data: {
        id: saved.material.id,
        title: saved.material.title,
        charCount: saved.material.charCount,
        sourceType: saved.material.sourceType,
      },
    });
  }

  let body: { title?: string; content?: string };
  try {
    body = await req.json();
  } catch {
    return bad("请求格式错误");
  }
  if (typeof body.content !== "string" || !body.content.trim()) return bad("请先粘贴或输入素材内容");

  const saved = await createMaterial({
    userId,
    title: body.title,
    content: body.content,
    sourceType: "paste",
  });
  if (!saved.ok) return bad(saved.error);
  return NextResponse.json({
    ok: true,
    data: {
      id: saved.material.id,
      title: saved.material.title,
      charCount: saved.material.charCount,
      sourceType: saved.material.sourceType,
    },
  });
}
