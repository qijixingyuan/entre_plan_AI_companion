# bp-harness 项目开发指南

> 每次改动代码/数据/配置前先读本文件。改完如有新的坑或新立的规矩，回写进这里。

---

## 一、项目定位

高职《大学生创业计划书》课程的 AI 协作实训系统。
**核心教学主张**：AI 不给答案，它派你去取证；你拿回真实信息，它才放行。
**要解决的真问题**：学生把任务直接扔给免费 AI，拿到通顺但空洞的稿子，什么也没学到。

---

## 二、内容背景（硬性约定）

**所有演示数据、AI 引导文案、事件库，一律以「长沙市体育新城」为背景。**

- 地域：长沙市雨花区体育新城（体育产业聚集区）
- 学校背景：湖南体育职业学院，高职体育类学生
- 业态：青少年体育培训 / 场馆时段运营 / 赛事与团建承接
- 典型场景：中考体育培训、球馆非黄金时段、教练挖角、业主群口碑、体态矫正

**禁止**拿跨境电商、SaaS、互联网平台这类学生接触不到的东西打比方。
事件库 20 条已按此重写，播种脚本 `scripts/seed-events-changsha.mjs`。

---

## 三、架构：数据必须流动

v1 的病根是：`decisions` 表写进去后，`chat` / `sim` / `bp` 三个模块没人读它，各页面各查各的，于是整站看起来像一堆演示数据。

**规矩：任何新页面、新接口，读学生状态一律走 `src/lib/context.ts` 的 `loadContext()`，不许自己裸查单个表。**

承重节点（5 个）是全系统的枢轴，三个用处缺一不可：

| 用处 | 机制 |
|---|---|
| 对 AI 是约束 | 进 system prompt，AI 不得改写学生的承诺 |
| 对跑机是标靶 | 受冲击的是学生自己的承诺，不是预设假数据 |
| 对 BP 是骨架 | 汇总时正文全部来自节点承诺 + 取证原文 |

---

## 四、AI 人设（不得退化）

AI 学伴的三条铁律，改 prompt 时不得丢失：

1. **承认知识边界**——它不掌握学生项目本地的真实市场情况，一律不许编造。
2. **只给方法论与取证路线**——任务必须具体到能当天执行（去哪、找几个人、问哪几句）。
3. **证据成立才放行**——不因为聊得久就放行；证据不足直接打回并派更具体的任务。

**输出协议**：回复首行必须是 `[[TYPE=xxx|VERDICT=xxx|UNLOCK=xxx|COMMIT=xxx]]`，由 `parseAITag()` 解析（在 `src/lib/ai.ts`）。改动协议必须同步改解析函数，否则放行逻辑会静默失效。

**BP 汇总的 AI 调用（投资人视角）另有铁律**：只能使用素材里给出的事实，禁止新增任何数字、人名、机构名、市场数据。这是让教师能逐句回溯的前提。

---

## 五、技术红线

| 项 | 规定 |
|---|---|
| Node 版本 | 服务器必须 `export PATH=/www/server/nodejs/v20.18.0/bin:$PATH`，否则 better-sqlite3 报 MODULE_VERSION 不匹配 |
| better-sqlite3 | 必须 `npm install better-sqlite3@12 --build-from-source`（服务器 glibc 2.32 < 需求 2.33） |
| 端口 | 3005（3000–3004 已被 luoyu/tizhi/zhijiao 占用） |
| 内存 | 构建时 `NODE_OPTIONS=--max-old-space-size=768`（2C2G 机器） |
| **本地禁止构建** | 本机 `npm run build` 必被 WorkBuddy 安全删除钩子拦截（EPERM `.next/trace`）。**构建只在服务器做**，本机只做源码编辑 + `npx tsc --noEmit` |
| **上传排除 data** | 打包必须 `--exclude=./data`，否则本机 db 会覆盖线上数据 |
| **SQLite 建表默认值** | `DEFAULT (datetime('now'))` **SQLite 不允许**（非常量默认值），会报 `default value of column [x] is not constant`。建表只写 `created_at TEXT NOT NULL`，由 Drizzle `$defaultFn` 在应用层填值 |
| 清缓存 | 构建前 `rm -rf .next`（钩子会拦 Next.js 自己清理） |
| API key | 只在服务端 `.env.local`，绝不进前端；全班同时上课会 429 |
| **ESLint 会拦构建** | `next build` 跑 ESLint，`no-explicit-any` / `no-unused-vars` 都是 **Error 级**，会直接 `BUILD_EXIT=1`。改完先 `npx tsc --noEmit` + `npx next lint --file <路径>` |

### 更新代码的完整流程

```bash
# 1. 本机改代码 + 类型检查
cd "C:/Users/qixuan/WorkBuddy/职业规划/bp-harness"
npx tsc --noEmit -p tsconfig.json

# 2. 打包（必须排除 data）
tar czf /tmp/bp-harness.tar.gz --exclude=node_modules --exclude=.next \
  --exclude=.git --exclude=./data .
scp /tmp/bp-harness.tar.gz luoyu:/tmp/

# 3. 服务器：先备份 db，再解包构建
ssh luoyu 'cd /www/wwwroot/bp-harness && cp data/harness.db data/harness.db.bak.$(date +%m%d%H%M)'
ssh luoyu 'export PATH=/www/server/nodejs/v20.18.0/bin:$PATH; cd /www/wwwroot/bp-harness
  tar xzf /tmp/bp-harness.tar.gz
  rm -rf .next && NODE_OPTIONS=--max-old-space-size=768 npx next build
  pm2 restart bp-harness'
```

---

## 六、提示词生成、交互存档（可迁移提示词 + 交互文档）

学生完成与 AI 学伴的交互后，可以「存为新版本」，得到两份可交付物：

| 产物 | 去向 | 性质 |
|---|---|---|
| **可迁移提示词** | 复制到豆包 / DeepSeek / ChatGPT，从零生成一份完整 BP | 自包含，脱离本系统也能用 |
| **交互全过程文档** | 学生自查、教师复核、口试底稿 | 逐轮留痕，含 AI 判定与学生评分 |

### 铁律

1. **纯模板组装，不调用 LLM。** `src/lib/archive-compose.ts` 里没有一次模型调用。
   产物每个字都来自数据库原始记录，教师可逐句回溯，AI 不改写、不新增事实。
2. **提示词必须自包含。** 角色设定、三条硬约束、素材区、章节结构、写作要求全部写全——
   接收方不需要知道 BP Harness 是什么。
3. **未走通的节点如实留空。** 提示词里写「该项未走通，尚未完成验证，不要编造」，
   不替学生填一个听起来合理的话。实测外部模型确实照做了。
