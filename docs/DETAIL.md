# 设计说明

> 口径：带具体日期的「实测 / 验证」是当时版本的历史快照，不是当前值；当前上限以 `lib/anchor-text.js` 的 `PROMPT_BUDGETS` 为准（2026-12-31 实测 guidanceStd 1593 / guidancePtc 1860 / persona 395 / anchorStd 1327 / anchorPtc 1595 / anchorPrev 1366 / skillRaw 5711 / skillBody 5626，95/95 项）；下文「0.3.8 实测基线与会话统计（2026-12-26）」是 0.3.8 历史快照，0.4.0 批次已上调数值。

## 加载链

- `package.json` 的 `dsh.bundle.patch` 指向 `cordis.patch.yml`；DSH `0.4.1-alpha.1`（engines.dsh `>=0.4.1-alpha.1 <0.5.0-0`）加载 bundle 时应用其中的两条 insert 行（插件 `workflow-gate` 与预设 `preset-workflow-gate`）。
- 一行注册宿主插件 `workflow-gate`；另一行用 `@deepseek-ai/dsh-agent-preset` 声明预设 `preset-workflow-gate`（显示名「三段式工作流门面」）。
- preset 复用 DSH 自带的 17 个插件（persona、agent-instructions、tool-bash/tool-pwsh、tool-fs、tool-fs-search、tool-jobs、tool-cua、tool-goal、planning、compaction、delegation、tool-ask-user、tool-todo、tool-web、skill-filesystem、tool-skill 等）；`skill-filesystem` 指向包内 `skills/`。0.4.1-alpha.1 起原生 Computer use 按 preset 挂载，patch 显式带 `tool-cua`（`@deepseek-ai/dsh-tool-cua`，`config.exposedTool: cua_run_code`）以恢复自定义预设的 cua 能力。
- 宿主插件 `lib/index.js` 用 `ctx.systemPrompt.section` 注入提示摘要（order 160），并在 preset persona 之后注册 deep-ptc 主从提示段 `plugin:workflow-gate-authority`（order 10250；用户判断权与口令已归位宿主 USER.md，插件不注入个人授权，见「用户判断权与口令授权」），并调用 `lib/turn-anchor.js` 的 `installTurnAnchor(ctx, options)` 注册 `agent/pre-step` 规则锚/进度锚与 `turn-stopping` 续轮防护（开工复述、最终答复格式）；不是执行引擎。

## 规则映射

| 门 | 放在哪 | 要点 |
| --- | --- | --- |
| 技能选择（G1） | SKILL + 提示摘要 + 每轮规则锚（persona 仅技能入口） | 先查技能清单，命中先加载；没有匹配就声明无匹配 |
| 门面可见（G2） | SKILL + 提示摘要 + 每轮规则锚 + persona | 开工复述（标题、横幅、`---` 上下各留空行后直接列两列五项竖排表：左列项名、右列值，无「开工表」标题行，禁止横排五列）、进度句、最终答复骨架（相邻二级区块用独立一行 `---` 分隔，收尾拦截不合规） |
| 取证（G3） | SKILL + 提示摘要 + 每轮规则锚（persona 仅指向技能） | A 免搜 / B 轻搜 / C 全搜；事实卡与免搜留痕 |
| 委派（G4） | SKILL + 提示摘要 + 每轮规则锚（persona 仅委派判据入口） | 由 AI 按收益判断，不设默认或数量阈值；有真正独立可验收的分片、可并行的成批只读取证，或独立审查/多视角/跨轮调研确有价值时再派；小任务、强依赖不可拆、写域重叠或自己做更快可直做；仍保留委派格、一事一主、分工表与任务书、失败打回原 owner；委派格须当场写 派/不派（禁待定或先看主线再考虑，开工表格式门禁含语义校验）；同轮前 18 步每 6 步、之后每 30 步投委派复查锚（后段短版），把可拆的只读取证/独立审查分出去加速，有新分片当步派、不重发开工复述 |
| 验证（G5） | SKILL + 提示摘要 + 每轮规则锚 + persona + 收尾门禁 | 测试/检查 exit code、回读、失败项恢复、收尾格式校验；收尾校验「验证证据」含硬可判定标记（命令+参数/exit code N/测试数 N/路径:行号），裸「通过/失败/全绿/工具名」不算，空泛「已验证」回注（只判形状不判真伪） |
| 完成语义闭环 | SKILL + 提示摘要 + 规则锚 | 写最终答复前把「做完的标志」与用户本轮原话逐条比对验证证据，缺口补做或标 [待补]，不把未验证写成已完成；压缩后按记忆指针复核（grep 确认所指文件/行号），证据不足的指针不写进结论 |
| 自决与提问 | 宿主 USER.md + 用户技能正本 | 判断权与口令由宿主 USER.md 与用户技能正本承载，插件不重复声明个人授权（2026-12-17 剥离）；占位符继续、提问卡与 pending 只用于四类例外；四类请示中的「不可逆」由插件给出判据：无备份且无法一句话恢复才算破坏，有备份/可重建/本轮产物/缓存临时清理不请示（2026-12-18 新增） |
| todo 完成即确认 | SKILL + 提示摘要 + 每轮规则锚 + persona；preset 另开宿主提醒 | 每完成一项立刻 todo_write 标 completed 并推进下一项；禁止攒到收尾；进度锚自 0.3.8 起不再重复这句；tool-todo 开 reminder（intervalSteps: 4）兜底 |

编号漂移检测（阶段三）：阶段二让两注入面编号从 manifest 派生，但 SKILL 正本的四个章节标题（G2–G5）与 G1 内嵌技能字段编号仍手写。`lib/rules-manifest.js` 的 `SKILL_GATE_HEADINGS` / `SKILL_SKILL_FIELD` 存「标题骨架 + GATES 编号引用」（不写死编号），测试从编号组装期望标题并断言 SKILL 正本逐字命中，反向断言映射编号集合等于 `GATE_IDS`。manifest 改编号忘改 SKILL 时测试即失败（已负向验证）。至此编号单一源覆盖三面（SKILL + 摘要 + 锚点），persona 无编号。

单一规则编号源（阶段二，2026-12-17；语义边界 2026-12-26 校正）：`lib/rules-manifest.js` 统一 G1–G5 的编号、门名与 SKILL 标题锚点，不是完整规则语义的唯一来源。提示摘要（`lib/index.js`）与每轮规则锚（`lib/anchor-text.js`）的编号都从 `GATES` 经 `plain()` / `tagged()` 派生，测试也从 `GATE_IDS` 派生断言，编号只在一处定义；完整规则语义与各注入面文案仍以 `skills/workflow-gate/SKILL.md` 为准，四面由 `RULES_INVARIANTS` 安全网校验关键要点，不把语义塞进 manifest。

