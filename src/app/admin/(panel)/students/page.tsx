"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { PageHeader } from "@/components/ui";

interface ClassRow {
  id: string;
  name: string;
  semester: string;
  createdAt: string;
  studentCount: number;
}

interface StudentRow {
  id: string;
  name: string;
  studentNo: string | null;
  classId: string | null;
  className: string | null;
  createdAt: string;
  unlockedCount: number;
}

const inputCls =
  "w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm text-neutral-900 outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-100";

export default function AdminStudentsPage() {
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // 班级表单
  const [clsName, setClsName] = useState("");
  const [clsSemester, setClsSemester] = useState("");
  const [clsMsg, setClsMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  // 学生表单
  const [singleName, setSingleName] = useState("");
  const [singleNo, setSingleNo] = useState("");
  const [batchText, setBatchText] = useState("");
  const [addClassId, setAddClassId] = useState("");
  const [stuMsg, setStuMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [adding, setAdding] = useState(false);

  // 名单筛选
  const [filterClass, setFilterClass] = useState<string>("all");
  const [keyword, setKeyword] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/admin/students");
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setError(json.error || "加载失败");
      } else {
        setClasses(json.data.classes);
        setStudents(json.data.students);
      }
    } catch {
      setError("网络错误，加载失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function createClass(e: React.FormEvent) {
    e.preventDefault();
    setClsMsg(null);
    if (!clsName.trim() || !clsSemester.trim()) {
      setClsMsg({ kind: "err", text: "请填写班级名称和学期" });
      return;
    }
    try {
      const res = await fetch("/api/admin/classes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: clsName.trim(), semester: clsSemester.trim() }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setClsMsg({ kind: "err", text: json.error || "创建失败" });
        return;
      }
      setClsName("");
      setClsMsg({ kind: "ok", text: "班级已创建" });
      await load();
    } catch {
      setClsMsg({ kind: "err", text: "网络错误，创建失败" });
    }
  }

  async function renameClass(c: ClassRow) {
    const name = window.prompt("修改班级名称：", c.name);
    if (name === null) return;
    if (!name.trim()) {
      setClsMsg({ kind: "err", text: "班级名称不能为空" });
      return;
    }
    const res = await fetch("/api/admin/classes", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: c.id, name: name.trim() }),
    });
    const json = await res.json();
    if (!res.ok || !json.ok) {
      setClsMsg({ kind: "err", text: json.error || "修改失败" });
      return;
    }
    setClsMsg({ kind: "ok", text: "班级已修改" });
    await load();
  }

  async function deleteClass(c: ClassRow) {
    if (
      !window.confirm(
        `确定删除班级「${c.name}」？该班 ${c.studentCount} 名学生会被改为「未分班」，学生账号与作业数据不受影响。`
      )
    ) {
      return;
    }
    const res = await fetch(`/api/admin/classes?id=${encodeURIComponent(c.id)}`, {
      method: "DELETE",
    });
    const json = await res.json();
    if (!res.ok || !json.ok) {
      setClsMsg({ kind: "err", text: json.error || "删除失败" });
      return;
    }
    setClsMsg({ kind: "ok", text: "班级已删除" });
    await load();
  }

  async function addStudents(payload: Record<string, unknown>, okLabel: string) {
    setStuMsg(null);
    setAdding(true);
    try {
      const res = await fetch("/api/admin/students", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, classId: addClassId || null }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setStuMsg({ kind: "err", text: json.error || "添加失败" });
        return false;
      }
      const d = json.data as { created: number; existed: number; invalid: string[] };
      const parts = [`${okLabel}：新增 ${d.created} 人，已存在 ${d.existed} 人`];
      if (d.invalid.length > 0) parts.push(`格式有误跳过：${d.invalid.join("；")}`);
      setStuMsg({ kind: d.invalid.length > 0 ? "err" : "ok", text: parts.join("。") });
      return true;
    } catch {
      setStuMsg({ kind: "err", text: "网络错误，添加失败" });
      return false;
    } finally {
      setAdding(false);
    }
  }

  async function addSingle(e: React.FormEvent) {
    e.preventDefault();
    if (!singleName.trim() || !singleNo.trim()) {
      setStuMsg({ kind: "err", text: "请填写姓名和学号" });
      return;
    }
    const ok = await addStudents(
      { name: singleName.trim(), studentNo: singleNo.trim() },
      "单个添加"
    );
    if (ok) {
      setSingleName("");
      setSingleNo("");
      await load();
    }
  }

  async function addBatch(e: React.FormEvent) {
    e.preventDefault();
    if (!batchText.trim()) {
      setStuMsg({ kind: "err", text: "请粘贴名单（每行：姓名 学号）" });
      return;
    }
    const ok = await addStudents({ text: batchText }, "批量添加");
    if (ok) {
      setBatchText("");
      await load();
    }
  }

  async function changeStudentClass(s: StudentRow, classId: string) {
    setStuMsg(null);
    const res = await fetch("/api/admin/students", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: s.id, classId: classId || null }),
    });
    const json = await res.json();
    if (!res.ok || !json.ok) {
      setStuMsg({ kind: "err", text: json.error || "调整班级失败" });
      return;
    }
    await load();
  }

  const filtered = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    return students.filter((s) => {
      if (filterClass === "none" && s.classId) return false;
      if (filterClass !== "all" && filterClass !== "none" && s.classId !== filterClass) {
        return false;
      }
      if (!kw) return true;
      return (
        s.name.toLowerCase().includes(kw) ||
        (s.studentNo || "").toLowerCase().includes(kw)
      );
    });
  }, [students, filterClass, keyword]);

  return (
    <div className="px-4 py-6 sm:px-8 sm:py-10">
      <div className="mx-auto max-w-5xl space-y-8">
        <PageHeader
          title="班级与学生"
          subtitle="维护班级与学生名单。学生用「姓名 + 学号」自行登录；在这里预先导入的学生，开学时直接登录即可。"
        />

        {error ? (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        ) : null}

        {/* 班级管理 */}
        <section className="rounded-xl border border-neutral-200 bg-white p-5">
          <div className="text-sm font-medium text-neutral-800">班级</div>
          <form onSubmit={createClass} className="mt-3 flex flex-wrap items-end gap-2">
            <div className="min-w-[180px] flex-1">
              <label className="mb-1 block text-xs text-neutral-600" htmlFor="cls-name">
                班级名称
              </label>
              <input
                id="cls-name"
                value={clsName}
                onChange={(e) => setClsName(e.target.value)}
                placeholder="如：2025级体教1班"
                className={inputCls}
              />
            </div>
            <div className="min-w-[160px] flex-1">
              <label className="mb-1 block text-xs text-neutral-600" htmlFor="cls-sem">
                学期
              </label>
              <input
                id="cls-sem"
                value={clsSemester}
                onChange={(e) => setClsSemester(e.target.value)}
                placeholder="如：2026-2027-1"
                className={inputCls}
              />
            </div>
            <button
              type="submit"
              className="rounded-lg bg-violet-600 px-4 py-2 text-sm font-medium text-white hover:bg-violet-700"
            >
              新建班级
            </button>
          </form>
          {clsMsg ? (
            <div
              className={`mt-3 rounded-lg px-3 py-2 text-xs ${
                clsMsg.kind === "ok"
                  ? "border border-emerald-200 bg-emerald-50 text-emerald-800"
                  : "border border-red-200 bg-red-50 text-red-700"
              }`}
            >
              {clsMsg.text}
            </div>
          ) : null}

          <div className="mt-4 space-y-2">
            {classes.length === 0 ? (
              <div className="text-xs text-neutral-500">还没有班级，可在上方新建。</div>
            ) : (
              classes.map((c) => (
                <div
                  key={c.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-neutral-200 px-3 py-2"
                >
                  <div className="text-sm text-neutral-800">
                    {c.name}
                    <span className="ml-2 text-xs text-neutral-500">
                      {c.semester} · {c.studentCount} 人
                    </span>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => renameClass(c)}
                      className="rounded-lg border border-neutral-300 px-2.5 py-1 text-xs text-neutral-700 hover:bg-neutral-50"
                    >
                      重命名
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteClass(c)}
                      className="rounded-lg border border-red-200 px-2.5 py-1 text-xs text-red-700 hover:bg-red-50"
                    >
                      删除
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        {/* 添加学生 */}
        <section className="rounded-xl border border-neutral-200 bg-white p-5">
          <div className="text-sm font-medium text-neutral-800">添加学生</div>
          <div className="mt-3">
            <label className="mb-1 block text-xs text-neutral-600" htmlFor="add-class">
              新添加的学生归入班级（可选）
            </label>
            <select
              id="add-class"
              value={addClassId}
              onChange={(e) => setAddClassId(e.target.value)}
              className={`${inputCls} max-w-xs`}
            >
              <option value="">暂不分班</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}（{c.semester}）
                </option>
              ))}
            </select>
          </div>

          <form onSubmit={addSingle} className="mt-4 flex flex-wrap items-end gap-2">
            <div className="min-w-[140px] flex-1">
              <label className="mb-1 block text-xs text-neutral-600" htmlFor="stu-name">
                单个：姓名
              </label>
              <input
                id="stu-name"
                value={singleName}
                onChange={(e) => setSingleName(e.target.value)}
                className={inputCls}
              />
            </div>
            <div className="min-w-[140px] flex-1">
              <label className="mb-1 block text-xs text-neutral-600" htmlFor="stu-no">
                学号（2-32 位字母/数字）
              </label>
              <input
                id="stu-no"
                value={singleNo}
                onChange={(e) => setSingleNo(e.target.value)}
                className={inputCls}
              />
            </div>
            <button
              type="submit"
              disabled={adding}
              className="rounded-lg border border-neutral-300 px-4 py-2 text-sm text-neutral-700 hover:bg-neutral-50 disabled:opacity-60"
            >
              添加单个
            </button>
          </form>

          <form onSubmit={addBatch} className="mt-4">
            <label className="mb-1 block text-xs text-neutral-600" htmlFor="stu-batch">
              批量：每行「姓名 学号」（空格或逗号分隔，可整列从 Excel 粘贴）
            </label>
            <textarea
              id="stu-batch"
              rows={4}
              value={batchText}
              onChange={(e) => setBatchText(e.target.value)}
              placeholder={"张三 2025001\n李四 2025002"}
              className={`${inputCls} font-mono`}
            />
            <button
              type="submit"
              disabled={adding}
              className="mt-2 rounded-lg bg-violet-600 px-4 py-2 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-60"
            >
              批量添加
            </button>
          </form>

          {stuMsg ? (
            <div
              className={`mt-3 rounded-lg px-3 py-2 text-xs ${
                stuMsg.kind === "ok"
                  ? "border border-emerald-200 bg-emerald-50 text-emerald-800"
                  : "border border-red-200 bg-red-50 text-red-700"
              }`}
            >
              {stuMsg.text}
            </div>
          ) : null}
        </section>

        {/* 学生名单 */}
        <section className="rounded-xl border border-neutral-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-sm font-medium text-neutral-800">
              学生名单（{filtered.length} / {students.length}）
            </div>
            <div className="flex flex-wrap gap-2">
              <select
                value={filterClass}
                onChange={(e) => setFilterClass(e.target.value)}
                className="rounded-lg border border-neutral-300 px-2 py-1.5 text-xs text-neutral-700"
                aria-label="按班级筛选"
              >
                <option value="all">全部班级</option>
                <option value="none">未分班</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <input
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="搜索姓名或学号"
                className="rounded-lg border border-neutral-300 px-2 py-1.5 text-xs text-neutral-700"
              />
            </div>
          </div>

          {loading ? (
            <div className="mt-4 text-sm text-neutral-500">加载中…</div>
          ) : filtered.length === 0 ? (
            <div className="mt-4 text-sm text-neutral-500">没有符合条件的学生。</div>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead>
                  <tr className="border-b border-neutral-200 text-xs text-neutral-500">
                    <th className="py-2 pr-3 font-medium">姓名</th>
                    <th className="py-2 pr-3 font-medium">学号</th>
                    <th className="py-2 pr-3 font-medium">班级</th>
                    <th className="py-2 pr-3 font-medium">已解锁节点</th>
                    <th className="py-2 font-medium">注册时间</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((s) => (
                    <tr key={s.id} className="border-b border-neutral-100">
                      <td className="py-2 pr-3 text-neutral-800">{s.name}</td>
                      <td className="py-2 pr-3 font-mono text-xs text-neutral-700">
                        {s.studentNo || "—"}
                      </td>
                      <td className="py-2 pr-3">
                        <select
                          value={s.classId || ""}
                          onChange={(e) => changeStudentClass(s, e.target.value)}
                          className="rounded-lg border border-neutral-300 px-2 py-1 text-xs text-neutral-700"
                          aria-label={`调整 ${s.name} 的班级`}
                        >
                          <option value="">未分班</option>
                          {classes.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2 pr-3 text-xs text-neutral-700">
                        {s.unlockedCount} / 5
                      </td>
                      <td className="py-2 text-xs text-neutral-500">
                        {s.createdAt ? new Date(s.createdAt).toLocaleDateString("zh-CN") : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