4. **版本只追加，绝不覆盖。** `chat_archives` 表有 `UNIQUE(user_id, doc_id, version)`，
   每次存档 `version = max(version) + 1`。存档是快照，之后的对话不影响已存版本。

### 相关文件

| 文件 | 作用 |
|---|---|
| `src/lib/archive-compose.ts` | 两个组装器 + 快照指标 |
| `src/app/api/archives/route.ts` | GET 列表 / POST 生成新版本 |
| `src/app/api/archives/[id]/route.ts` | 单个存档详情 |
| `src/app/api/archives/[id]/download/route.ts` | 下载（`?kind=prompt\|transcript\|both`） |
| `src/app/api/teacher/archives/route.ts` | 教师端全体存档总览（按 userId 分组） |
| `src/app/api/teacher/archives/[id]/` | 教师端查看 + 下载（**不受 userId 限制**） |
| `src/app/student/archives/page.tsx` | 学生端存档页 |
| `src/app/teacher/archives/page.tsx` | 教师端存档总览 |

**下载文件名**用 RFC 5987 编码（`filename*=UTF-8''...`）+ ASCII 兜底名，
否则中文文件名在部分浏览器会乱码。

**验证脚本**：`scripts/test-prompt-portability.mjs`（用另一个模型跑提示词，验证可迁移性）、
`scripts/list-models.mjs`（查当前百炼端点可用模型，184 个）。

---

## 七、数据与演示

- 数据库：`/www/wwwroot/bp-harness/data/harness.db`（SQLite）
- **清空一切演示数据**：教师端 `/teacher/dashboard` 右上角「↺ 重置学生数据」
- 重置会保留用户/班级/券种/事件库，重建 4 个待决策回合（按 天气→政策→市场→经营 铺开），
  **并清空提示词与交互存档**（否则教师端会残留上一轮的旧档）
- 事件库重播种：`node scripts/seed-events-changsha.mjs`

---

## 八、协作规矩（用户要求）

1. **禁止蒙头干**——涉及多个设计决策点时，先列清单问清楚再动手。
2. **不擅自改内容架构**——表格列结构、字段定义、版式模板要改先提建议。
3. **基于材料生成的文档必须有具名内容**——不能只产骨架和占位框。
4. **技术/方法必须明示**——换成另一种方案前必须先确认。
5. **操作指导要精确到软件+按钮+路径+填什么值**。

---

## 九、当前未完成（按优先级）

1. ~~学号登录鉴权 + 教师端口令鉴权 + 三端分离~~ ✅（学生 2026-11-02；教师 2026-12-31，见第十三章；管理后台同日改免登直达）。剩余：教师端「抽样覆核 / 量规录入」接线（P0-2）。
2. ~~每日自动备份 crontab~~ ✅ 已完成（2026-11-02，`scripts/backup-db.sh`，crontab `17 3 * * *`）
3. ~~API 限流应对~~ ✅ 已完成（2026-11-02，指数退避重试 + 多 key 轮换）
   ⚠️ 备用密钥仍需用户提供：设环境变量 `DASHSCOPE_API_KEY_BACKUP`（逗号分隔多把）
4. 域名 + HTTPS 后收敛安全组

---

## 十、相关文档

| 文档 | 内容 |
|---|---|
| `使用手册_v2_20261030.md` | 当前版本使用手册（v1 保留不覆盖） |
| `部署记录_阿里云_20261030.md` | 部署步骤、实测、踩坑清单 |
| `TODO-BP-Skill设计.md` | BP Skill 评分模块设计（暂缓） |
| `事件库v1_湖南情境_20条_20261027.md` | 旧事件库（已被长沙版取代，留档） |
| `数据库表结构_v1_20261027.md` | 19 张表结构（现为 20 张） |

---

## 十、配色铁律（2026-10-31 用户立，不可违背）

> 用户原话："为什么深色的底你还给我用黑色的字？这个要写入 WorkBuddy 和项目的记忆中"

### 规则

1. **深色底必须配浅色字。** 深色底 = `bg-*-600/700/800/900/950`、`bg-black`、深色渐变、深色表头。
   对应文字只能是 `text-white` 或 `text-*-100/200/300/50`。浅色底才用 `text-*-700/800/900`。
2. **同一元素上必须成对指定**——`bg-blue-600` 同时写 `text-white`，不能靠继承。
3. **嵌套元素会夺走字色。** 父元素写了 `text-white`，但内层 `<div className="text-neutral-800">` 会直接覆盖它，
   变成「蓝底深灰字」。**修法：内层不要硬编码颜色，按 role 条件给色。**
4. **对比度底线**：正文 ≥ 4.5:1，次要信息/大字 ≥ 3:1。低于 3:1 一律算缺陷。
5. **交付前必须跑自动检查**，不能靠肉眼：
   ```bash
   node scripts/check-contrast.mjs                          # 线上全页面
   node scripts/check-contrast.mjs file:///C:/path/x.html   # 本地 HTML
   ```
   脚本原理：Playwright 遍历 DOM → canvas 把任意 CSS 颜色（oklch/rgb）统一转 RGB →
   沿祖先链合成实际底色 → 算 WCAG 对比度 → 报出低于阈值的元素。
   ⚠️ **不要用正则只匹配 `rgb()`**——Tailwind 4 输出 `oklch()`，会漏判深色底。
6. **验收要放大看**：缩略图看不清字色问题，截图后裁切放大到 1.9× 再看。

### 本项目已修的历史问题

| 位置 | 症状 | 根因 | 修法 |
|---|---|---|---|
| `src/app/student/chat/page.tsx` | 学生消息气泡蓝底深灰字，几乎看不清（9 处） | 气泡容器 `bg-blue-600 text-white`，但内层消息正文硬编码 `text-neutral-800`，把白字覆盖成深灰 | 内层改为按 role 条件给色：`m.role === "user" ? "text-white" : "text-neutral-800"` |
| `docs/使用手册_v3.docx`（中间产物） | 表头白底白字，文字直接消失 | `thead` 的 `background: #0f2f5f` 在 DOCX 转换链路上底纹丢失，只剩 `color:#fff` | **该 DOCX 非交付物，勿再分发**；PDF 走 Chrome 打印无此问题 |

### 深底容器清单（改这些地方时必须同时确认字色）

- `src/app/student/home/page.tsx` — 欢迎区渐变 `from-blue-600 to-indigo-700 text-white`
- `src/app/student/chat/page.tsx` — 学生气泡 `bg-blue-600 text-white`
- `src/app/teacher/dashboard/page.tsx` — 教学建议三张卡片（蓝/琥珀/绿底）
- `scripts/manual-to-html.mjs` — 封面 `.cover` 深蓝渐变 + `thead` 表头 `#0f2f5f` 配 `#fff`