编号可追溯：五门 G1–G5 的编号标签落在两个注入面——lib/index.js 的 GUIDANCE（摘要：条目1=G2 开工复述/分档、条目2=G1 技能/G3 取证、条目3=G4 委派、条目5=G5 收尾；条目4 进度句不属门禁）与 lib/anchor-text.js 每轮规则锚（五段各带 [G1]..[G5] 前缀）。正本 SKILL.md 各门标题与技能字段本就带编号。cordis.patch.yml persona 不带编号（预算余量小）。tests/anchor-text.test.mjs 断言两处注入面均含 G1–G5 且 G2 显式出现。字符预算冻结：本轮加编号后实测仍在上限内，不为编号上调上限或砍门禁措辞。

紧凑摘要与 persona 前缀单一来源（2026-12-25；2026-12-26 校正）：`lib/anchor-text.js` 的 `COMPACT_RULES` 是 persona 紧凑规则（开工表、进度句、todo 确认、最终骨架与技能入口）的字面来源，`PERSONA_PREFIX` 由 `PERSONA_PREFIX_HEAD` + `COMPACT_RULES` 派生，`cordis.patch.yml` 的 persona prefix 由 CI 与它逐字比对。`lib/index.js` 不再导出或消费 `COMPACT_HEADER`（0.3.8 删除死常量），提示摘要直接引用 `OPENING_TABLE_LITERAL` / `TODO_CONFIRM_RULE` 等共享字面量；当前预算见下节 0.3.8 基线。

SKILL 字面逐字契约（2026-12-25；2026-12-26 更新）：`lib/anchor-text.js` 的 `OPENING_TABLE_LITERAL` 与 `FINAL_SECTION_TITLES` / `FINAL_SKELETON_LITERAL` 是开工表与最终骨架的单一字面来源；`tests/skill-compact-contract.test.mjs` 逐行对账 `SKILL.md` G2 围栏模板与 `OPENING_TABLE_LITERAL`（并查 guidance / anchor / persona），G5 骨架顺序与 `FINAL_SECTION_TITLES`（覆盖 SKILL、`COMPACT_RULES`、persona、规则锚、`lib/format-guards.js` 的 `finalFormatIssues` / `finalRepairText`）；G4 以语义契约对齐（正本措辞更详，摘要指向正本）。persona 因预算极小只同步骨架顺序，当前实测 395 字符（2026-12-27）；CI 自动发现该测试文件。

四副本一致性安全网：tests/anchor-text.test.mjs 的 RULES_INVARIANTS 是机器可读的规则要点清单（每条要点 = id + 四个注入面 skill/anchor/guidance/persona 各自的可命中 needle；persona 预算极小，其不负责的要点记为 null 跳过）。一个测试遍历清单，断言每条要点在每个被约束的面上都能命中，并双向断言 persona 与每个面都被至少一条规则覆盖。改规则时改清单 + 各面文案，测试兜底防「正本改了锚没改」漂移。注意区分：本轮已完成的「阶段二单一源」只统一编号语义、「阶段三漂移检测」校验 SKILL 编号；但「全文案运行时生成/构建期漂移检测」（把四面的完整措辞也做成单一源自动派生）因四面格式/宿主各异、字符余量 <40 暂不做。当前靠清单安全网 + 字符预算测试（prompt-budget.test.mjs）双重防漂移。

预算与 persona 前缀单一源（2026-12-25；2026-12-26 扩为 20 键）：`lib/anchor-text.js` 的 `PROMPT_BUDGETS` 是 20 个注入面字符上限的唯一定义，`tests/prompt-budget.test.mjs` 直接消费并逐键断言键集与实测；`PERSONA_PREFIX` 由 `PERSONA_PREFIX_HEAD` + `COMPACT_RULES` 派生，`cordis.patch.yml` persona prefix 由 CI 逐字对账。`lib/format-guards.js` 的 `FULL_FINAL_SKELETON` / `LIGHT_FINAL_SKELETON` 与顺序报错由 `FINAL_SECTION_TITLES` / `FINAL_SKELETON_LITERAL` 派生。0.3.8 新增 `guidancePtcFallback=1869` / `guidancePtcNative=1883`，并把进度锚上限收紧到实测 65 / 81；完整 20 项见下节基线。

格式守卫与候选清空（2026-12-26）：`lib/format-guards.js` 是开工/收尾格式纯逻辑与一次性模板回注的单一实现，`OPENING_FIELDS` 从 `OPENING_TABLE_LITERAL` 派生，`FULL_FINAL_SKELETON` / `LIGHT_FINAL_SKELETON` 从 `FINAL_SECTION_TITLES` 派生，`lib/turn-anchor.js` 仅保留薄包装导出与宿主状态机；`tests/skill-compact-contract.test.mjs` 补齐 G2/G4/G5 多面逐字契约，`tests/prompt-budget.test.mjs` 修正 `planMode` 截断并纳入 `authorityPtc`（`PROMPT_BUDGETS` 20 键），`tools/ci/check.mjs` 增加不可逆判据对齐门禁。预算核算结论：G2/G4/G5 长段正文运行时化不可行，按候选原文改以补逐字契约断言结案。

规则锚 G5 骨架单一源（2026-12-25；2026-12-26 更新）：`lib/anchor-text.js` 的 `FULL_FINAL_SKELETON_HEAD` 由 `FINAL_SECTION_TITLES` 派生，`anchorText` G5 行直接消费（逐行注记置于骨架末尾）；`lib/format-guards.js` 的 `finalFormatIssues` 四段标题-正则配对同为 `FINAL_SECTION_TITLES.map` 派生。`tests/skill-compact-contract.test.mjs` 与 `tools/ci/check.mjs` 断言骨架源与消费，防止改标题时漏改规则锚。

注入文案精简与预算锁定（2026-12-26，含 0.3.8 后续）：0.3.7 在不改规则语义与模板的前提下压缩 SKILL 正本（重复门禁说明与冗余句）、`planMode` 英文冗余、GUIDANCE 与规则锚重复词，实测 skillRaw 5893→5580 / skillBody 5808→5495（-313）、planMode 1721→1444（-277）、guidanceStd 1607→1561 / guidancePtc 1874→1828（-46）、anchorStd 1329→1295 / anchorPtc 1597→1563 / anchorPrev 1368→1334（-34），8 个面上限按实测下调。0.3.8 继续删除 `lib/anchor-text.js` 中与 `lib/format-guards.js` 重复的 `finalFormatIssues` / `finalRepairText`（该文件 203→73 行；0.4.0 预构建后 2026-12-31 实测 84 行）及 `progressText` 每步重复的 `TODO_CONFIRM_RULE`：进度锚实测 143→65、静默 159→81（各 -78），`PROMPT_BUDGETS` 18→20 键并新增/收紧见下节；当前 CI 为 94/94（11 个测试文件，2026-12-27 实测）。

