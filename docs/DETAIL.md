# 设计说明

## 加载链

- `package.json` 的 `dsh.bundle.patch` 指向 `cordis.patch.yml`；DSH `0.3.0-rc.2` 加载 bundle 时应用其中的两条 insert 行。
- 一行注册宿主插件 `workflow-gate`；另一行用 `@deepseek-ai/dsh-agent-preset` 声明预设 `preset-workflow-gate`（显示名「三段式工作流门面」）。
- preset 复用 DSH 自带的 16 个插件（persona、tool-*、planning、compaction、delegation、ask-user、todo、skill-filesystem 等）；`skill-filesystem` 指向包内 `skills/`。
- 宿主插件 `lib/index.js` 用 `ctx.systemPrompt.section` 注入提示摘要，并调用 `lib/turn-anchor.js` 的 `installTurnAnchor(ctx, options)` 注册 `agent/pre-step` 规则锚/进度锚与 `turn-stopping` 续轮防护（开工复述、最终答复格式）；不是执行引擎。

## 规则映射

| 门 | 放在哪 | 要点 |
| --- | --- | --- |
| 技能选择（G1） | SKILL + 提示摘要 | 先查技能清单，命中先加载；没有匹配就声明无匹配 |
| 门面可见（G2） | SKILL + 提示摘要 | 开工复述（标题、横幅、`---` 上下各留空行后直接列两列五项竖排表：左列项名、右列值，无「开工表」标题行，禁止横排五列）、进度句、最终答复骨架（相邻二级区块用独立一行 `---` 分隔，收尾拦截不合规） |
| 取证（G3） | SKILL | A 免搜 / B 轻搜 / C 全搜；事实卡与免搜留痕 |
| 委派（G4） | SKILL + 提示摘要 | 默认「能拆就派」：独立分片/成批取证/多目标/≥4 次且可并行/多视角任一即可派；只留单步即够、强依赖不可拆、写域重叠或宿主无子代理不派；一事一主、分工表与任务书，失败打回原 owner |
| 验证（G5） | SKILL + 提示摘要 + 收尾门禁 | 测试/检查 exit code、回读、失败项恢复、收尾格式校验 |
| 自决与提问 | SKILL | 四例外自决、占位符继续、提问卡与 pending |
| todo 完成即确认 | SKILL + 提示摘要 + 锚点 + preset | 每完成一项立刻 todo_write 标 completed 并推进下一项；禁止攒到收尾；tool-todo 开 reminder（intervalSteps: 4）兜底 |

## Deep PTC 适配与设置开关

- workflow-gate 的宿主行在顶层全局注册，选择 `deep-ptc` 会话仍会收到提示摘要、每轮规则锚与 `turn-stopping`；它自带的 preset 是独立的「三段式工作流门面」，不等于 Deep PTC。
- `lib/ptc.js` 导出宿主 `Config`（`@deepseek-ai/schemastery` 可选 peer）：`deepPtcAdaptation` 默认 `true`、声明 `.volatile()` 热更新。`deepPtcAdaptationEnabled()` 读字段，`isDeepPtcSession()` 先问 `agentPresets.presetForSession(session)`，无结果再读 `session.header.agentPreset`，命中 `deep-ptc` 才启用适配。
- 开关开启且当前会话是 `deep-ptc` 时：提示摘要换用 PTC 专用进度口径并追加 `PTC_ADAPTATION_RULE`；每轮规则锚也追加同一约束：唯一直接入口是 `run_code`，四件套后的首个 tool call 就是它，程序内先 `await tools.todo_write(...)`，其他用 `tools.*`；`turn-anchor` 保留 step 1 规则锚与最终答复门禁，但 step≥2 不再追加本插件进度锚，交给 Deep PTC 原生提醒；复述泄漏的续轮文案要求直接发真实的 `run_code`。
- 同一开关控制全局 `skills` 运行时注册 `workflow-gate`（`source: runtime`，内容读自 `skills/workflow-gate/SKILL.md`），监听 `loader/volatile-update` 动态注册/撤销。Deep PTC 因而能在目录发现并加载完整规则；workflow-gate preset 原有的 scoped `skill-filesystem` 继续保留，按作用域覆盖。关闭时撤销全局注册并回退普通提示、进度锚与通用续轮文案；非 `deep-ptc` 会话不受影响。
- Web 设置页在 `client.js`：`ctx.locale` 注册中英文字典，`ctx.configForms.get('workflow-gate')` 订阅配置，`whileServed` 时通过 `settings.section` 注册「三段式工作流」页；开关用 `form.mutate([{op: 'set', path: ['deepPtcAdaptation'], value}], revision)` 原子保存，由宿主写 profile，插件不自行改 `cordis.patch.yml`；插件行在 Plugins 页可打开同一配置。