---

## 十一、方法论铁律（2026-10-31 用户当面质疑后立，不可违背）

> 用户原话："创业的这个逻辑，我觉得还是要再整理一下……因为我担心你现在的回复都是临时现编的"
> 起因：我上一轮推荐「BMC / 精益画布」时**没给出任何出处**，纯凭训练数据印象。

### 规则

1. **任何方法论建议必须先检索、给出原始出处，再推荐。**
   禁止「我记得业内一般用 X」这种说法。要么给出处（书名/文号/网址/论文卷期），
   要么明说「这一条我没有把握，请老师核实」。
2. **判据入库必须带出处。** 往 `src/lib/methodology/` 或 AI prompt 里加任何一条
   「合格/不合格标准」，必须同时写清它来自哪份文件、哪条规则。**无出处的不写。**
3. **争议要如实交代，不得只讲好话。** 例如：BMC/VPC 流行度远高于其被独立验证的教学效果；
   创业教育整体缺严格对照研究（Fayolle、Nabi 等）。这些必须写进文档，不能藏。
4. **框架不能只讲优点，必须讲它的已知弱点**——因为教学上要用它的弱点来设计闸门。
   例：BMC 无竞争格 → 所以必须有 moat 节点；BMC 易「填完拍照不再打开」→ 所以必须有跑机与存档。

### 已核查的方法论来源（详见 `创业方法论信息源清单_20261031.md`）

| 层次 | 内容 |
|---|---|
| **中国法定母本** | 教高厅〔2012〕4 号《普通本科学校创业教育教学基本要求（试行）》+《"创业基础"教学大纲（试行）》。<br>⚠️ 该大纲**并未点名**画布/精益创业——「教育部规定要教 BMC」是误传，真实结构是「大纲定边界 + 教材与一流课给工具」两层 |
| **经典框架原始出处** | BMC = Osterwalder 2004 洛桑大学博士论文（导师 Pigneur）→ 2010 Wiley 书（470 位实践者共创，CC BY-SA）；VPC = 2014 Wiley；客户开发 = Blank 2005；精益创业 = Ries 2011（源于 IMVU 期间旁听 Blank）；精益画布 = Maurya《Running Lean》2010；效果推理 = Sarasvathy 2001 *AMR* 26(2):243–263；EntreComp = JRC 2016 EUR 27939（15 能力 × 8 级） |
| **制度化实践** | Lean LaunchPad（斯坦福 ENGR 245）连续 16 年，2026 春班 978 次客户访谈；NSF I-Corps 2011 起覆盖 100+ 校、3251 队、孵化 1400+ 公司，教学手册公开 |
| **官方验收器** | 国创赛 2025 **职教赛道**评审规则：教育 30 / 创新 30 / 团队 15 / **商业 15** / 社会价值 10；计划书正文 10 项；**盈亏平衡点是财务必查项** |

### 现状诊断（2026-10-31 代码核查）

| 项 | 现状 |
|---|---|
| 5 个承重节点 | **自创的**，全库 grep 画布/精益/价值主张/单位经济模型 → 零命中 |
| 节点放行判据 | **只有一句**「有具体的人、具体的数字、具体的来源，且逻辑自洽」（`src/lib/ai.ts`） |
| 可计算公式 | **一个都没有** → 跑机 4 个月的结果是种子脚本里写死的 hint，学生无法自己算 |

### 关键结论：5 节点不用推翻

与官方评审维度天然吻合，只需**补出处、补判据、补算式**，**不动 key 语义**（不破坏已有存档/跑机/BP 数据）：

| 现节点 | 官方评审维度对应 |
|---|---|
| customer 目标客户 | 商业维度②目标市场定位 + 产业认知 |
| value_prop 价值主张 | 创新维度；VPC 价值地图 |
| revenue 收入模式 | 商业维度③盈利潜力；财务分析章 |
| metric 关键指标 | Lean Startup 创新核算；经营绩效考察 |
| moat 竞争壁垒 | **BMC 缺失的竞争维度**（BMC 已知弱点，所以必须留 moat） |

### 缺的三样东西（下一步要做的）

1. **单位经济模型**（最致命）：客单价 × 频次 × 留存率 → 月收入 → 减变动成本 = 毛利 → 减固定成本 = 净利
   → 固定成本 ÷ 单客月毛利 = 盈亏平衡点。**有了它，跑机才能真结算**：
   第 1 月策略改获客成本，第 2 月天气改进课率，第 3 月政策改预收款能力，第 4 月挖角改交付能力——
   正好对应事件库的天气→政策→市场→经营四类（事件库是现成的，缺的是把学生假设接进算式）。
2. **证据判据**：每个节点要有「合格/不合格」对照 + 至少 3 条学生真会犯的反例。
   判据来源：VPC 客户档案（细分粒度/痛点可查/规模可估/付费意愿）+ 国创赛对目标市场定位的要求。
3. ~~**顺序纪律**~~ ✅ 已落地（2026-10-31，`checkSequenceGate`）。
   ⚠️ 其中「customer 须含 ≥3 条原话引用」的**数量硬闸门已于 2026-11-04 停用**，
   原因与替代方案见本章新增的「取证体验铁律」。

### 取证体验铁律（2026-11-04 用户反馈后立，不可违背）

> 用户原话："我觉得有时候这个反复问，问得有点太严格了，而且要求不清晰，学生很难知道你想要哪种结构性的内容。"

**实测依据（线上真实 7 轮对话，非推测）**：
- AI 连续 5 轮派出几乎逐字相同的任务（"找3个10-15岁孩子家长，每人问4句…"），
  学生照做 → 被打回 → 再照做 → 再被打回，形成死循环；
- 学生其实已经采访到真实家长（人数/年龄/报价/付费人/痛点/采访日期全有），
  AI 却只回"没有3处用「」包住的原话"，学生不知道该改成什么样；
- 硬闸门 `checkCustomerEvidenceGate` 只数引号不看来源 →
  **「网上抄 4 句带引号 → 放行」「真去采访写成总结 → 卡住」的松紧倒挂**，
  且它把历史所有轮次的引号拼起来数 → 学生分几轮凑够就能绕过。

**规则**：

1. **打回必须给填空模板，不能只说"不够"。**
   判据表每节点已加「取证清单」段（学生填空格式 + AI 验收标准），
   `loader.ts` 运行时注入 prompt，与教师端量规页**同源**——老师改判据表，学生端和 AI 一起变。