纯内部性能优化（2026-12-26，不改提示文本）：`lib/index.js` 在模块加载时预构建标准 guidance、PTC guidance 及 PTC×两种宿主进度提醒的组合，systemPrompt 每次只做一次 `isPtc` 判定；宿主原生进度探测仍每轮实时执行，未跨轮缓存。`lib/anchor-text.js` 预构建标准/PTC 静态规则锚正文，运行时只拼轮次头与 `prevNote`；`lib/format-guards.js` 的 `openingFormatIssues` 复用规范化后的 `lines` 与已解析的 `cells`，不再对同一文本重复 replace/split、对同一表格行重复 `tableCells`；`lib/turn-anchor.js` 的 pre-step 对同一 `decision.messages` 数组复用 `isFinalRepairPending` 结果，插入委派锚产生新数组后自然重算。字符预算与用户可见输出均不变（`guidanceStd 1593`、`guidancePtc 1860`、`anchorStd 1327`、`anchorPtc 1595`、`anchorPrev 1366` 等实测值仍成立），因此本轮不声称减少注入 token；收益仅为每次生成/审阅的 CPU 与临时分配。临时脚本对改前快照比对 82 个样本全文一致（`node ... --verify` exit 0）；同一临时脚本的微基准中位（本机 Node）：PTC guidance+fallback 324.1→10.6 ns、标准 guidance 260.7→13.1 ns、PTC anchor+prev 389.2→17.1 ns、标准 anchor 332.3→18.7 ns。格式检查另用 HEAD 临时副本对照同一样本（中位）：合规开工表约 9317→4341 ns、缺横幅样例约 7193→4251 ns；finalFormatIssues 在 1065–1155 ns 基本持平（本轮未优化其路径）。微基准只证明该路径常数开销下降，不等同真实会话墙钟提速；新增缓存内容稳定与 CRLF 解析等价测试后共 94 项，`node tools/ci/check.mjs` exit 0。

## 0.3.8 实测基线与会话统计（2026-12-26）

> 0.3.8 历史快照；0.4.0（2026-12-26）批次已上调 guidanceStd/Ptc、anchorStd/Ptc/Prev、persona 与 SKILL 预算，当前上限以 `lib/anchor-text.js` 的 `PROMPT_BUDGETS` 为准（2026-12-27 实测：guidanceStd 1593、guidancePtc 1860、persona 395、anchorStd 1327、anchorPtc 1595、anchorPrev 1366、skillRaw 5614、skillBody 5529，94/94 项通过）。

- 复核口径：下表由 `node --input-type=module` 动态导入 `lib/anchor-text.js`、`lib/index.js`、`lib/format-guards.js`，并从 `cordis.patch.yml` / `skills/workflow-gate/SKILL.md` 按 `tests/prompt-budget.test.mjs` 的公式量出（JS `String.length`、LF）；预算键集与实测键集逐键一致。

| 注入面 | 实测 | 上限 |
| --- | ---: | ---: |
| guidanceStd | 1561 | 1561 |
| guidancePtc | 1828 | 1828 |
| persona | 365 | 365 |
| planMode | 1444 | 1444 |
| guidancePtcFallback | 1869 | 1869 |
| guidancePtcNative | 1883 | 1883 |
| anchorStd | 1295 | 1295 |
| anchorPtc | 1563 | 1563 |
| anchorPrev | 1334 | 1334 |
| progress | 65 | 65 |
| progressSilent | 81 | 81 |
| todo | 77 | 77 |
| ptcRule | 260 | 260 |
| repairLight | 166 | 170 |
| repairFull | 375 | 385 |
| skillRaw | 5580 | 5580 |
| skillBody | 5495 | 5495 |
| delegationRecheck | 162 | 170 |
| delegationRecheckBrief | 129 | 135 |
| authorityPtc | 550 | 560 |

- 0.3.8 瘦身与预算：`lib/anchor-text.js` 删除与 `lib/format-guards.js` 重复的 `finalFormatIssues` / `finalRepairText`（该文件 203→73 行）；`progressText` 去掉每步追加的 `TODO_CONFIRM_RULE`，实测 `progress` 143→65、`progressSilent` 159→81（各 -78）。`PROMPT_BUDGETS` 由 18→20 键：新增 `guidancePtcFallback=1869`（guidancePtc 1828 + `hostProgressNotice({}, false)` 41）与 `guidancePtcNative=1883`（1828 + 55）；`progress` 上限 150→65、`progressSilent` 165→81；原 18 键中其余 16 键上限不变。`lib/index.js` 删除死常量 `COMPACT_HEADER` 导出。
- CI 新检查（`tools/ci/check.mjs` 的 `exportedNames` / `findDuplicateExports` / `exportScanSelfTest`）：词法扫描 `lib/*.js` 顶层导出，覆盖多变量声明、对象/数组解构、函数/类/生成器、本地导出列表与 `as` 别名、`default`、`export * as ns` 与 `as` 重命名转出；忽略注释、字符串、模板、正则、属性名与 `export * from` 无名转发，同名同义转发重导出与 import 后再导出不误报。同一导出名出现在多个文件即失败并报 `导出名重复: <name> → <files>`；内置 `exportScanSelfTest()` 以 15 条纯字符串样本防回归。check 同时移除了已删除 `COMPACT_HEADER` 的契约引用，persona 仍由 `PERSONA_PREFIX` / `COMPACT_RULES` 逐字比对，`tests/prompt-budget.test.mjs` 继续直接消费 `PROMPT_BUDGETS`。

### 会话级统计与 logger

- 用法（`lib/turn-anchor.js` 导出，`lib/index.js:9` 再导出）：包使用者可从包根入口 `import { workflowGateStats } from 'dsh-workflow-gate'`（`package.json` 的 `exports["."]` 指向 `./lib/index.js`）；仓内/宿主源码也可相对导入 `./lib/turn-anchor.js`，但 `exports` 只列 `.`、`./client`、`./locale/*.json` 与 `./package.json`，不暴露源码子路径，包外消费者应走包根入口。`workflowGateStats(sessionId)` 按原始 session key 返回该会话冻结计数快照，未命中返回 `undefined`；无参 `workflowGateStats()` 返回冻结对象，键为 `String(sessionKey)`、值为每会话冻结快照。每层都是新拷贝，修改返回值不会改内部累计，也没有重置/写接口。
- counts 语义：`turnCount` 是 step 1 分配并发起投递的新轮规则锚数（同轮重试且尾部已有规则锚不重复计），不是 assistant 消息数或工具步数；`openingAuditCount` 是 issues 非空的开工复述被审计次数（含 turn-stopping 与 pre-step 静默审计），`openingIssueCount` 是这些审计的 issues 条数合计；`openingRepairCount` / `finalRepairCount` 是分别通过每轮预算并发起开工 / 最终格式修正回注（调用 `agent.steer`）的次数（每轮上限 1 / 2，超预算不计；计数不校验宿主投递结果）；`delegationRecheckCount`（0.4.0 起）是发起委派复查锚的次数（同一步去重、不重复计）；`progressAnchorCount` 是发起进度锚的次数。
- 生命周期：`sessionStats` 按 session key 保存于宿主进程内存；它是普通 `Map`（`lib/turn-anchor.js:132`），不参与 `MAX_STATE_KEYS` 的 200 键淘汰（`MAX_STATE_KEYS=200` 只用于每轮 state 的 `setBounded`），只增不淘汰。`turn/end` 清理 `turns`、修正预算、去重与审计待合并等本轮 Map，但不清 `sessionStats`，累计跨轮只增（直到进程/插件生命周期结束）。无参数调用返回全部会话键的快照（无上限）。
- 日志：每次 `turn/end`（所有 reason）清理本轮状态后，只在 `sessionStats.has(key)`（已有统计对象）时经宿主 logger 记录（未知会话不建对象、不记日志）：优先 `ctx.logger.info`，不可用时回退 `ctx.get('logger')`；调用为 `logger.info('[workflow-gate] stats', JSON.stringify(snapshot))`，本地日志呈现为 `[workflow-gate] stats {"turnCount":…}`。无 logger、logger 抛错或异常均被捕获，不影响会话；不做网络上报。
- 收益口径：提速与完成度收益目前没有 A/B 或对照实验数据；本轮只落统计采集层（轮次锚数、问题开工审计、预算内发起的格式修正次数）供后续纵向对比，不把计数本身当性能或完成率提升的证据。

