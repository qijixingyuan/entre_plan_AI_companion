import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { denyUnlessAdmin } from "@/lib/auth";
import { decryptSecret, normalizeBaseUrl, testChannel } from "@/lib/model-config";

export const dynamic = "force-dynamic";

/**
 * POST /api/admin/channels/test —— 测试一条通道是否可用
 * 两种用法：
 *  - { id }：测已保存的通道（服务端解密密钥，前端拿不到明文）
 *  - { baseUrl, apiKey, model }：保存前先测（apiKey 由前端临时提交，不落库）
 */
export async function POST(req: NextRequest) {
  const deny = await denyUnlessAdmin();
  if (deny) return deny;

  let body: { id?: string; baseUrl?: string; apiKey?: string; model?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "请求格式错误" }, { status: 400 });
  }

  let baseUrl = normalizeBaseUrl(body.baseUrl || "");
  let apiKey = (body.apiKey || "").trim();
  let model = (body.model || "").trim();

  if (body.id) {
    const rows = await db
      .select()
      .from(schema.modelChannels)
      .where(eq(schema.modelChannels.id, body.id))
      .limit(1);
    if (!rows[0]) {
      return NextResponse.json({ ok: false, error: "通道不存在" }, { status: 404 });
    }
    if (!apiKey) apiKey = decryptSecret(rows[0].apiKeyEnc);
    if (!baseUrl) baseUrl = rows[0].baseUrl;
    if (!model) model = rows[0].model;
  }

  if (!baseUrl || !apiKey || !model) {
    return NextResponse.json(
      { ok: false, error: "缺少地址、API Key 或模型名称" },
      { status: 400 }
    );
  }

  const result = await testChannel({ baseUrl, apiKey, model });
  return NextResponse.json({
    ok: true,
    data: { reachable: result.ok, detail: result.detail, kind: result.kind ?? null },
  });
}