2. **任务不得重复。** `src/lib/task-fingerprint.ts` 把 AI 派的任务拆成
   人数/人群/地点/问题/交付物 五要素加权比对，相似度 ≥ `TASK_REPEAT_THRESHOLD`（0.68）
   即判定重复，带强制换任务指令重跑一次，**并要求 AI 在回复里向学生明说换了什么**。
   换任务四选一：换地点 / 换人群 / 换问法 / 换交付物。
3. **不再数引号。** 证据质量由 AI 依据判据表判断（含"本地一手才算数"）。
   `checkCustomerEvidenceGate` **函数保留未删**，教师改 `route.ts` 一处调用即可恢复硬闸门。

**验证方式**：`scripts/` 下没有专门脚本，用线上真实数据回放验证——
真重复轮相似度 71–77% 命中，换人群轮 22% 不误伤，AI 复读自己 100% 抓住。

### 依据可追溯铁律（2026-11-04 用户反馈后立，不可违背）

> 用户原话："还有这个依据，只有引用，没有原文。输入框也有点太小了。"

**规则**：

1. **依据必须带判据原文，只写出处 = 不合格。**
   依据行格式固定为三段：
   `【依据：<框架>·<节点>｜<出处>｜<判据原文>】`
   第三段必须**照抄判据表里那一条**的原文（判合格抄「合格判据」第 N 条，
   判不合格抄「不合格反例」第 N 条），去掉序号前缀、保留原文加粗星号。
   理由：出处只告诉学生"哪本书说的"，**原文才告诉学生"你拿哪句话判我"**。
   格式改动的 prompt 位置：`src/lib/ai.ts` SYSTEM_PROMPT「评价必须引用方法论母本」节。
   学生端渲染：`src/app/student/chat/page.tsx` 的 `EvidenceBasis` / `renderBold`
   ——依据行独立成浅蓝引用块，正文 `**xx**` 转真粗体（不转会出现字面星号）。
2. **输入框必须能写多行。** 学生要交的是"3 句原话 + 时间 + 地点 + 身份"，
   单行输入框会迫使学生写短写碎，直接降低取证质量。
   当前实现：`<textarea>` 初始 3 行（84px），随内容增高至 192px 上限后内部滚动；
   Enter 发送、Shift+Enter 换行（必须判 `isComposing` 否则中文输入法打字会误发）；
   发送后高度复位到下限。

**踩坑记录（勿重蹈）**：

- ⚠️ **textarea 的 `scrollHeight` 测不出内容真实高度。**
  `rows` 属性会让 `height:auto` 时的 `scrollHeight` 恒等于 rows 行高——
  实测输入 1 行和 2 行都返回 91px，导致自动增高完全失效。
  正确做法：**同宽隐藏镜像 div**（`visibility:hidden`，不能加 `h-0`——那会把测量高度钉死为 0）
  承载同样文本测高，**镜像宽度必须用 JS 从 textarea 实时同步**（宽度不同则换行点不同，高度会偏）。
- ⚠️ **prompt 与代码必须一致。** 本次修复时发现 `ai.ts` 仍写着"原话引用闸门…不足系统自动打回"，
  而该闸门已于 2026-11-04 停用——AI 于是自己去数引号，造成松紧倒挂。
  改任何闸门时，**必须同步检查 prompt 里对它的描述**。
- ⚠️ **本地 HTML 预览用 Tailwind CDN，断网时类名不生效**，
  会得到与线上相反的结论。验证必须用线上真实页面 + Playwright。

### 已落地骨架（2026-10-31，方案 A 第一版）

`src/lib/methodology/` 下已建三份带出处的母本资产（**框架选精益画布、BMC 留作保留设计**）：

| 文件 | 内容 |
|---|---|
| `README.md` | 框架选型（精益画布 primary / BMC reserved）、9 块↔5 节点映射、来源清单、已知弱点 |
| `判据表.md` | 5 节点「合格判据 / 不合格反例 / 出处」，每节点 3 条反例骨架 |
| `单位经济模型.md` | 盈亏平衡算式 + 长沙体育新城示例 + 4 回合冲击接入变量 |

⚠️ 本版为骨架：标注【待校准】处（取证原话阈值、壁垒举证标准、长沙示例具体数字）需教师/专家拍板后定；反例库待扩到每节点 ≥5 条。
尚未接进 AI 学伴守门人与教师端量规（接进时须同步更新系统架构两版文档第七章）。

### 专家包现状

- 专家市场搜「创业 / 商业计划书 / 商业模式 / 企业家」→ **0 命中**
- 本地已装 11 个专家包**无创业类**（教学设计 / 前端 / PPT / 小程序 / 科研导师 / 网络诊断等）
- `my-experts` 目录为空但可用，`expert-manager` 技能在环境里 → **可自建本地专家包**，
  产出固定在 `C:\Users\qixuan\.workbuddy\plugins\marketplaces\my-experts\plugins`（其他目录生成无法被检测到）

---

## 十二、架构文档维护铁律（2026-10-31 用户立）

### 文件

- **`系统架构.html`**（项目根目录）—— 本项目**唯一架构图谱**，单文件自包含，可直接浏览器打开 / 打印为 PDF。
- **`scripts/check-arch-html.mjs`** —— 架构图校验器：HTML DOM + SVG 专项 WCAG 对比度检测 + 自动出图。

### 规则（不可违背）

1. **任何代码改动，必须在同一次改动内同步更新 `系统架构.html` 对应章节**，并更新顶部「文档版本」日期。
2. **架构图里的所有数量与名称必须来自源码实扫**，禁止凭印象写：
   ```bash
   find src/app -name "page.tsx" | wc -l        # 页面数
   find src/app/api -name "route.ts" | wc -l    # API 路由数
   grep "sqliteTable(" src/db/schema.ts | wc -l # 数据表数
   ls src/lib/ && wc -l src/lib/*.ts            # 领域模块与行数
   ls scripts/                                  # 脚本数
   ```
3. **改完架构图必须跑校验**（配色铁律同样适用于架构图，不能靠肉眼）：
   ```bash
   node scripts/check-arch-html.mjs
   ```
   退出码非 0 = 存在对比度 < 3.0 的致命缺陷，必须修。
4. **SVG 里的文字用 `fill` 属性，底色由兄弟 `<rect>` 承载** —— 连线不要横穿卡片，
   跨层关联用**编号标记**（如 ①）而非长连线。
   ⚠️ 画圆形底色时用 `<rect rx>` 而不是 `<circle>`：对比度检测器按 rect 几何找底色。

### 改动类型 → 必须同步的位置