## Deep PTC 适配与设置开关

- workflow-gate 的宿主行在顶层全局注册，选择 `deep-ptc` 会话仍会收到提示摘要、每轮规则锚与 `turn-stopping`；它自带的 preset 是独立的「三段式工作流门面」，不等于 Deep PTC。
- `lib/ptc.js` 导出宿主 `Config`（`@deepseek-ai/schemastery` 可选 peer）：`deepPtcAdaptation` 默认 `true`、声明 `.volatile()` 热更新。`deepPtcAdaptationEnabled()` 读字段；`sessionPreset()` 先问 `agentPresets.presetForSession(session)`，无结果再读 `session.preset` 与 `session.header.agentPreset`；`isDeepPtcSession()` 只命中 `deep-ptc`（含 `deep-ptc:*`），`isPtcSession()` 命中 `deep-ptc` 或 0.4.1 默认 Agent Mode 的 `ptc`（含 `ptc:*`）。适配启用条件是 `isPtcSession()`，而 `deep-ptc` 专属的授权块仍只认 `isDeepPtcSession()`。
- 开关开启且当前会话是 `deep-ptc` 或 `ptc`（0.4.1 默认 Agent Mode）时：提示摘要换用 PTC 专用进度口径并追加 `PTC_ADAPTATION_RULE`；每轮规则锚也追加同一约束：唯一直接入口是 `run_code`，四件套后的首个 tool call 就是它，程序内先 `await tools.todo_write(...)`，其他用 `tools.*`；`turn-anchor` 保留 step 1 规则锚与最终答复门禁，step≥2 查当前 agent 的原生进度注册：有则交给 Deep PTC 原生提醒，无则回退本插件内置进度锚（委派复查锚独立于进度锚，按 §3 步点（前 18 步每 6 步、之后每 30 步；2026-12-27 对码）照投）；复述泄漏的续轮文案要求直接发真实的 `run_code`。
- DSH 0.4.1-alpha.1 预设适配（2026-12-31）：0.4.1 把默认 Agent Mode 换成内置 `ptc` 预设，并新增按 preset 挂载的原生 Computer use 与 preset 选择 API。为让本插件在新默认会话上继续生效：`cordis.patch.yml` 的 `workflow-gate` preset 显式挂 `tool-cua`（`@deepseek-ai/dsh-tool-cua`，`config.exposedTool: cua_run_code`）；`lib/ptc.js` 增加 `PTC_PRESET` 与 `isPtcSession()`，`lib/index.js` 的 guidance、运行时技能与 `turn-anchor` 进度接管改按 `isPtcSession()` 判断，`deep-ptc` 专属授权段仍按 `isDeepPtcSession()`；`PTC_ADAPTATION_RULE` 中「Deep PTC persona 为辅」改为「宿主 PTC persona 为辅」（`ptc` 会话用宿主内置 PTC persona）；`engines.dsh` 提为 `>=0.4.1-alpha.1 <0.5.0-0`。`tests/ptc-adaptation.test.mjs` 新增内置 `ptc` 预设用例（含 `ptc:plan`、`ptc-plan` 非匹配、`standard`/`minimal` 不误判、原生进度接管与回退两条路径）；`node tools/ci/check.mjs` 95/95 通过。
- DSH 0.4.0-rc.1 进度探测适配（2026-12-27）：`lib/index.js` 的 `hasNativeProgressReminder(ctx, agent)` 不再用无参 `admission.stateOf()`（0.4 的 `stateOf(session)` 只看已提交投影，assembly 前不存在且非注册态），改为读 `systemPrompt.layers.global` 与 `layers.chainLayers(agent)`，逐层检查 `sections.get('behavior:progress-updates')` 是否有未 dispose 的活跃注册。systemPrompt 普通 section 文本回调通过 `context.agent` 传当前 agent，`agent/pre-step` 也把同一 agent 传给 `options.hasNativeProgress(agent)`；只认当前 agent/preset 链可见的注册，其他预设或仅残留在 admission 投影里的旧节不算。`systemPrompt.layers` 是 0.4.0-rc.1 的内部结构（该版本公开 API 没有“某节是否注册”的查询，且 text 回调内不能递归调用 `assemble`）；探测在 try/catch 中返回 false，结构不符时安全回退内置进度锚。
- 预设主从（2026-12-16）：Deep PTC 适配开启且当前会话是 `deep-ptc` 时，`lib/index.js` 的 `workflowAuthorityFor({ deepPtc: true })` 在 order 10250 的授权段里只追加 `DEEP_PTC_PRIMARY_TEXT`（用户判断权与口令已于 2026-12-17 归位宿主 USER.md，插件不再给 `AUTHORITY_TEXT`）：workflow-gate 的流程、格式、判断权与委派规则为主，Deep PTC 的 persona 与工具说明为辅；Deep PTC 的 `run_code`/todo/skills/子代理/present/执行环境能力与不冲突纪律继续适用。明确让位的通用默认包括 `Plan by expected size` 的「>20 分钟先给计划并等批准」、`Understand what the user really wants` 的「不确定就问/早问/列选项/指令冲突先问谁赢」以及动手前先征求批准的建议；显式 `/plan` 仍按 plan mode，提问卡/确认卡只用于四类例外（偏好、不可逆、缺密钥、watchdog/常驻重启），已授权范围不重问。`lib/anchor-text.js` 的 `PTC_ADAPTATION_RULE` 同步加一句「workflow-gate 规则为主、宿主 PTC persona 为辅，冲突以 workflow-gate 与 USER.md 为准，显式 /plan 除外」，随 guidance 与每轮规则锚进入 `deep-ptc` 与 `ptc` 会话。非 `deep-ptc` 与关闭适配时不追加 `DEEP_PTC_PRIMARY_TEXT`（用户判断权与口令由宿主 USER.md 承载，插件不注入）。`tests/ptc-adaptation.test.mjs` 新增主从/作用域/关闭适配回归；实测 guidancePtc 1739→1821（上限 1830）、anchorPtc 1318→1400（1410）、ptcRule 171→253（260），预算同步上调；CI 48 项全过。
- 同一开关控制全局 `skills` 运行时注册 `workflow-gate`（`source: runtime`，内容读自 `skills/workflow-gate/SKILL.md`），监听 `loader/volatile-update` 动态注册/撤销。Deep PTC 因而能在目录发现并加载完整规则；workflow-gate preset 原有的 scoped `skill-filesystem` 继续保留，按作用域覆盖。关闭时撤销全局注册并回退普通提示、进度锚与通用续轮文案；非 `deep-ptc` 会话不受影响。
- Web 设置页在 `client.js`：`ctx.locale` 注册中英文字典，`ctx.configForms.get('workflow-gate')` 订阅配置，`whileServed` 时通过 `settings.section` 注册「三段式工作流」页；开关用 `form.mutate([{op: 'set', path: ['deepPtcAdaptation'], value}], revision)` 原子保存，由宿主写 profile，插件不自行改 `cordis.patch.yml`；插件行在 Plugins 页可打开同一配置。