完整的表模板、阈值和收尾格式只在 `skills/workflow-gate/SKILL.md` 定义；`lib/index.js` 的字符串与 `cordis.patch.yml` 的 persona 只给摘要和指向，避免规则多处漂移。`lib/anchor-text.js` 的 `finalFormatIssues` 只校验可见结构（一级标题、`>` 横幅、横幅后的独立 `---`、结论正文；本轮有工具调用时再按标题顺序校验 G5 骨架，并要求除首个区块外每个区段标题前最近的非空行是独立一行 `---`），修正提示给出带分隔线的可照抄骨架，不评判证据真假或语义正确性。

## 「边界/未验证」口径

- 语义正本在 `skills/workflow-gate/SKILL.md` §5：只答「本轮『结论与改动』里哪些话还没被本轮『验证证据』撑住」。每条 = 没验证的点 + 原因 + 会影响什么，并能指回本轮某条结论或改动；全有证据写 `无`。
- 只收四类：做了但只读了代码/文档没执行、只测了部分路径/分支/平台/样本、环境或权限不允许实测、沿用旧证据本轮没重跑。
- 不写：泛泛的项目局限、后续建议、可选优化、不敢动/没顺手做的事、验证证据里已贴出的失败、本轮没做但该做的事（归 `[待补: …]`）。
- 规则锚、GUIDANCE、完整修正骨架占位提示各带一句同义短定义；`finalFormatIssues` 只校验该区块标题存在与位置，不判语义（语义仍靠提示词自检）。

## 最终答复槽位轻定义

- 正本在 `skills/workflow-gate/SKILL.md` §5：`# 标题` 写话题（如「缓存清理」）、别把结论搬上来（通常短于横幅），`> 横幅` 写最想让人知道的那一句结论（别写成「时间 · 技能名 · 轮次」这类流水），`## 结论与改动`=交付物本身（改了什么/答案是什么），`## 验证证据`=撑住结论的实测（本轮真跑过的命令/回读、exit code、关键输出、通过/失败数），`## 过程`=主线怎么走到的（关键步骤、决定与取舍，从简，不复述结论），轻任务 `## 结论` 同结论与改动。只是轻提醒，不设字数门槛，门禁不校验语义。
- 规则锚、GUIDANCE 各带一句同义短句，完整修正骨架「过程」占位带同义提示；`finalFormatIssues` 不变。
- 2026-12-15 实测（标题/横幅轻提醒改后）：SKILL raw 5250（上限 5270）、body 5165（5185）、guidance 1433/1604（1450/1620）、规则锚 968/1140（985/1160）、上一轮锚 1007（1025）、完整修正 375（385）；其余预算未动。

## 开工复述槽位轻定义

- 正本在 `skills/workflow-gate/SKILL.md` §1：`# 标题` 写本轮话题、别把做法/结论搬上来（通常比横幅短），`> 横幅` 写这一轮要办成什么（要交的活或要解决的问题，不是结果；也别写成「时间 · 技能名 · 轮次」这类流水）；开工表五格沿用 §1 的字段说明（做完的标志/最大假设/技能/取证/委派）。只是轻提醒，不设字数门槛；开工表结构门禁不变。
- 规则锚与 GUIDANCE 各带一句同义短句；§5 的『开工复述的标题、横幅同此分工』改为『开工复述见 §1』（开工横幅写预期，不写已发生的主结论）。
- 2026-12-15 实测（标题/横幅轻提醒改后）：SKILL raw 5250（上限 5270）、body 5165（5185）、guidance 1433/1604（1450/1620）、规则锚 968/1140（985/1160）、上一轮锚 1007（1025）；完整修正 375 未变。其余预算未动。