| 代码改动类型 | 架构文档必须同步的位置 |
|---|---|
| 新增 / 删除页面 | §1 图 L1 区 · §4 明细「L1 接入层」表 · 顶部 KPI |
| 新增 / 删除 API 路由 | §1 图 L2 区 · §4 明细「L2 应用层」表 · 顶部 KPI |
| 新增 / 删除数据表 | §1 图 L4 区 · §4 明细「L4 数据层」表 · 顶部 KPI |
| 新增 / 修改 src/lib 模块 | §1 图 L3 区 · §4 明细「L3 领域层」表 |
| 修改节点定义 / 评分权重 / 闸门阈值 | §3 承重节点表 · §5 评分与闸门 |
| 修改 AI 协议首行格式 | §2 数据流「协议字段」表（并同步 `parseAITag()`） |
| 修复痛点 / 新增断点 | §6 断点区（已修复的移出并注明批次） |
| 新增运维脚本 / 改部署流程 | §4 明细「L5 运维层」表 · §1 图 L5 区 |

### 已有断点（架构图 §6 已标注，修复后需移出）

P0-1 券无产出 / P0-2 教师端空壳 / P0-3 无鉴权 / P1-4 AI 无写BP闭环 / P1-5 口试表未接线 / P1-6 429+无备份。

### 教师版（2026-10-31 新增）

- **`系统架构_教师版.html`** —— 面向「懂课程、不懂代码」的同行老师，与开发者版**并存**。
  术语全部换成教学/教管语言（无 路由/API/GET-POST/表名/函数名），含师生双角色闭环 SVG 图、
  评分四维、五道闸门（标「已生效 / 待启用」）、过程数据说明、**未完成事项与风险（按能不能上课用排序）**。
- **双文档同步铁律**：任何教学功能改动，必须**同时**更新 `系统架构.html` 与 `系统架构_教师版.html` 的对应章节。
  教师版改动类型 → 同步位置：
  | 代码/教学改动 | 教师版同步位置 |
  |---|---|
  | 学生端学习路线/承重节点/跑机逻辑变 | 第二章 学生五站 + 第四章 闸门 |
  | 评分四维权重/闸门阈值变 | 第四章 评分表 + 闸门表 |
  | 新增/修复断点（P0/P1） | 第六章 风险排序 + 图底断点条 |
  | 教师端功能接通/仍空壳 | 第三章 教师工作台 + 第六章 |
  | 方法论母本接入 | 第七章 方法论缺口 |
- 教师版同样跑 `node scripts/check-arch-html.mjs "系统架构_教师版.html"` 校验配色（脚本已支持路径参数）。

---

## 十三、三端分离、口令鉴权与模型通道路由（2026-12-31 立，不可违背）

**起因**：模型密钥欠费（DashScope 返回 `Arrearage`）全班不可用，而 `ai.ts` 只读 `.env.local`，
换 key 必须登服务器改文件 + 重启；同时根布局只有一个侧边栏，学生能看到教师端全部入口，
`/teacher/*` 无鉴权，侧边栏硬编码「演示学生 student-demo」。

### 1. 三端分离（学生 / 教师 / 管理后台）

| 端 | 路径 | 布局文件 | 守卫 Cookie |
|---|---|---|---|
| 学生端 | `/student/*` | `src/app/student/layout.tsx` | `bp_session`（HMAC，学号） |
| 教师端 | `/teacher/*`（页面已移入 `teacher/(panel)/`） | `src/app/teacher/(panel)/layout.tsx` | `bp_teacher` |
| 管理后台 | `/admin/*`（`admin/(panel)/` + `/admin` 跳 `/admin/models`） | `src/app/admin/(panel)/layout.tsx` | **无（2026-12-31 起免登直达）** |
| 登录页 | `/login` · `/teacher/login` | 无侧边栏 | — |

- 根布局 `src/app/layout.tsx` **不再放侧边栏**，侧边栏抽成 `src/components/AppSidebar.tsx`（按端传链接与主色：学生蓝 / 教师绿 / 后台紫）。
- 学生侧边栏底部显示**真实登录学生**姓名 + 学号（由 `student/layout.tsx` 查库），**禁止再写死占位名**。
- `middleware.ts` 的 `matcher` 覆盖 `/student/:path*`、`/teacher/:path*`、`/admin/:path*`、`/api/:path*`；
  `/admin` 与 `/api/admin` **无条件放行**（免登直达，用户 2026-12-31 拍板「管理后台直接进」）；登录页放行名单（`publicPrefixes`）写在分域判断之前，必须包含 `/login`、`/teacher/login`、`/api/auth/`、`/api/teacher/login|logout`，否则会重定向死循环。
- middleware 只做 Cookie 存在性粗判（edge 无 node crypto）；**真正的签名校验**在教师端 layout（`hasRole("teacher")`）与各 API 路由（`denyUnlessTeacher()`）里。`/api/teacher/*` 全部已加守卫，新增教师 API **必须**加。管理端 API 不加守卫（免登）。
- 教师端口令：优先读 `app_settings` 的 `teacher_access_code_hash`（HMAC 存哈希，不存明文），无记录时回退环境变量 `TEACHER_ACCESS_CODE`。**都没有 → 教师端无法登录**（会提示去设置环境变量）。可在后台「闸门与阈值 → 教师端口令」修改，修改后立即生效。`ADMIN_ACCESS_CODE` 与 `bp_admin` 已于 2026-12-31 废弃。
- 登录失败节流：同 IP+角色 5 分钟内失败 10 次锁 5 分钟（进程内内存 Map，重启清零）。

### 2. 模型多通道（`model_channels`）