完整的表模板、阈值和收尾格式只在 `skills/workflow-gate/SKILL.md` 定义；`lib/index.js` 的 guidance、`lib/anchor-text.js` 的规则锚与 `cordis.patch.yml` 的 persona 为近位约束保留共享短句/字面量（有意重复，按 `RULES_INVARIANTS` 对账），其余只给摘要和指向。`lib/format-guards.js` 的 `finalFormatIssues` 只校验可见结构（一级标题、`>` 横幅、横幅后的独立 `---`、结论正文；本轮有工具调用时再按标题顺序校验 G5 骨架，并要求除首个区块外每个区段标题前最近的非空行是独立一行 `---`），修正提示给出带分隔线的可照抄骨架，不评判证据真假或语义正确性。

## 完成语义闭环（2026-12-18）

- 正本在 `skills/workflow-gate/SKILL.md` §5：写最终答复前对一遍——把「做完的标志」与用户本轮原话逐条比对验证证据，每条结论/改动须有本轮回读或命令撑住；有缺口就补做或标 `[待补: …]`，不把未验证写成已完成。长任务触发压缩后开工表与原请求会被折进摘要：交付前按记忆指针复核（`正本 X【N】` 类指针会漂，grep 确认所指文件/行号），证据不足的指针不写进结论。
- 定位：这是补「过程合规已饱和、语义闭环是缺口」——G1–G5 与格式门禁管「过程长得对不对」，本规则管「用户这次要的事是不是真做完了」。方向 2「取证事实卡」经复核已在 §3/GUIDANCE 落地，不重复；方向 3 委派步数兜底已覆盖；方向 4 改注入架构风险收益不划算，写取舍不落地。只是提示词级自检，门禁不判语义真假。
- 规则锚（`lib/anchor-text.js`）、GUIDANCE（`lib/index.js`）各补同义短句「交付前对账：做完的标志逐条比对原请求与验证证据，缺口标 [待补]，压缩后复核记忆指针」，共用 needle「交付前对账/做完的标志/记忆指针」；persona 因预算极小不动。tests/anchor-text.test.mjs 新增回归测试与 RULES_INVARIANTS 一条（persona=null）。
- 验证（2026-12-18 历史记录）：当时 `node tools/ci/check.mjs` exit 0；该日预算与测试计数已被后续版本取代，当前值以 `PROMPT_BUDGETS` 与 `node tools/ci/check.mjs` 实测为准（2026-12-27：94/94）。

## 「边界/未验证」口径

- 语义正本在 `skills/workflow-gate/SKILL.md` §5：只答「本轮『结论与改动』里哪些话还没被本轮『验证证据』撑住」。每条 = 没验证的点 + 原因 + 会影响什么，并能指回本轮某条结论或改动；全有证据写 `无`。
- 只收四类：做了但只读了代码/文档没执行、只测了部分路径/分支/平台/样本、环境或权限不允许实测、沿用旧证据本轮没重跑。
- 不写：泛泛的项目局限、后续建议、可选优化、不敢动/没顺手做的事、验证证据里已贴出的失败、本轮没做但该做的事（归 `[待补: …]`）。
- 规则锚、GUIDANCE、完整修正骨架占位提示各带一句同义短定义；`finalFormatIssues` 只校验该区块标题存在与位置，不判语义（语义仍靠提示词自检）。

## 最终答复槽位轻定义

- 正本在 `skills/workflow-gate/SKILL.md` §5：`# 标题` 写话题（如「缓存清理」）、别把结论搬上来（通常短于横幅），`> 横幅` 写最想让人知道的那一句结论（别写成「时间 · 技能名 · 轮次」这类流水），`## 结论与改动`=交付物本身（改了什么/答案是什么），`## 验证证据`=撑住结论的实测（本轮真跑过的命令/回读、exit code、关键输出、通过/失败数），`## 过程`=主线怎么走到的（关键步骤、决定与取舍，从简，不复述结论），轻任务 `## 结论` 同结论与改动。只是轻提醒，不设字数门槛，门禁不校验语义。
- 规则锚、GUIDANCE 各带一句同义短句，完整修正骨架「过程」占位带同义提示；`finalFormatIssues` 不变。

## 开工复述锁模板（2026-12-25）

- 背景：AI 有时不照模板复述、自己发散出一套自定义标题/字段，还把开工复述写成方案说明，耗时且不可控。原 `openingFormatIssues` 只验 `#` 开头、`>` 横幅、独立 `---`、两列五项表格结构，标题/横幅语义与五项值语义全靠文案，自创二级标题和「背景/方案/步骤」等自创字段均能通过。
- 落地：四面统一「开工复述锁模板：# 话题（≤20 字）→ > 横幅 → 空行 → 独立 --- → 空行 → 两列五项竖排表、表后零正文；不自创字段/章节、不写开场白，只照抄模板并填值」；`lib/format-guards.js` 的 `openingFormatIssues`（`lib/turn-anchor.js` 转出并调用）新增首行 `#` 标题、次行 `>` 横幅、禁自创二级标题/章节、禁「背景/目标/方案/步骤/计划/范围/现状/问题/措施/风险/验收标准/实现思路/执行步骤/注意事项/说明」自创字段的拦截，且保留原有五项按序、非空、委派格语义与表后零正文校验。
- 验证：tests/turn-anchor-guard.test.mjs 新增「opening restatement rejects self-invented headers and custom table labels」；tests/anchor-text.test.mjs 与 RULES_INVARIANTS 同步锁模板字面。

## 开工复述槽位轻定义

- 正本在 `skills/workflow-gate/SKILL.md` §1：`# 标题` 写本轮话题、别把做法/结论搬上来（通常比横幅短），`> 横幅` 写这一轮要办成什么（要交的活或要解决的问题，不是结果；也别写成「时间 · 技能名 · 轮次」这类流水）；开工表五格沿用 §1 的字段说明（做完的标志/最大假设/技能/取证/委派）。只是轻提醒，不设字数门槛；开工表结构门禁不变。
- 规则锚与 GUIDANCE 各带一句同义短句；§5 的『开工复述的标题、横幅同此分工』改为『开工复述见 §1』（开工横幅写预期，不写已发生的主结论）。