## 提示词分层与精简口径

- 注入面分工：`cordis.patch.yml` 的 persona 只保留角色、开工表底线、进度/确认/收尾格式与技能入口；`lib/index.js` 的 guidance 给规则摘要；`plan-mode.section` 仅在 `/plan` 后注入计划阶段约束；`lib/anchor-text.js` 的规则锚与进度锚做每步近位提醒；`lib/turn-anchor.js` 与 `finalRepairText` 的条件修正文案只在结构不合规时注入。五格分工表字段、阈值、模板与例外只在 SKILL 完整定义。
- 2026-12-15 精简不删门禁：改短句和分号结构，删掉 persona 中与 guidance 重复的五项字段定义、SKILL 内重复的委派执行句与维护口径（由本文承载），Deep PTC runtime 技能只注册去 YAML frontmatter 的正文（与原 filesystem provider 的解析口径一致）。
- 维护约定：同一规则不复制多处，提示层只给摘要与入口，完整规则以 SKILL 为准；规则不依赖本机路径、账号、私有脚本或记忆，宿主没有的工具写成提示词级自检而不写成硬要求。改任一注入面后跑 `node tools/ci/check.mjs`，实测字符预算由 `tests/prompt-budget.test.mjs` 守护。
- 基线→精简后（`71ddf9a` 已提交文件，JS `String.length` 含换行，LF）：persona 332→288、plan-mode 2340→1722、guidance 1436→1260（Deep PTC 1635→1431）、规则锚 792→766（PTC 992→938）、进度锚 164→143（静默 183→159）、SKILL raw 5203→4594（解析正文 5098→4509）；条件续轮/轻量修正文案缩短（轻量 172→166），完整修正因新增独立分隔线骨架 294→303，触发条件与回注机制不变。接手时工作树已含其他会话的未提交增强，不作为历史基线。
- 门禁回退修正（2026-12-15）：
  - `isFinalRepairPending` 遇到修正消息后的 assistant 回应即返回 false；开工表或最终答复修正只占掉紧邻下一步，不让整轮后续进度锚静默。
  - `pendingOpeningRepairs` 只记录本轮真实 `tool/call` 之前的 assistant 复述；工具调用后的普通中途状态表不按开工表追问，`looksLikeOpening` 也不再因泛称“任务”列误命中。
  - 开工表结构校验同时要求表格前为独立 `---` 且该 `---` 前一条非空行是 `>` 横幅；横幅与 `---` 之间夹标题/说明文字会回注 `opening-format`。
  - 回归测试位于 `tests/turn-anchor-guard.test.mjs`。`tests/prompt-budget.test.mjs` 除完整修正（294→303，预算 308）外，其余预算上限均低于 `71ddf9a` 基线。
  - 2026-12-15 收紧「边界/未验证」口径后实测：SKILL raw 4836（上限 4900）、body 4751（4800）、guidance 1295/1466（1310/1490）、规则锚 801/973（815/990）、上一轮锚 840（860）、完整修正 351（360）；其余预算未动。`tests/anchor-text.test.mjs` 已覆盖四类必收、不写清单与三处同义提示。

## 净室与边界

本仓库的规则是对一套本地 DSH 工作流实践的概念提炼与独立表达，不复制源文长段，不带个人标识、本机路径或私有脚本依赖。公共环境中：

- 宿主没有技能、待办、提问卡、子代理或格式检查工具时，规则降级为提示词级自检，不伪造工具调用。
- 不读取、不修改 `~/.dsh` 下的任何文件；不引入第三方 npm 运行时依赖；仅以 optional peer 使用宿主提供的 `@deepseek-ai/schemastery` 定义设置 schema，缺失时插件仍可加载。
- 所有门禁以「宿主提供则优先使用」表达，不要求特定脚本路径存在。

## todo 完成即确认