- 管理后台「模型配置」可增删改通道：`name / baseUrl（OpenAI 兼容，不含 /chat/completions）/ apiKey / model / priority（越小越先用）/ enabled / note`。
- **新增通道简化（2026-12-31 同日，用户要求「只选供应商 + 填密钥」）**：
  - 界面只露两项：**模型供应商**下拉 + **API Key**；名称 / 接口地址 / 模型名 / 优先级 / 备注收进「高级选项」。选中供应商即自动带出名称、地址、预设模型（`src/lib/model-presets.ts` 的 `PROVIDER_PRESETS`：百炼 / DeepSeek 官方 / 硅基流动 / 火山方舟 / Kimi / 智谱，另加「其他（手动填写）」）。
  - 保存时服务端（`POST /api/admin/channels` → `resolveChannelModel()`）拿 Key 去问平台 `GET {baseUrl}/models`：**填的模型名在列表里就沿用；不在列表里（如把 deepseek 写成模型名）自动换成列表里挑出的可用模型**，前端提示「已自动改为 xxx」；Key 401/403 直接拒绝保存并提示；平台不开 `/models` 时退回填写值/预设默认模型。
  - 挑模型的规则见 `pickModel()`：先按供应商 `prefer` 正则，再按通用打分（快模型 flash/turbo 22 分 > plus/chat 20 > pro/max 8；预览版 -6、思考/推理模型 -15；同分取名字最短的）。`NON_CHAT_RE` 排除向量/语音/生图/审核/翻译/代码/文档研究等非通用对话模型。⚠️ 改此规则改的是「学生实际用哪个模型」，改完用真实 `/models` 列表回放验证（见下）。
  - 表单里原来那个「测试连接」按钮已去掉（用户嫌麻烦）；**已保存通道的「测试连接」按钮保留**。`PATCH` 只在 provider / model / apiKey 变动时才查平台模型列表（启停、备注不发网络请求）。
  - 实测参考（2026-12-31）：服务器 `.env.local` 里的百炼 MaaS 端点 `ws-*.maas.aliyuncs.com/compatible-mode/v1` 的 `GET /models` 返回 197 个模型（含 `qwen-plus` / `qwen3.8-flash` / `deepseek-v4.1-flash` / `glm-5.4` 等），自动识别可直接用；用这份真实列表回放过 `pickModel()`：无预设选中 `qwen-flash`，百炼预设选中 `qwen3.7-plus`，`[deepseek-flash, deepseek-v4-pro]` 选中 `deepseek-flash`。
- **密钥只以 AES-256-GCM 密文入库**（`api_key_enc`），加密 key 由 `SESSION_SECRET`（或 `data/.session-secret`）派生；任何接口只回传 `apiKeyHint`（尾号）。⚠️ **`data/.session-secret` 必须随数据库一起保留**——它一变，已存的通道密钥全部解不开，需要在后台重新填写。
- `src/lib/model-config.ts` 的 `resolveChannels()`：库里有启用通道 → 只用库里的（按 priority 升序）；**一条启用的都没有 → 回退 `.env.local` 的旧配置**（`DASHSCOPE_API_KEY` + `_BACKUP`）。即「后台配了通道，环境变量自动让位」。
- `src/lib/ai.ts` 的 `request()`：逐通道尝试；错误归类 `classifyModelError()`：
  - `quota`（欠费/额度用尽，含 `Arrearage`）、`auth`（401/403/密钥无效）、`bad_request` → **不重试，立刻换下一条**；
  - `rate`（429）、`server`（5xx）、`network` → 同通道退避重试 1 次，仍失败再换；
  - 全部失败：返回逐条原因 +「请老师到管理后台 /admin/models 更换通道」的可执行提示。
- 新增通道保存时已自动向平台查询模型列表（等于做了一次连通性+密钥校验）；已保存通道仍可在列表里点「测试连接」（`POST /api/admin/channels/test`，发 `max_tokens:1` 的最小请求）复查。
- 后台只允许填 OpenAI 兼容端点（百炼 / DeepSeek / 硅基流动 / 豆包方舟 / Kimi / 智谱等），不要假设某一家特有协议。
- **硅基流动 SiliconFlow（2026-12-31 接入）**：`baseUrl=https://api.siliconflow.cn/v1`，`GET /v1/models` 与 OpenAI 兼容（需带 Key，无 Key 返回 401 `Token is invalid`）；模型名带组织前缀，如 `deepseek-ai/DeepSeek-V4.1-Flash`（另有 `-1017`/`-1214` 日期版本）。预设 `prefer` 依次精确锚定 `deepseek-ai/DeepSeek-V4.1-Flash` → 其它 `deepseek-ai/*flash` → `deepseek-ai/deepseek*`，再退 Qwen/GLM/Kimi。⚠️ 该平台 DeepSeek 系列**默认开思考**（`enable_thinking` 默认 true，`thinking_budget` 默认 4096），`ai.ts` 对「硅基流动 + deepseek-ai/ 模型」首轮直接带 `enable_thinking: false`（开关名与 DeepSeek 官方端点不同；官方端点用 `thinking:{type:"disabled"}`）；若平台对该参数报 400，会记住并从下一轮起去掉它重发。空回复兜底 `emptyReplyAttempts()` 对硅基流动也把 `enable_thinking=false` 排在最前。
- ⚠️ **思考型模型空回复（2026-12-31 实测）**：DeepSeek 官方 `deepseek-flash` 默认开思考（返回 `reasoning_content` 再返回 `content`），`max_tokens: 900` 被思考过程吃光时 **HTTP 仍 200**、`finish_reason=length`、`content` 为空 → 原代码直接 `|| "（AI 返回为空，请重试）"` 把空串当正文入库。`ai.ts` 已加兜底 `rescueEmptyReply()`：空回复时依次尝试 `thinking:{type:"disabled"}` → `reasoning_effort:"none"` → `enable_thinking:false` → `max_tokens` 放大到 4096；哪条救回就记进内存 `NO_THINK_CACHE`（按模型名），后续请求直接带该参数（实测 `thinking:{type:"disabled"}` 生效：1.8s、260 字、0 思考 token）。`chat/route.ts` 同时把 `⚠️ …` 与 `（AI 返回为空…` 这类系统兜底文案从历史上下文中过滤（`isSystemFallbackReply`），不再喂给模型。

### 3. 系统配置（`app_settings`）

`src/lib/settings.ts` 读写，管理后台「闸门与阈值」页可改，**保存后下一轮学生对话生效**：

| key | 默认 | 说明 |
|---|---|---|
| `task_repeat_threshold` | 0.68 | 任务重复判定阈值（0.3–1.0），`detectRepeatedTask(..., threshold)` |
| `sequence_gate_enabled` | true | 顺序硬闸门开关 |
| `quote_gate_enabled` | false | 原话数量硬闸门开关（2026-11-04 停用，可恢复） |
| `quote_gate_threshold` | 3 | 原话条数门槛（1–20） |
| `history_message_limit` | 20 | 每次调用带入的历史消息条数（2–60） |
| `guard_extra_instruction` | 空 | 追加到守门人 system prompt 末尾的教师补充指令 |

⚠️ **改闸门开关时必须同步告诉 AI 闸门状态**：`chat/route.ts` 会把 `quote_gate_enabled` / `sequence_gate_enabled` 的当前状态拼进 `extraInstruction` 注入 prompt，避免 prompt 里写死的「已停用 / 始终开启」与后台开关矛盾（同 2026-11-04 踩过的坑）。

### 4. 班级与学生