## 委派判断后置修补（2026-12-16）

- 背景：上一轮判断指出，委派规则只在每轮 step 1 规则锚与静态提示里最密；Deep PTC 适配下 `turn-anchor` 在 step≥2 直接返回进度锚（交给原生），开局之后再无委派提醒。开工表格式校验 `openingFormatIssues` 只验五项非空，`委派` 格写「先看主线再考虑/待定」也能过，等于把「已填格」伪装成「已判断」；又没有重开/复查点，忘了复查时其余门禁全绿。开工复述只发一次是保留约束。
- 开工表语义校验：`lib/format-guards.js` 的 `delegationCellIssue()`（`lib/turn-anchor.js` 转出并调用）要求 `委派` 格以 `派：`/`不派：` 开头、冒号后非空，且 `派` 后是首个子任务、`不派` 后是原因+对象；不含「待定/未定/先看主线再考虑/稍后再定」等挂起措辞（去除外围反引号后判断）。不合规与空值/横排等一起进入既有 `opening-format` 回注链路（turn-stopping 与 pre-step 共享每轮最多 1 次），不是新增硬失败；`不派` 只约束开工时结论，不封死中后段改派。
- 委派复查锚：`lib/anchor-text.js` 新增 `delegationRecheckText(step)` 与步点 `delegationRecheckDue(step)`（`DELEGATION_RECHECK_FIRST=3`、`DELEGATION_RECHECK_EVERY=3`，即第 3、6、9… 步）；`installTurnAnchor` 在 `agent/pre-step` 投递一条 `source.kind='plugin:workflow-gate:delegation-recheck'` 的内部通知，文案要求按已拿到的事实回看：出现真正独立可验收/可并行或值得独立审查的分片且未派→当步就派（同条 `todo_write` 补派发/验收项、列分工、立即发；已派不重派），并顺带复核开工表「最大假设」是否仍成立；没有→照常写进度句继续、不硬凑、不用回复本锚。PTC 下也投（进度锚仍由原生提醒接管）；`isInternalNotice` 纳入该 kind，静默计数、开工缺口与待修正判断都跳过它；同一轮同一步去重，`turn/end` 清理状态。
- 实机复验修正（2026-12-16）：重启后第 3 步仍未见复查锚。读运行中的 DSH `agent-loop` 源码确认 `agent/pre-step` payload 的 `messages` 只是本步 inbox 领取的新消息（默认 enter 再附 runtime context），不是整段历史；工具续轮时 `claimed` 通常为空。旧 `insertAfterBase` 用 `base.includes(...)` 找锚点，base 为空时永远找不到并直接返回 decision，导致所有 step≥2 注入（委派复查锚、进度锚、开工修正回注）静默丢失。修复：base 非空时按引用/id/内容对应项后插入；base 为空或找不到对应项时插到最前（下一条 pre-step 消息）。补两项回归：空 claimed base 下 PTC 第 3 步复查锚与标准第 2 步进度锚都仍在；下游克隆 message 对象仍能定位。
- 不变量：复查**不重发开工复述、不改写开工表**，开工复述仍只发一次；中段改派直接在当步执行并留 todo/分工。规则正本 `skills/workflow-gate/SKILL.md` §1/§3/§4、GUIDANCE（`lib/index.js`）、规则锚（`lib/anchor-text.js`）、README 与测试同步。
- 验证（2026-12-16）：`node tools/ci/check.mjs` exit 0，50/50 通过（新增 7 项：委派复查文案与步点、委派格语义拒绝与回注、PTC 第 3/6/9 步投递+同轮同步去重+不算进度锚、标准会话同样投递且规则锚每轮仅一次、收尾格式修正待回期间不投并在答复后恢复；空 claimed base 下复查锚/进度锚仍插入、下游克隆消息仍能定位）。提示面实测：guidance Std/Ptc 1546/1739、规则锚 Std/Ptc/上轮 1146/1318/1185、SKILL body/raw 5450/5535、委派复查锚 178；`tests/prompt-budget.test.mjs` 上限按实测上调（记于 CHANGELOG）。
- 边界：仍是提示词级自检——插件不能读取模型是否真的复查、是否收到过子代理结果，也不按「本轮已派过」自动停投；只靠文案（已派不重派）+ 一事一主约束，未做行为对照实验。

## 委派复查锚衰减（2026-12-17；2026-12-25 调至 18/20 步；2026-12-26 再调至 每 6 步 / 每 30 步）