- 宿主 `@deepseek-ai/dsh-tool-todo` 的 `todo_write` 是整表替换写入；任务卡按 session 的 `todo/write` 事件渲染。
- 规则正本（`skills/workflow-gate/SKILL.md` §4）、宿主提示摘要第 4 条、规则锚 `anchorText` 与进度锚 `progressText` 都写明「完成即确认」：每完成一个小任务立刻把该项标 `completed` 并推进下一项，禁止攒到最后一次性确认。
- preset 的 `tool-todo` 同时开启宿主过期提醒：`reminder.enabled: true`、`intervalSteps: 4`。未完成清单连续 4 个 assistant 步骤未变化时，宿主在 `agent/pre-step` 注入 `todo-reminder` 提醒对账；任何 `todo_write` 都会把计数清零。提醒是过程兜底，不替代每项完成即确认。

## 进度句插件联动

- **已整合：`dsh-turn-anchor` 1.0.1 的机制** —— `lib/turn-anchor.js` 移植并通用化了它的 `agent/pre-step` 规则锚/后续进度锚、静默轮次计数与 `turn-stopping` 续轮防护，由 `lib/index.js` 的 `apply()` 调用 `installTurnAnchor(ctx)`；不导入 `@deepseek-ai/dsh-llm`，消息用字面量 `{ role: 'user', content, source }` 构造，避免依赖 profile 未安装的包。规则锚要求复述后发出真实 tool call，并明确禁止把 `run_code` 贴成正文代码块；若首条仍只输出复述正文（即使末尾误贴 JSON 围栏），`turn-stopping` 续轮会说明正文 JSON 未执行，并要求下一步直接发起真实调用。
- **最终答复门禁（本仓补充）** —— `turn-stopping` 对末条 assistant 正文跑结构校验：缺一级标题/横幅/分隔线/结论正文即 `steer` 回注修正并续轮；记录本轮 `tool/call`，有工具时还要求收尾骨架关键词按序出现，且相邻区块的二级标题前须有独立一行 `---`（缺失时提示对应区块名；标题解析跳过反引号/波浪号围栏代码块，分隔线上下必须留空行）。开工复述在保留续轮链路之外加结构校验：只接受横幅后独立一行 `---`（上下空行、中间无说明文字）之下的两列五项竖排表（固定表头 `项/值`，五项按序各占一行，允许值内转义竖线），缺分隔线、横排五列、缺项/错列或表上方带「开工表」标题（含 H2-H6 变体）时以独立回注要求重写（source kind `plugin:workflow-gate:opening-format`，开工表格式修正每轮最多 1 次，turn-stopping 与 pre-step 共享预算）；若不合规开工表已与工具调用同条发出，宿主下一步 `agent/pre-step` 会追加同来源的格式修正回注，要求重发竖排表后继续、不要重做已完成工具调用；最终答复修正消息发出后的下一步跳过进度锚，防进度句顶掉 `#` 标题；同一轮最终答复最多修正 2 次，防止无限续轮。
- **`dsh-progress-nudge` 0.3.0（buaaflyaway/dsh-progress-nudge）** —— 仅在连续静默工具轮达到阈值后注入提醒（文档默认 20 轮，阈值可配置），支持配置提示语与语言；但 `package.json` 的 `engines.dsh` 为 `>=0.2.0-rc.2 <0.3.0-0`，与当前 DSH `0.3.0-rc.2` 不匹配（实测 2026-12-15），本仓库暂不接入；上游支持 0.3.x 后可改用它的触发层。
- **`dsh-todo-progress-guard` 1.0.2（D0ubleChess/dsh-todo-progress-guard）** —— MIT，负责 todo 同步与收口提醒，不是进度句插件；可作为可选补充，本仓库未强依赖。
- 分工：整合后提醒频率、静默计数与提示语言由 `workflow-gate` 内置锚点负责，本 skill 只规定句式、位置与禁止事项。若仍启用本地旧 `dsh-turn-anchor` 或兼容版 `dsh-progress-nudge`，请二选一，避免双份提醒。

## 兼容与验证

- 要求 DSH `^0.3.0-rc.2`；无第三方运行时依赖（设置 schema 仅用可选宿主 peer `@deepseek-ai/schemastery`），仓库检查用 Node 22+ 执行 `npm run check`。
- 检查覆盖：全部 `.mjs` 的 `node --check`、README 11 节与 80–110 行、绝对链接、相对 Markdown 链接可解析、docs 索引无孤儿、必需文件与资产、`cordis.patch.yml` 关键行、测试。
- 本地 bundle 加载步骤见 README「安装」；卸载时移除 bundle 并新建会话即可。