- 后台「班级与学生」：班级新建/重命名/删除（删班不删学生，学生 `class_id` 置空改「未分班」）；学生单个添加或批量粘贴（每行「姓名 学号」，调用 `findOrCreateUserByStudentNo`，已存在则复用，只更新姓名不改角色）；调整班级；列表显示已解锁节点数（`/5`）。

### 5. 新表建表方式

`model_channels`、`app_settings`、`materials`（2027-01-01）在 `src/db/index.ts` 模块加载时 `CREATE TABLE IF NOT EXISTS`（幂等，线上老库免迁移）；`scripts/init-db.mjs` 同步写入同样 DDL，保证新库一致。**以后新表照这个双写方式做，不许让线上库缺表。**

### 6. 本地验证限制

本机 `next dev` / `next build` 仍会被 WorkBuddy 安全删除钩子拦截（批量清理 `.next` 时触发 `SAFE_DELETE_BULK_CONFIRM_REQUIRED`），**本地只做 `npx tsc --noEmit` + `npx next lint`；运行验证一律在服务器部署后用线上地址做**。

### 7. ⚠️ 移动/删除页面后的部署陷阱（2026-12-31 踩）

`deploy.sh` 用 `tar xzf` **覆盖解包，不会删除服务器上已不存在的旧文件**。把教师页从 `src/app/teacher/xxx` 移进 `src/app/teacher/(panel)/xxx` 后首次部署，服务器同时存在旧路径和新路径 → `next build` 报错 `You cannot have two parallel pages that resolve to the same path`，且脚本已 `rm -rf .next` 导致线上短暂不可用。
**规矩：凡移动或删除 `src/app` 下文件，部署前先在服务器删掉旧目录**：
```bash
ssh luoyu 'cd /www/wwwroot/bp-harness && rm -rf src/app/teacher/dashboard src/app/teacher/rubric src/app/teacher/review src/app/teacher/events src/app/teacher/archives'
```
再执行 `bash scripts/deploy.sh deploy`。若已构建失败，按同样方式删旧目录后手动 `npx next build && pm2 restart bp-harness`。

## 十四、总页面与移动端适配（2026-12-31 立，后续新页面必须遵守）

### 1. `/` 总页面（按身份过滤的简洁跳转页）

- **定调（用户 2026-12-31 纠正）**：要的是「简洁而方便跳转」，不是带描述/状态/路由的长目录（曾误做成 20 张卡片总览页，已撤回）。链接行只保留「图标 + 页面名称 + →」。
- **身份过滤**（服务端组件，`force-dynamic`，读 `hasRole` 与学生会话）：
  - 未登录 → 只显示三个入口（学生端登录 / 教师端登录 / 管理后台直达）；
  - 学生 → 只显示学生端 9 页；
  - 教师 → 只显示教师端 5 页。
  - 管理后台免登（2026-12-31），**不再有「管理员」身份**；管理后台三个页面通过 `/admin` 或未登录总页面的「管理后台 → 直接进入」到达。
- 入口：三端 `AppSidebar` 底部「总页面」链接（`overviewHref="/"`，学生端也传）。
- 链接清单在 `src/app/page.tsx` 的 `STUDENT_LINKS / TEACHER_LINKS / LOGIN_ENTRIES`。**新增/删除页面时同步改这里、改该端 `layout.tsx` 菜单、改架构文档 L1 表与 KPI 页面数（现 21 页）。**

### 2. 移动端适配（同一套页面响应式，不做独立 m 站）

1. **断点**：以 `md`（768px）为界。≥ 768px 桌面布局不变；< 768px 手机布局。
2. **导航（2027-01-01 更新：学生端手机底部 Tab）**：`AppSidebar` 一个组件同时渲染桌面固定侧栏（`w-60`）与手机顶部条（`h-14`，☰ 按钮）+ 左侧抽屉（`z-50`，带 `bg-black/40` 遮罩；打开时锁 body 滚动；`usePathname` 变化自动关闭）。
   - **学生端手机（< 768px）改用底部 4 Tab**：`src/components/StudentTabBar.tsx`（首页 `/student/home` · AI 学伴 `/student/chat` · 画布 `/student/bp` · 我的 `/student/me`，`/student/materials` 归入「我的」高亮）；`fixed inset-x-0 bottom-0 z-40` + `pb-[env(safe-area-inset-bottom)]`，`md:hidden`；学生端 layout 给 `AppSidebar` 传 `hideMobileHeader`（手机不再渲染顶部 ☰ 条，否则上下双栏夹内容），主导航在手机上只靠底部 Tab + 「我的」页入口列表。
   - 主区域类名：学生端 `.student-main`（`min-w-0 flex-1 md:ml-60`，`globals.css` 在 `<768px` 加 `padding-bottom: calc(3.5rem + env(safe-area-inset-bottom))` 给 Tab 让位；`:has(.student-fullscreen)` 时归零）；全屏页（chat / bp）加 `.student-fullscreen`，高度 `h-[calc(100dvh-3.5rem-env(safe-area-inset-bottom))] md:h-screen`。
   - 教师端、管理后台不变：`className="min-w-0 flex-1 pt-14 md:ml-60 md:pt-0"`（`pt-14` 给手机顶部条让位，`min-w-0` 防长内容撑破）。
   - **新页面决定挂哪**：学生端新页默认出现在「我的」页入口列表（`src/app/student/me/page.tsx`）+ `STUDENT_LINKS`（总页面）+ `student/layout.tsx` 菜单；不进底部 Tab（Tab 固定 4 个，不增删）。
3. **容器内边距**：页面外层统一 `px-4 py-6 sm:px-8 sm:py-8`（或 `py-10`）；禁止只写 `px-8`。
4. **高度自适应**：满屏页面用 `h-[calc(100dvh-3.5rem)] md:h-screen`（手机扣掉顶部条 56px；学生端为 `3.5rem + env(safe-area-inset-bottom)`，见上 `.student-fullscreen`；`dvh` 应对手机浏览器地址栏伸缩），禁止只写 `h-screen`。
5. **栅格**：`grid` 类必须带手机档——`grid-cols-1 sm:grid-cols-2 lg:grid-cols-3`、统计卡 `grid-cols-2 sm:grid-cols-6`；宽表格外层 `overflow-x-auto` 并给 `<table>` 设 `min-w-[...]`。
6. **交互**：移动端按钮点击区不小于约 40px；`input/textarea/select` 字号 ≥ 16px 防 iOS 聚焦放大——已在 `src/app/globals.css` 用 `@media (max-width: 767px)` 全局规则统一（不包裹 `@layer`，优先于 `text-sm`；桌面保持原字号）。新增输入框无需再单独处理。
7. **验收**：部署后在线上用 Playwright 以 `375×812` 视口逐页检查 `document.documentElement.scrollWidth <= window.innerWidth`（无横向滚动）并截图；桌面 `1360×900` 复核不回退。学生端优先保手机；教师端/后台以电脑为主，手机能看、表格可滑即可。
8. **手机上的交互形态**：多选项用**底部弹层**（`fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center`，面板 `rounded-t-2xl sm:rounded-2xl max-h-[75dvh] overflow-y-auto`），不用下拉框；按钮行长文案不超过 6 个字（超了 375px 下会折行）。