- 背景：上一版 `delegationRecheckDue` 固定每 3 步投到任意大步骤；第 171 步仍每 3 步等频提醒，边际价值接近零，还制造习惯性忽略。用户确认「你去修改即可」：把提醒随步数衰减、留低频兜底。
- 步点（`lib/anchor-text.js`）：2026-12-17 定为 `DELEGATION_RECHECK_DENSE_UNTIL=30`、`DELEGATION_RECHECK_SPARSE_EVERY=15`；2026-12-25 按用户反馈「提醒过密、委派偏少」收紧为 `DELEGATION_RECHECK_DENSE_UNTIL=18`、`DELEGATION_RECHECK_SPARSE_EVERY=20`：前 18 步每 3 步（3、6、…、18，完整版），第 19 步起只在第 38、58、78… 步投短版（100 步内由 16 次降为 10 次），并在完整版/规则锚/摘要明确「把可拆的只读取证/独立审查分出去加速」。`delegationRecheckText(step)` 在 step>18 时返回短版：保留当步派（同条 todo_write 补派发/验收项、一事一主、已派不重派）、顺带复核最大假设、无则忽略、不硬凑、不重发开工复述与开工表；不再复述完整背景。投递 kind、内部通知判定、同轮同一步去重、`turn/end` 清理全部不变。
- 2026-12-26（0.4.0 内核优化批次一）：`DELEGATION_RECHECK_EVERY` 3→6、`DELEGATION_RECHECK_SPARSE_EVERY` 20→30；步点为第 3、9、15 步完整版、第 48、78、108… 步短版（100 步内由 10 次降为 5 次）；同批清掉 §3 残留的「2 路以上」阈值措辞，和三处「每 3 步 / 每 20 步」文案一起改到 每 6 步 / 每 30 步；`tests/anchor-text.test.mjs` 与 `tests/turn-anchor-guard.test.mjs` 的步点断言同步，`tests/skill-compact-contract.test.mjs` 的 needle 同步。
- 2026-12-26（0.4.0 批次四，G5 微格式容错）：`lib/format-guards.js` 的 `finalFormatIssues` 允许标题前空白/BOM（trimStart），区块之间只要求上一非空行是独立 `---`、前后空行可有可无；可见模板未改；`tests/final-format.test.mjs` 同步为宽容期望。
- 2026-12-26（0.4.0 批次三，事件式静默窗＋中间态豁免）：`lib/turn-anchor.js` 监听 `session/event` 的 `tool/call` 与 `tool/ptc-dispatch-start`，`data.name` 命中 subagent/subagent_fork/task 时置 `delegationSeen`，下一个到期复查锚被跳过并设 15 步 `delegationSkipUntil` 静默窗（turn/end 清理）。turn-stopping 新增 `hasRunningWork(ctx, agent, session)`：`ctx.agents.list()` 中 status==='running' 且 header.origin==='subagent'、parentSession 为本会话的子代理，或 `ctx.jobs.list(session.id)` 有 running/stopping 时直接 return（中间态不按 G5 逼格式）。`workflowGateStats` 加 `progressAnchorCount`；COMPACT_RULES/`cordis.patch.yml` persona 同步净收益句（persona 365→395）。`tests/turn-anchor-guard.test.mjs` +3 用例。
- 不做「写不派即停投」的状态开关：口头承诺不可验证，开了等于提前解除提醒；新分片也可能在后段才出现。也不按 todo/文件事件补投完整版（pre-step 输入没有稳定的阶段边界信号），只用确定的步数表保底。
- 同步：`skills/workflow-gate/SKILL.md` §3、GUIDANCE 与规则锚（`lib/anchor-text.js`）、README、CHANGELOG；`tests/anchor-text.test.mjs` 覆盖 1..200 的步点表、15 步仍为完整版、48 步短版更短且保留要点、三处规则文案；`tests/turn-anchor-guard.test.mjs` 覆盖第 15/48 步投递与第 6/37/44/46/58 步不投；`tests/prompt-budget.test.mjs` 按实测上调并加短版预算。
- 实测预算（2026-12-17）：guidanceStd 1563、guidancePtc 1838、anchorStd 1163、anchorPtc 1417、anchorPrev 1202、skillRaw 5586、skillBody 5501；`delegationRecheck` 178 未变，新增 `delegationRecheckBrief` 136；步点表断言含第 171 步不投。
- 验证（2026-12-17）：`node tools/ci/check.mjs` exit 0，tests 50 / pass 50 / fail 0，facade、links、docs index、assets、syntax 全过；定向 `node --test tests/anchor-text.test.mjs tests/turn-anchor-guard.test.mjs tests/prompt-budget.test.mjs` 亦 exit 0。

- 可判定证据门禁（2026-12-18 收紧）：`finalFormatIssues(requireSections:true)` 在校验 G5 五区块与独立 `---` 后，再扫「验证证据」区块是否含硬可判定标记：① `exit code N`（带数字）；② 命令+参数（`node tools/x.mjs`、`git commit`、`npm run build` 等，裸工具名不算）；③ 测试数（`N pass`、`N tests`、`N/M`）；④ `路径:行号`。0.3.4 初版把裸「通过/失败/全绿」与「node 这个词」也当标记，空话可蒙混；收紧后这些空话一律回注 `验证证据缺少可判定标记（命令 / exit code / 测试数 或 路径:行号）`，沿用每轮最多 2 次修正；只判证据形状不判真伪——宿主 `session/event` 只有 `tool/call` 无工具输出流，故为纯文本自洽门禁，真实对账仍靠 SKILL §5「交付前对账」。落点 `lib/format-guards.js`（0.3.8 前由 `lib/anchor-text.js` 转出），测试 `tests/final-format.test.mjs`（含空话拦截/硬证据放行/CRLF 边界）。
- 实测预算（2026-12-18，三项优化后）：guidanceStd/Ptc 1549/1824、anchorStd/Ptc/上轮 1148/1402/1187、SKILL raw/body 5627/5542、复查锚 166/130（完整/短版），全部在既有上限内、无上调；净瘦身腾出的空间承载最大假设复核句。

## 用户判断权与口令授权（2026-12-16 建立，2026-12-17 剥离个人声明）

- 背景：`deep-ptc` preset persona suffix 排在 order 10200，其中「>20 分钟先给计划并等批准」「不确定先问」「列选项」等通用默认与用户 `USER.md` 里的判断权冲突；旧的 `dsh-purge` postPrompt（10250）覆盖层已退役。只写在指导摘要/锚点（order 160）里会在长 persona 之前被后文压过。
- 宿主提示层：`lib/index.js` 的 `apply()` 在原有摘要段之外注册 `ctx.systemPrompt.section({ name: 'plugin:workflow-gate-authority', order: 10250, text: (scope) => workflowAuthorityFor({ deepPtc: isPtc(scope?.agent?.session) }) })`，cleanup 一并释放。该段现在只为 `deep-ptc` 会话追加 `DEEP_PTC_PRIMARY_TEXT`（workflow-first 主从提示）；用户判断权与口令授权已于 2026-12-17 从插件剥离、归位宿主 `USER.md` 与用户技能正本，插件不再注入个人授权，详见本节「用户判断权与口令授权」。
- 同步面（2026-12-17 剥离后）：`skills/workflow-gate/SKILL.md` §4 自决条、guidance 的 STANDARD/PTC 进度自决句、`lib/anchor-text.js` 的每轮规则锚都改为「判断权与口令遵循 USER.md 与用户技能正本，本插件不重复声明」；authority 段只承载 deep-ptc 主从提示。`tests/ptc-adaptation.test.mjs` 断言 order=10250、非 deep-ptc 时 authority 段为空、锚点含「不重复声明」；`tests/prompt-budget.test.mjs` 按剥离后实测收紧上限。
- 不可逆判据归位（2026-12-18）：四类请示里的「不可逆」此前只有标签、无判据。新增通用判据——仅无备份且无法一句话恢复的破坏才算不可逆；有备份、可重建、本轮产物、缓存/临时文件的清理/删除不请示，原始备份与用户红线不自行删，系统安全/凭据/宿主拒绝仍是硬约束。落地两处：`skills/workflow-gate/SKILL.md` §4 自决条（通用，非 deep-ptc 亦生效）与 `lib/index.js` 的 `DEEP_PTC_PRIMARY_TEXT`（deep-ptc authority 段近位）；guidance/anchor/persona 四副本继续「不重复声明」口径、不动。`tests/ptc-adaptation.test.mjs` 补判据短语断言，`tests/prompt-budget.test.mjs` 按实测上调 SKILL raw 5593→5653、body 5508→5568（各 +60）。
- 2026-12-16 实测：`node tools/ci/check.mjs` → 42 tests, 42 pass, fail 0, exit 0。guidanceStd 1446（上限 1450）、guidancePtc 1617（1620）；anchorStd 1061（1080）、anchorPtc 1233（1255）、anchorPrev 1100（1120）；SKILL raw 5041（5270）、body 4956（5185）。
- 边界：本插件不再声明用户授权，判断权与口令完全交由宿主 `USER.md` 与用户技能正本；不修改宿主审批/沙箱/安全策略，也不读取或注入 `~/.dsh` 文件；本仓不依赖个人路径、不点名具体口令正本。已有会话保留启动时提示/插件版本，需新会话或重载后才看到剥离后的段。

