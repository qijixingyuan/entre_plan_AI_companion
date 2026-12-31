import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { denyUnlessAdmin } from "@/lib/auth";
import { findOrCreateUserByStudentNo } from "@/lib/session";

export const dynamic = "force-dynamic";

const STUDENT_NO_RE = /^[A-Za-z0-9_-]{2,32}$/;

function bad(msg: string, status = 400) {
  return NextResponse.json({ ok: false, error: msg }, { status });
}

/** GET /api/admin/students —— 班级列表 + 学生名单（含已解锁节点数） */
export async function GET() {
  const deny = await denyUnlessAdmin();
  if (deny) return deny;

  const classes = await db.select().from(schema.classes);
  const users = await db
    .select()
    .from(schema.users)
    .where(eq(schema.users.role, "student"));

  // 统计每个学生已解锁的承重节点数（doc_id = doc-u-<userId>）
  const docs = await db
    .select({ id: schema.bpDocuments.id, userId: schema.bpDocuments.userId })
    .from(schema.bpDocuments);
  const decisions = await db
    .select({
      docId: schema.loadBearingDecisions.docId,
      node: schema.loadBearingDecisions.node,
    })
    .from(schema.loadBearingDecisions);
  const countByDoc = new Map<string, number>();
  for (const d of decisions) countByDoc.set(d.docId, (countByDoc.get(d.docId) ?? 0) + 1);
  const docByUser = new Map(docs.map((d) => [d.userId, d.id]));

  const classById = new Map(classes.map((c) => [c.id, c.name]));
  const classCount = new Map<string, number>();
  for (const u of users) {
    if (u.classId) classCount.set(u.classId, (classCount.get(u.classId) ?? 0) + 1);
  }

  const students = users
    .map((u) => ({
      id: u.id,
      name: u.name,
      studentNo: u.studentNo,
      classId: u.classId,
      className: u.classId ? classById.get(u.classId) ?? "（班级已删除）" : null,
      createdAt: u.createdAt,
      unlockedCount: countByDoc.get(docByUser.get(u.id) ?? "") ?? 0,
    }))
    .sort((a, b) => (a.studentNo || "").localeCompare(b.studentNo || ""));

  return NextResponse.json({
    ok: true,
    data: {
      classes: classes
        .map((c) => ({
          id: c.id,
          name: c.name,
          semester: c.semester,
          createdAt: c.createdAt,
          studentCount: classCount.get(c.id) ?? 0,
        }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      students,
    },
  });
}

/**
 * POST /api/admin/students —— 添加学生
 *  - 单个：{ name, studentNo, classId? }
 *  - 批量：{ text: "姓名,学号\n姓名,学号", classId? }（逗号/制表符/空格分隔）
 */
export async function POST(req: NextRequest) {
  const deny = await denyUnlessAdmin();
  if (deny) return deny;

  let body: { name?: string; studentNo?: string; text?: string; classId?: string | null };
  try {
    body = await req.json();
  } catch {
    return bad("请求格式错误");
  }

  const classId = body.classId || null;
  if (classId) {
    const cls = await db
      .select({ id: schema.classes.id })
      .from(schema.classes)
      .where(eq(schema.classes.id, classId))
      .limit(1);
    if (!cls[0]) return bad("所选班级不存在");
  }

  const entries: { name: string; studentNo: string }[] = [];
  if (body.text && body.text.trim()) {
    const lines = body.text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    for (const line of lines) {
      const parts = line.split(/[,，\t]+|\s{2,}|\s+/).map((s) => s.trim()).filter(Boolean);
      if (parts.length < 2) continue;
      entries.push({ name: parts[0], studentNo: parts[1] });
    }
  } else {
    entries.push({ name: (body.name || "").trim(), studentNo: (body.studentNo || "").trim() });
  }

  if (entries.length === 0) return bad("没有可添加的学生（批量格式：每行「姓名 学号」）");

  const invalid: string[] = [];
  const valid = entries.filter((e) => {
    if (!e.name || !STUDENT_NO_RE.test(e.studentNo)) {
      invalid.push(`${e.name || "（无姓名）"} ${e.studentNo}`);
      return false;
    }
    return true;
  });

  let created = 0;
  for (const e of valid) {
    const existed = await db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(eq(schema.users.studentNo, e.studentNo))
      .limit(1);
    const user = await findOrCreateUserByStudentNo(e.name, e.studentNo);
    if (!existed[0]) created += 1;
    if (classId) {
      await db
        .update(schema.users)
        .set({ classId })
        .where(eq(schema.users.id, user.id));
    }
  }

  return NextResponse.json({
    ok: true,
    data: {
      created,
      existed: valid.length - created,
      invalid,
    },
  });
}

/** PATCH /api/admin/students —— 调整学生班级 { userId, classId: string | null } */
export async function PATCH(req: NextRequest) {
  const deny = await denyUnlessAdmin();
  if (deny) return deny;

  let body: { userId?: string; classId?: string | null };
  try {
    body = await req.json();
  } catch {
    return bad("请求格式错误");
  }
  if (!body.userId) return bad("缺少学生 ID");
  const classId = body.classId || null;
  if (classId) {
    const cls = await db
      .select({ id: schema.classes.id })
      .from(schema.classes)
      .where(eq(schema.classes.id, classId))
      .limit(1);
    if (!cls[0]) return bad("所选班级不存在");
  }
  const user = await db
    .select({ id: schema.users.id, role: schema.users.role })
    .from(schema.users)
    .where(eq(schema.users.id, body.userId))
    .limit(1);
  if (!user[0] || user[0].role !== "student") return bad("学生不存在", 404);

  await db
    .update(schema.users)
    .set({ classId })
    .where(eq(schema.users.id, body.userId));
  return NextResponse.json({ ok: true });
}