## 十五、学生素材库（2027-01-01 立，不可违背）

> 用户需求原话：「需要能够读取微信聊天记录或者收藏，或者手机本地的笔记、录音」。**浏览器读不到微信/手机本地**，只能「学生自己给、系统读」——导入入口 = 粘贴文字 / 拍照 / 相册 / 文档 / 音频。

### 1. 数据与接口

- 表 `materials`（`src/db/schema.ts` + `src/db/index.ts` 幂等建表）：`id`（`mat-<uuid10>`）/ `user_id` / `title` / `content` / `source_type`（`paste|file|image|audio`）/ `source_meta` / `char_count` / 时间戳；索引 `idx_materials_user`。**所有读写按 `user_id` 过滤，禁止跨学生读素材。**
- API：`GET/POST /api/materials`（GET 只回 80 字预览，列表别带全文；POST 接受 JSON `{title?,content}` 或 `multipart/form-data` 的 `file`）、`GET/PATCH/DELETE /api/materials/[id]`；路由 `runtime = "nodejs"`（文件解析和 ASR 都要 Buffer/Node API）。
- 领域逻辑全在 `src/lib/materials.ts`（增删改查 + `extractFromUpload` + `getMaterialsForChat` / `formatMaterialsForModel`）；模型调用在 `src/lib/materials-ai.ts`（`imageToText` / `transcribeAudio`）。路由只做编排。

### 2. 解析路径（`extractFromUpload`）

| 类型 | 处理 | 依赖 / 约束 |
| --- | --- | --- |
| `txt/md/csv/json/log` | 文本解码，UTF-8 失败按 GB18030 回退（中文 Windows 记事本/微信导出常见） | 纯 Node `TextDecoder` |
| `docx` | `mammoth.extractRawText` | `mammoth`，已列入 `next.config.ts` 的 `serverExternalPackages` |
| `pdf` | `pdf-parse` v2：`new PDFParse({ data }).getText()`，清掉 `-- 1 of 1 --` 页脚 | `pdf-parse`，同样列 `serverExternalPackages`；`pdf-parse` v2 要求 Node ≥ 20.16（线上 v20.18.0 满足）；扫描件 PDF 无文字层→提示改用截图 OCR |
| 图片（jpg/png/webp） | 转 data URL → 多模态 `image_url` 消息让当前模型通道转文字 | 遍历 `resolveChannels()`，硅基流动 DeepSeek 带 `enable_thinking:false` |
| 音频（mp3/m4a/wav/webm/ogg 等） | `POST {baseUrl}/audio/transcriptions`（FormData：`file` + `model`） | **必须有一条硅基流动通道**；模型取 `SILICONFLOW_ASR_MODEL`，默认 `FunAudioLLM/SenseVoiceSmall` |
| `.doc` / `.heic` | 直接拒绝并给可操作提示（转存 docx/jpg 再传） | — |

- 上限（改数字只改 `materials.ts` 顶部常量）：粘贴 30000 字；上传文件 15MB；音频 20MB；发进对话单条取前 6000 字、最多 5 条。
- 解析失败必须返回**人话原因**（如「PDF 里没有可提取的文字，可能是扫描件，请截图上传」），不要吞错。

### 3. 进 AI 的规矩（`formatMaterialsForModel`）

素材块固定带一句声明：**「学生提供的素材（可能有错别字或转写误差；引用时必须注明是学生自己提供的材料，不能当成你验证过的第三方证据）」**。素材是原料不是证据——守门人判据、取证闸门、节点放行规则一律不改；`chat/route.ts` 里入库、`evidence`、原话闸门、`userMessage` 必须用**同一个** `studentMessage`（含素材块），否则 AI 看到的和学生留痕对不上。

### 4. 前端（`/student/materials`）

- 一个页面五个入口：粘贴文字 / 拍照（`capture="environment"`）/ 相册 / 文档（`accept` 限 docx·pdf·txt 等）/ 音频；列表可编辑标题正文（先 `GET /api/materials/[id]` 拉全文再内联改，`PATCH` 保存）、可删除（`confirm`）。
- **HTTP 下不能直接录音**：线上是 `http://`，`navigator.mediaDevices` 不可用；页面先判 `window.isSecureContext` 才显示「🎙 直接录音」（`MediaRecorder` → webm → 上传），否则只提示「用手机录音机录完，点音频上传」。等哪天上了 HTTPS 再放开。
- 聊天页（`/student/chat`）：「📎 素材 N」→ 底部弹层多选（已选 chips 可 × 移除）→ 发送时带 `materialIds`，成功后清空选择。

### 5. 依赖与部署教训（2026-12-31 / 2027-01-01 踩过，血泪）

- **`better-sqlite3` 必须保持 12.x（当前精确 `12.11.1`）**：13.x 要求 Node ≥ 22，且其 prebuild 需要 GLIBC 2.33；服务器是 Node v20.18.0 + GLIBC 2.32，升级即 `ERR_DLOPEN_FAILED`。`package.json` 已写精确版本，**不要改回 `^`**；本地改了依赖要连 `package-lock.json` 一起传服务器。
- **不要在服务器上执行 `npm install --omit=dev`**：会把 devDependencies 删掉 → `npx next build` 报 `MODULE_NOT_FOUND`，且 `@tailwindcss/oxide` 的 linux-x64-gnu 原生包会缺（Tailwind 4 构建直接挂）。服务器要装依赖就完整 `npm install`。
- 新增服务端解析类依赖（mammoth / pdf-parse 这类读了 fs 或带 wasm 的）必须进 `next.config.ts` 的 `serverExternalPackages`，否则独立 chunk 打包后运行时报找不到模块。
- 线上新增原生/解析依赖的流程：本地装 → commit（含 lock）→ scp `package.json` + `package-lock.json` → 服务器 `npm install` → `npx next build` → `pm2 restart`。别在服务器手动 `npm i` 单个包不管 lock。
- 验证音频链路时可用硅基流动 TTS 生成一段 wav（`/v1/audio/speech`，如 `CosyVoice2-0.5B`）再喂给上传接口——比真录省事。