## 提示词分层与精简口径

- 注入面分工：`cordis.patch.yml` 的 persona 只保留角色、开工表底线、进度/确认/收尾格式与技能入口；`lib/index.js` 的 guidance 给规则摘要；`plan-mode.section` 仅在 `/plan` 后注入计划阶段约束；`lib/anchor-text.js` 的规则锚与进度锚做每步近位提醒；`lib/turn-anchor.js` 与 `finalRepairText` 的条件修正文案只在结构不合规时注入。五格分工表字段、阈值、模板与例外只在 SKILL 完整定义。
- 2026-12-15 精简不删门禁：改短句和分号结构，删掉 persona 中与 guidance 重复的五项字段定义、SKILL 内重复的委派执行句与维护口径（由本文承载），Deep PTC runtime 技能只注册去 YAML frontmatter 的正文（与原 filesystem provider 的解析口径一致）。
- 维护约定：完整规则只在 SKILL 定义，但关键短句会在 SKILL、guidance、规则锚与 persona 四处有意重复以贴近注入位置，共享字面量（开工表、最终骨架）也由这四处共用；改任一面须按 `RULES_INVARIANTS`、`tests/skill-compact-contract.test.mjs` 与 `tests/prompt-budget.test.mjs` 对账，不把重复误当零冗余。规则不依赖本机路径、账号、私有脚本或记忆，宿主没有的工具写成提示词级自检而不写成硬要求。改任一注入面后跑 `node tools/ci/check.mjs`，实测字符预算由 `tests/prompt-budget.test.mjs` 守护。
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
- 规则正本（`skills/workflow-gate/SKILL.md` §4）、提示摘要第 4 条、每轮规则锚 `anchorText` 与 persona 紧凑规则都写明「完成即确认」：每完成一个小任务立刻把该项标 `completed` 并推进下一项，禁止攒到最后一次性确认；进度锚自 0.3.8 起不再逐轮追加这句（实测 143→65、静默 159→81），只保留进度句。
- preset 的 `tool-todo` 同时开启宿主过期提醒：`reminder.enabled: true`、`intervalSteps: 4`。未完成清单连续 4 个 assistant 步骤未变化时，宿主在 `agent/pre-step` 注入 `todo-reminder` 提醒对账；任何 `todo_write` 都会把计数清零。提醒是过程兜底，不替代每项完成即确认。

## 进度句插件联动

- **已整合：`dsh-turn-anchor` 1.0.1 的机制** —— `lib/turn-anchor.js` 移植并通用化了它的 `agent/pre-step` 规则锚/后续进度锚、静默轮次计数与 `turn-stopping` 续轮防护，由 `lib/index.js` 的 `apply()` 调用 `installTurnAnchor(ctx)`；不导入 `@deepseek-ai/dsh-llm`，消息用字面量 `{ role: 'user', content, source }` 构造，避免依赖 profile 未安装的包。规则锚要求复述后发出真实 tool call，并明确禁止把 `run_code` 贴成正文代码块；若首条仍只输出复述正文（即使末尾误贴 JSON 围栏），`turn-stopping` 续轮会说明正文 JSON 未执行，并要求下一步直接发起真实调用。
- **最终答复门禁（本仓补充）** —— `turn-stopping` 对末条 assistant 正文跑结构校验：缺一级标题/横幅/分隔线/结论正文即 `steer` 回注修正并续轮；记录本轮 `tool/call`，有工具时还要求收尾骨架关键词按序出现，且相邻区块的二级标题前须有独立一行 `---`（缺失时提示对应区块名；标题解析跳过反引号/波浪号围栏代码块，分隔线上下必须留空行）。开工复述在保留续轮链路之外加结构校验：只接受横幅后独立一行 `---`（上下空行、中间无说明文字）之下的 7 行两列五项 Markdown 表（固定表头 `| 项 | 值 |` + 分隔行 `| --- | --- |`，五项按序各占一行，允许值内转义竖线），缺分隔线、横排五列、压成单行、缺项/错列或表上方带「开工表」标题（含 H2-H6 变体）时以独立回注给出唯一模板字面量 `OPENING_REPAIR_TEMPLATE` 要求照抄填值，不要求重发整段复述、不重做已完成工具调用（source kind `plugin:workflow-gate:opening-format`，每轮最多 1 次模板回注，`turn/end` 清零，其后仅静默审计）；最终答复修正消息发出后的下一步跳过进度锚，防进度句顶掉 `#` 标题；同一轮最终答复最多修正 2 次，防止无限续轮。`workflowGateStats` 分别累计这些通过预算并发起的开工/最终修正次数，供会话级观测。
- **`dsh-progress-nudge` 0.3.0（buaaflyaway/dsh-progress-nudge）** —— 仅在连续静默工具轮达到阈值后注入提醒（文档默认 20 轮，阈值可配置），支持配置提示语与语言；但 `package.json` 的 `engines.dsh` 为 `>=0.2.0-rc.2 <0.3.0-0`，与当前 DSH `0.3.0-rc.2` 不匹配（实测 2026-12-15），本仓库暂不接入；上游支持 0.3.x 后可改用它的触发层。
- **`dsh-todo-progress-guard` 1.0.2（D0ubleChess/dsh-todo-progress-guard）** —— MIT，负责 todo 同步与收口提醒，不是进度句插件；可作为可选补充，本仓库未强依赖。
- 分工：整合后提醒频率、静默计数与提示语言由 `workflow-gate` 内置锚点负责，本 skill 只规定句式、位置与禁止事项。若仍启用本地旧 `dsh-turn-anchor` 或兼容版 `dsh-progress-nudge`，请二选一，避免双份提醒。

## 兼容与验证

- 要求 DSH `>=0.4.1-alpha.1 <0.5.0-0`；无第三方运行时依赖（设置 schema 仅用可选宿主 peer `@deepseek-ai/schemastery`），仓库检查用 Node 22+ 执行 `npm run check`。
- 检查覆盖：全部 `.mjs` 与 `.js` 的 `node --check`、跨 `lib/*.js` 导出重名（`tools/ci/check.mjs` 的 `findDuplicateExports()`，并由 `exportScanSelfTest()` 的 15 条纯字符串用例自检）、README 10 节与 80–110 行、绝对链接、相对 Markdown 链接可解析、docs 索引无孤儿、必需文件与资产、`cordis.patch.yml` 关键行、persona/骨架/不可逆判据对齐、本地绝对路径扫描；测试由 `TEST_FILES` 自动发现 `tests/*.test.mjs` 并运行全部，当前 11 个文件 95 项（2026-12-31 实测；PTC 适配用例覆盖 0.4.0-rc.1 分层 mock 的 scope 隔离、disposed 注册与 admission 投影不计数，并新增 0.4.1 内置 ptc 预设用例）。
- 本地 bundle 加载步骤见 README「安装」；卸载时移除 bundle 并新建会话即可。
