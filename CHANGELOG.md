# Changelog

## [Unreleased]

## [0.4.2] - 2026-12-31

- 适配 DSH 0.4.1-alpha.1 默认 Agent Mode 与原生 Computer use（2026-12-31）：DSH 0.4.1-alpha.1 将默认 Agent Mode 切到内置 `ptc` 预设，并把原生 Computer use 改为按 preset 挂载。`cordis.patch.yml` 的 `workflow-gate` 预设增 `tool-cua`（`@deepseek-ai/dsh-tool-cua`，`config.exposedTool: cua_run_code`）以恢复自定义预设的 cua 能力；`lib/ptc.js` 新增 `PTC_PRESET`、`sessionPreset()`、`matchesPreset()`、`isPtcSession()`，`isDeepPtcSession()` 只认 `deep-ptc`（含 `deep-ptc:*`），`isPtcSession()` 同时认 0.4.1 默认的 `ptc`（含 `ptc:*`）。`lib/index.js` 的 guidance、运行时技能与 `turn-anchor` 进度接管改用 `isPtcSession()`，`deep-ptc` 专属授权段仍只按 `isDeepPtcSession()` 判定；`PTC_ADAPTATION_RULE` 中「Deep PTC persona 为辅」改为「宿主 PTC persona 为辅」；`package.json` 的 `engines.dsh` 提为 `>=0.4.1-alpha.1 <0.5.0-0`。`tests/ptc-adaptation.test.mjs` 新增内置 `ptc` 预设用例（`ptc:plan` 匹配、`ptc-plan`/`standard`/`minimal` 不误判、原生进度接管与回退两条路径）；`lib/anchor-text.js` 的 `PROMPT_BUDGETS` 按 SKILL 变更上调 `skillRaw` 5614→5711、`skillBody` 5529→5626（+97），`tools/ci/check.mjs` 的 engines 断言与 patch 契约同步。`node tools/ci/check.mjs` exit 0，95/95 通过。

## [0.4.1] - 2026-12-27

- 适配 DSH 0.4.0-rc.1 的原生进度提醒探测（2026-12-27）：`lib/index.js` 的 `hasNativeProgressReminder(ctx, agent)` 不再用无参 `admission.stateOf()`（0.4 的 `stateOf(session)` 只读已提交投影、不在注册态），改为读 `systemPrompt.layers.global` 与 `layers.chainLayers(agent)` 中活跃的 `behavior:progress-updates` 注册；section 文本回调与 `agent/pre-step` 都把当前 agent 传给探测函数，deep-ptc 预设挂载的原生进度提醒现在能正确接管，不再同时追加内置进度锚。`tests/ptc-adaptation.test.mjs` 改为 0.4.0-rc.1 分层 mock，覆盖当前预设 scope 生效、其他预设/已 disposed 注册/仅 admission 投影不误判且不调用 `admission.stateOf()`；README 与 docs/DETAIL 同步。`node tools/ci/check.mjs` exit 0，94/94 通过。

- 内核纯内部性能优化（2026-12-26）：`lib/index.js` 将两套 guidance 与 PTC 宿主进度两种组合预构建，systemPrompt 每次只做一次 PTC 判定后返回常量；`lib/anchor-text.js` 预构建标准/PTC 静态规则锚正文，运行时只拼轮次头与可选注记；`lib/format-guards.js` 的 `openingFormatIssues` 复用规范化后的行与已解析表格单元格，不再重复 replace/split/tableCells；`lib/turn-anchor.js` 在单次 pre-step 内按消息数组引用复用待修正扫描，委派锚插入新数组后仍会重算。逐字对照改前 82 个样本输出全部一致，用户可见规则锚、开工表、进度句、G5 文本与 todo 行为未改；测试维持同一批场景并新增内容稳定与 CRLF 等价断言，共 94 项。微基准（本机 Node，改前→改后中位）：PTC guidance+回退提醒 324.1→10.6 ns，标准 guidance 260.7→13.1 ns，PTC 规则锚+prevNote 389.2→17.1 ns，标准规则锚 332.3→18.7 ns；草案开工格式检查约 9.3→4.3 µs。`node tools/ci/check.mjs` exit 0。

## [0.4.0] - 2026-12-26

- Release 自动同步插件市场（2026-12-26）：新增 `.github/workflows/release-market-sync.yml` 与 `tools/release/market-sync.mjs`；正式 Release 会校验标签与包清单、生成固定名称 `dsh-workflow-gate.tgz` 并上传，配置 `MARKET_SYNC_TOKEN` 后自动更新 `awesome-dsh-plugin` 目录条目 fork 并创建或刷新 PR。目录条目只需增加一行 `tarball`，后续 Release 沿用 latest 资产即可自动更新。
- 委派复查锚再降频 + 阈值措辞清理（2026-12-26，内核优化批次一）：`lib/anchor-text.js` 的 `DELEGATION_RECHECK_EVERY` 3→6、`DELEGATION_RECHECK_SPARSE_EVERY` 20→30（前 18 步为第 3、9、15 步完整版，之后第 48、78、108… 步短版；100 步内由 10 次降为 5 次），GUIDANCE（`lib/index.js`）、规则锚、`skills/workflow-gate/SKILL.md`、README 与 DETAIL 文字同步；删掉 SKILL §3 残留的「2 路以上」阈值说法，与「不设默认或数量阈值」一致；可见的开工复述模板、G5 四段骨架、进度句字面未改。测试 `tests/anchor-text.test.mjs`、`tests/turn-anchor-guard.test.mjs`、`tests/skill-compact-contract.test.mjs` 的步点断言同步；`node tools/ci/check.mjs` exit 0，86 tests / 86 pass / 0 fail。
- 净收益委派门槛 + 委派复查锚计数（2026-12-26，内核优化批次二）：`skills/workflow-gate/SKILL.md` §3 增「先估净收益——预估并行省下的时间要大于写任务书＋主线验收的成本才派」；`lib/anchor-text.js:13-16` 把 `skillRaw`/`skillBody` 预算 5580→5614 / 5495→5529（+34）并注明理由；同句亦进 `lib/index.js:17` 的 G4 guidance（guidanceStd 1561→1593、guidancePtc 1828→1860、guidancePtcFallback 1869→1901、guidancePtcNative 1883→1915）与 `lib/anchor-text.js:42` 规则锚（anchorStd 1295→1327、anchorPtc 1563→1595、anchorPrev 1334→1366）。`workflowGateStats` 新增 `delegationRecheckCount`（每次发起委派复查锚 +1，同一步去重不重复计），`lib/turn-anchor.js:114,419` 接线；`tests/gate-stats.test.mjs` 的 12 处快照同步并新增计数用例；README/DETAIL 计数语义同步。
- G5 微格式容错（2026-12-26，内核优化批次四）：`lib/format-guards.js` 的 `finalFormatIssues` 用 `trimStart` + 去 BOM，标题前有空白不再判首字符错；区块间 `---` 只要求上一非空行是独立 `---`，前后空行可有可无；可见 G5 模板（# 标题/横幅/四段/---）未改。`tests/final-format.test.mjs` 4 条期望改宽容并加 BOM 断言。
- 事件式委派静默窗 + 中间态豁免 + 计数/ persona 补齐（2026-12-26，内核优化批次三）：`lib/turn-anchor.js` 监听 `session/event` 的 `tool/call` 与 `tool/ptc-dispatch-start`，`data.name` 命中 subagent/subagent_fork/task 时置 `delegationSeen`，下一个到期复查锚被跳过并设 15 步 `delegationSkipUntil` 静默窗（turn/end 清理）；turn-stopping 新增 `hasRunningWork(ctx, agent, session)`（`ctx.agents.list()` 中 status==='running' 且 header.origin==='subagent'、parentSession 为本会话的子代理，或 `ctx.jobs.list(session.id)` 有 running/stopping 时 return，中间态不按 G5 逼格式）；`workflowGateStats` 加 `progressAnchorCount`；`COMPACT_RULES` / `cordis.patch.yml` persona 同步净收益句（persona 365→395）。`tests/turn-anchor-guard.test.mjs` +3 用例，`tests/gate-stats.test.mjs` 快照补 progressAnchorCount；当时 92 项测试。

> **0.4.0 行号校注（2026-12-31）**：上文源码行号是 0.4.0 发布时的位置；0.4.1（含 f9d07bf 等）之后现 HEAD 实测：`PROMPT_BUDGETS` 在 `lib/anchor-text.js:12-16`（`skillRaw`/`skillBody` 在 :16）、规则锚 `anchorText` 在 `lib/anchor-text.js:56`、`delegationRecheckCount` 在 `lib/turn-anchor.js:140` 定义与 `:467` 递增；`lib/index.js:9` 与 `:17` 未变。条目原文保留作历史记录。

## [0.3.8] - 2026-12-26

- 会话级门禁统计与本地日志（2026-12-26）：`lib/turn-anchor.js` 新增导出 `workflowGateStats(sessionId)`，并由 `lib/index.js:9` 再导出到包根入口（`package.json` 的 `exports["."]` 指向 `./lib/index.js`，可 `import { workflowGateStats } from 'dsh-workflow-gate'`；package exports 不暴露源码子路径，仓内仍可相对导入），返回冻结副本；counters 为 `turnCount`（已分配的新轮锚数）、`openingAuditCount` / `openingIssueCount`（问题开工复述审计次数 / issues 条数合计）、`openingRepairCount` / `finalRepairCount`（分别通过每轮预算并发起开工 / 最终格式修正回注的次数；超预算不计，不保证宿主投递结果）。累计按 session key 保存于宿主进程内存（`sessionStats` 最多 200 键，FIFO 淘汰），`turn/end` 只清本轮去重与修正预算、不清累计；每次 `turn/end` 改用 `ctx.logger.info`（无 `ctx.logger.info` 时回退 `ctx.get('logger')`）记录 `[workflow-gate] stats` + 计数 JSON，无外传。
- 修复 `turns` 作用域与续轮兜底（2026-12-26）：`turns` 从 `installTurnAnchor` 局部提升为共享 Map，`applyTurnStopGuard` 的 `agent/turn-stopping` 可使用已记录的轮次兜底，`turn/end` 在 `reason.kind === 'completed'` 且未 steer 时可补发自动续轮；`turn/end` 清理本轮状态后保留统计并记日志。修复记录与服务端统计测试见 `tests/turn-anchor-guard.test.mjs`、`tests/gate-stats.test.mjs`。
- 去重与瘦身（2026-12-26）：`lib/anchor-text.js` 删除与 `lib/format-guards.js` 重复的 `finalFormatIssues` / `finalRepairText`（该文件 203→73 行）；`progressText` 去掉与每轮规则锚重复的 `TODO_CONFIRM_RULE`，实测 `progress` 143→65、`progressSilent` 159→81（各 -78）。`lib/index.js` 删除已死的 `COMPACT_HEADER` 导出；`tools/ci/check.mjs` 移除对应契约引用，新增跨 `lib/*.js` 词法级导出重名扫描（`findDuplicateExports()` 覆盖多声明、解构、别名、`default`、`export * as` 与重命名转出，忽略注释/字符串/模板/正则/属性名与无名 `export *` 转发；`exportScanSelfTest()` 内置 15 条纯字符串自测；重复即 `导出名重复: <name> → <files>` 失败），测试改从 `lib/format-guards.js` 导入守卫。
- 预算基线与新增键（2026-12-26）：`PROMPT_BUDGETS` 18→20 键，收紧 `progress` 150→65、`progressSilent` 165→81；新增 `guidancePtcFallback=1869`（`guidancePtc 1828 + hostProgressNotice(..., false) 41`）与 `guidancePtcNative=1883`（`1828 + 55`）。其余实测/上限不变：`guidanceStd 1561/1561`、`guidancePtc 1828/1828`、`persona 365/365`、`planMode 1444/1444`、`anchorStd 1295/1295`、`anchorPtc 1563/1563`、`anchorPrev 1334/1334`、`todo 77/77`、`ptcRule 260/260`、`repairLight 166/170`、`repairFull 375/385`、`skillRaw 5580/5580`、`skillBody 5495/5495`、`delegationRecheck 162/170`、`delegationRecheckBrief 129/135`、`authorityPtc 550/560`。
- 文档对账与发布（2026-12-26）：同步 README、docs/DETAIL、两份 HANDOFF、0.3.7 历史说明的 0.3.8 校正、docs/release-notes/0.3.8.md、docs/README.md 索引与版本徽章/package.json；补齐 CONTRIBUTING 的 10 个测试文件 / 81 项说明与 `scripts.test` 的 10 个测试文件，明确包根可导入 `workflowGateStats` 及提速与完成度收益尚无 A/B 数据、当前以会话统计层采集。`node tools/ci/check.mjs` exit 0，`node --test` 81/81 通过。

> **0.3.8 校正（2026-12-26）**：`sessionStats` 实为普通 `Map`——无 200 键上限、无 FIFO 淘汰（`MAX_STATE_KEYS=200` 只用于每轮 state 的 `setBounded`）；`turn/end` 只在 `sessionStats.has(key)` 时记日志，未知会话不建统计对象。上文「最多 200 键，FIFO 淘汰」与「每次 `turn/end` … 记录」两处有误。

## [0.3.7] - 2026-12-26

- 注入文案精简（2026-12-26）：低风险压缩 SKILL 正本（重复门禁说明与冗余句）、planMode 英文冗余、GUIDANCE 与规则锚重复词（规则语义与模板不变）。实测：skillRaw 5893→5580 / skillBody 5808→5495（-313）、planMode 1721→1444（-277）、guidanceStd 1607→1561 / guidancePtc 1874→1828（-46）、anchorStd 1329→1295 / anchorPtc 1597→1563 / anchorPrev 1368→1334（-34），其余面不变；`PROMPT_BUDGETS` 将上述 8 个面上限同步下调到实测值，CI 仍 67/67。

- 维护性优化：清空交接积压候选（2026-12-26）：`lib/format-guards.js` 抽出开工/收尾格式纯逻辑与一次性模板回注，`lib/turn-anchor.js` 仅薄包装导出；`OPENING_FIELDS` 由 `OPENING_TABLE_LITERAL` 派生并补 G2/G4/G5 逐字契约断言（含 `finalRepairText`、`WORKFLOW_GUIDANCE`、`PERSONA_PREFIX` 与复查步点）；修复 `tests/prompt-budget.test.mjs` 的 `planMode` 截断口径并新增 `authorityPtc` 预算与「不可逆」判据对齐门禁；预算核算确认 G2/G4/G5 长段正文运行时化不可行，两份交接候选清单标为历史已清空。

- 维护性优化：规则锚 G5 骨架单一来源（2026-12-25）：`lib/anchor-text.js` 新增 `FULL_FINAL_SKELETON_HEAD`（由 `FINAL_SECTION_TITLES` 派生），`anchorText` 的 G5 行直接消费，并将 `finalFormatIssues` 四段标题-正则配对改为由 `FINAL_SECTION_TITLES.map` 派生；`tests/skill-compact-contract.test.mjs` 与 `tools/ci/check.mjs` 新增骨架源与消费断言。注入文案仅把「结论与改动」后的逐行注记移到骨架末尾（首段逐行 路径:行号 + exit code），顺序与语义不变，预算更省（anchorStd -2、anchorPtc -2）。

- 维护性优化：预算上限与 persona 前缀单一来源（2026-12-25）：`lib/anchor-text.js` 新增 `PROMPT_BUDGETS`、`PERSONA_PREFIX_HEAD` 与 `PERSONA_PREFIX`，`tests/prompt-budget.test.mjs` 与 `tools/ci/check.mjs` 直接消费；`FULL_FINAL_SKELETON` 与 `finalFormatIssues` 的顺序报错统一由 `FINAL_SECTION_TITLES` / `FINAL_SKELETON_LITERAL` 派生；CI 新增预算源断言。只改内部常量与断言，注入文案逐字不变，67/67 通过。

- SKILL 正本↔紧凑摘要逐字契约与最终骨架单一来源（2026-12-25）：`lib/anchor-text.js` 新增 `FINAL_SECTION_TITLES` / `FINAL_SKELETON_LITERAL`，`COMPACT_RULES`、`finalFormatIssues` 顺序提示与 `cordis.patch.yml` persona prefix 共用同一顺序（persona 359→365 字符）；新增 `tests/skill-compact-contract.test.mjs`（G2 模板逐行对账 `OPENING_TABLE_LITERAL`、G5 骨架顺序对账 `FINAL_SECTION_TITLES`、G4 语义契约），CI 自动发现测试文件，67/67 通过。同步 README / docs/DETAIL / prompt-budget 与交接提示词。随后补强 G5 骨架契约覆盖 `COMPACT_HEADER`、persona prefix 与规则锚（原仅覆盖 SKILL / `COMPACT_RULES` / `finalFormatIssues` 三面），CI 仍 67/67。

- 紧凑摘要单一来源与同步门禁（2026-12-25）：`lib/anchor-text.js` 新增 `COMPACT_RULES`（由 `OPENING_TABLE_LITERAL` 与 `TODO_CONFIRM_RULE` 派生）；`lib/index.js` 的 `COMPACT_HEADER` 与 `cordis.patch.yml` persona `prefix` 均由该常量生成，去掉两处手抄的规则与模板重复；`tools/ci/check.mjs` 新增逐字同步断言，改动源常量后 persona 或摘要漂移即失败。注入预算反而收窄：guidanceStd 1689→1607、guidancePtc 1956→1874、persona 359→359，对外规则语义不变。`node tools/ci/check.mjs` exit 0，64/64 通过。

- 开工复述单行化复发修复（2026-12-25）：① `OPENING_TABLE_LITERAL` 统一补齐 Markdown 分隔行 `| --- | --- |`（7 行），四个注入面与 SKILL 模板逐字一致，措辞显式禁止「压成单行、横排五列、省略分隔行」；② `lib/turn-anchor.js` 新增 `openingRepairText()` 与 `turn-stopping` 一次性模板回注（source kind `plugin:workflow-gate:opening-format`），格式错时只回注唯一模板字面量、不要求重发整段复述或重做已完成工具调用，每会话最多一次，其后静默审计；③ 同步 `tests/anchor-text.test.mjs`、`tests/prompt-budget.test.mjs`、`tests/turn-anchor-guard.test.mjs`、README/DETAIL/SKILL 与预算实测（guidanceStd 1689 / guidancePtc 1956 / anchorStd 1326 / anchorPtc 1594 / anchorPrev 1365 / persona 359）。`node tools/ci/check.mjs` exit 0，64/64 通过。

- 稳定性与维护性收敛（2026-12-25）：① 会话状态统一按 `sessionKey` 读写与 `turn/end` 清理，兼容数字 id，避免对象身份变化导致 `turns` 等 Map 永不清理；② 状态上限由「满 200 整表 clear」改为 FIFO 淘汰最旧一条，委派复查 stamp 独立于易清零的 `turns`，不再误伤其他活跃会话；③ 自动续轮通知 `plugin:workflow-gate:turn-stopping` 纳入 `isInternalNotice`，不再污染静默/进度计数；④ 删除已死的 `openingRepairTurns`、`claimOpeningRepair`（历史版 `OPENING_REPAIR_TEMPLATE` 已在前一版移除），`OPENING_TABLE_LITERAL` 仍由锚点与 GUIDANCE 共用；⑤ CI 自动发现 `tests/*.test.mjs` 并核对 `lib/rules-manifest.js`，新增 `tests/validate.test.mjs` 的 SKILL 关键锚点断言与 `tests/state-lifecycle.test.mjs` 的 4 条状态回归；对外规则语义与格式不变。node tools/ci/check.mjs exit 0，64/64 通过。
- 开工复述模板多行竖排锁死（2026-12-25）：修复上一版单行 ` / ` 字面量被模型逐字照抄成横排五列的问题；OPENING_TABLE_LITERAL 改为 6 行真实 Markdown 表格（| 项 | 值 | 与五项各占一行），四个注入面（anchorText、WORKFLOW_GUIDANCE、persona、SKILL）统一携带；tests/anchor-text.test.mjs 断言物理 6 行与四面逐字一致，tests/prompt-budget.test.mjs 按实测上调预算；node tools/ci/check.mjs exit 0，59/59 通过。
- 开工复述重复与后台静默校验（2026-12-25）：`lib/turn-anchor.js` 移除 `opening-format` 可见格式修正回注与重发开工表指令，`turn-stopping`、`agent/pre-step` 与 `turn/end` 对格式异常仅在后台审计，会话统一只收一次「复述后自动续轮」提示；最终答复格式门禁保持不变。`tests/turn-anchor-guard.test.mjs` 同步 58/58 回归；`node tools/ci/check.mjs` exit 0。
- 开工复述锁模板与委派拆分加速（2026-12-25）：① G2 四面统一「# 话题（≤20 字）→ > 横幅 → 空行 → 独立 --- → 空行 → 两列五项竖排表、表后零正文；不自创字段/章节、不写开场白，照抄模板填值」，`lib/turn-anchor.js` 的 `openingFormatIssues` 新增首行 `#`、次行 `>`、禁自创二级标题/章节、禁常见自创字段标签的门禁；② G4 强化「先扫一遍能否拆出 2 路以上独立分片」「把可拆的只读取证/独立审查分出去加速」，委派复查锚由前 30 步每 3 步、之后每 15 步调为前 18 步每 3 步、之后每 20 步（完整版/短版步点 3、6…18、38、58…），100 步内提醒由 16 次降至 10 次；③ 同步四注入面、README/DETAIL、anchor-text/turn-anchor-guard/prompt-budget 测试与 RULES_INVARIANTS，预算按实测上调。实测 guidanceStd 1600 / guidancePtc 1867 / anchorStd ~1284 / anchorPtc ~1552 / persona ~300 / SKILL raw 5836 / delegationRecheck 162 / brief 129；`node tools/ci/check.mjs` exit 0，58/58 通过。
## [0.3.6] - 2026-12-25

### Added

- Deep PTC 0.4 原生进度提醒探测与回退（2026-12-24）：`lib/index.js` 新增 `hasNativeProgressReminder(ctx)` 与 `hostProgressNotice(ctx, native)`，通过 `systemPrompt.getSectionOrder` 与 `admission.stateOf()` 探测宿主是否已注册 `behavior:progress-updates`，统一注入宿主进度提醒接管/回退提示，不再把「二选一」写死；`lib/turn-anchor.js` 的 `installTurnAnchor` 接收 `hasNativeProgress` 回调，仅在原生提醒已装载时跳过内置进度锚，否则回退内置锚；`lib/anchor-text.js` 的 `PTC_ADAPTATION_RULE` 同步改为按探测结果二选一。`tests/ptc-adaptation.test.mjs` 与 `tests/turn-anchor-guard.test.mjs` 增补探测与回退回归用例。

### Changed

- DSH 0.4.0-alpha.1 适配：`package.json` 的 `engines.dsh` 由 `^0.3.0-rc.2` 放宽为 `>=0.3.0-rc.2 <0.5.0-0`，`tools/ci/check.mjs` 与 `README.md` 版本徽章同步；`lib/ptc.js` 的 `isDeepPtcSession` 同时识别精确 `deep-ptc` 与 `deep-ptc:*` 前缀，适配 0.4 多 persona 声明。
- 规则与文档口径同步（2026-12-24/25）：`lib/anchor-text.js` 在 Deep PTC 规则锚补「记忆快照≠证据」；收尾骨架由「结论 + 改动」合并为「结论与改动」，顺序改为「结论与改动 → 验证证据 → 边界/未验证 → 过程」；`lib/turn-anchor.js` 的 `looksLikeOpening` 与 `openingFormatIssues` 校准开工表行识别并要求表后零正文，turn-stopping 改用稳定 `turnKey` 防同轮重复回注；README、docs/DETAIL、AGENTS、CONTRIBUTING 与 `tools/ci/check.mjs` 同步 10 节/README 检查、`.js` 语法检查、本地绝对路径扫描及 7 个测试文件共 58 项口径。

### Fixed

- 收紧可判定证据与路径:行号判据（`lib/anchor-text.js`）：`finalFormatIssues` 的 `路径:行号` 判据改为要求目录或盘符前缀，避免裸词误判；`tests/final-format.test.mjs` 随合并骨架与行号判据更新。
- `node tools/ci/check.mjs` exit 0（58/58）。同步 README/DETAIL/CHANGELOG 与版本落点。

## [0.3.5] - 2026-12-18

### Fixed

- 收紧可判定证据门禁正则（2026-12-18 本轮实测反证）：0.3.4 初版把裸「通过/失败/全绿」「node 这个词」「裸 pass/fail」也当可判定标记，空话可过门禁（独立审计与本轮探针双向确认）。改为只认带数字的 exit code、命令+参数、`N pass/tests/N/M` 测试数、`路径:行号`；空话一律回注。落点 lib/anchor-text.js，tests/final-format.test.mjs 增 2 条断言（空话全拦 / 硬证据全放行），边界探针 23/23 通过（含时间戳/英文散文空话拦截）。`node tools/ci/check.mjs` exit 0（57/57）。同步 README/DETAIL/版本号。
## [0.3.4] - 2026-12-18

### Changed

- 三项完成度/效率优化（2026-12-18）：① 委派复查锚文案瘦身腾预算——完整版 178→166、短版 136→130 字符，净瘦身不下调任何注入面上限；② 最大假设中途复核——复查锚完整版/短版、GUIDANCE（lib/index.js）、SKILL §3 均补「顺带复核开工表最大假设是否仍成立」，把开工表风险预判接入中后段复查点；③ 收尾对账升级为可判定断言——finalFormatIssues 在 requireSections 模式校验「验证证据」区块含可机读标记（命令 / exit code / 测试数 / 路径:行号），空泛「已验证」回注修正，只判形状不判真伪（宿主事件拿不到工具输出流，故为纯文本自洽门禁）。同步 README/DETAIL，tests/final-format.test.mjs 与 turn-anchor-guard/anchor-text 断言随文案更新。实测：guidanceStd/Ptc 1549/1824、锚 Std/Ptc/上轮 1148/1402/1187、SKILL raw/body 5627/5542、复查锚 166/130，全部在既有上限内。`node tools/ci/check.mjs` exit 0。
## [0.3.3] - 2026-12-18

### Added

- 四类请示的「不可逆」判据（2026-12-18）：此前插件只在四类例外里标「不可逆」、无精确判据，个人判断权与授权细化 12-17 已归位宿主 USER.md。本轮把其中可通用的唯一一条——判据——补回插件：仅无备份且无法一句话恢复的破坏才算不可逆；有备份、可重建、本轮产物、缓存/临时文件的清理/删除不请示，原始备份与用户红线不自行删，系统安全/凭据/宿主拒绝仍是硬约束。落地两处：`skills/workflow-gate/SKILL.md` §4 自决条（通用，非 deep-ptc 亦生效）与 `lib/index.js` 的 `DEEP_PTC_PRIMARY_TEXT`（deep-ptc authority 段近位）。guidance/anchor/persona 四副本继续「不重复声明个人授权」口径、不动（四类请示清单本就不在四副本里）。`tests/ptc-adaptation.test.mjs` 补判据短语断言，`tests/prompt-budget.test.mjs` 按实测上调 SKILL raw 5593→5653、body 5508→5568（各 +60）并记注释；README/DETAIL 同步。node tools/ci/check.mjs 全绿（exit 0）。

## [0.3.2] - 2026-12-18

### Changed
- 完成语义闭环：交付前对账 + 压缩后指针复核（2026-12-18）：SKILL §5 新增「交付前对账」规则——写最终答复前把「做完的标志」与用户本轮原话逐条比对验证证据，每条结论/改动须有本轮回读或命令撑住，有缺口补做或标 `[待补: …]`，不把未验证写成已完成；长任务压缩后按记忆指针复核（`正本 X【N】` 类指针会漂，grep 确认所指文件/行号）。规则锚（lib/anchor-text.js）、GUIDANCE（lib/index.js）各补同义短句，共用 needle「交付前对账/做完的标志/记忆指针」；persona 因预算极小不动。tests/anchor-text.test.mjs 新增回归测试与 RULES_INVARIANTS 一条（persona=null）；tests/prompt-budget.test.mjs 按实测上调 SKILL raw 5586→5593、body 5501→5508（各 +7）并记注释。方向 2「事实卡」经复核已落地不重做；方向 3 委派步数兜底已覆盖、方向 4 改注入架构风险收益不划算，均写取舍不落地。node tools/ci/check.mjs 54/54（exit 0）。

## [0.3.1] - 2026-12-17

### Changed
- 子代理校验后修复（2026-12-18）：3 个只读子代理并行校验前几轮全部改动。测试/CI 面全通过；代码面发现 3 处非注入面编号硬编码（index.js skill description「G1–G5 门」、anchor-text.js finalRepairText 两处「G5 模板」），改为从 GATES/GATE_IDS 派生，输出逐字不变；文档面发现 README 徽章 version-0.3.0 滞后于 package.json 0.3.1、DETAIL「阶段 2/3 暂不做」与已完成阶段撞名歧义，均已修正。负向验证（三个子代理各自 G5→G9）一致确认阶段2+阶段3两道网均拦住错号，临时改动全部恢复。CI 53/53。
- 阶段三·编号漂移检测（2026-12-17）：lib/rules-manifest.js 增加 SKILL_GATE_HEADINGS / SKILL_SKILL_FIELD（骨架 + GATES 编号组装，编号仍只源于 GATES）；tests/anchor-text.test.mjs 新增测试从 manifest 编号组装期望标题，断言 SKILL 正本五个门标题与技能字段逐字命中，并反向断言映射编号集合 == GATE_IDS。改编号忘同步 SKILL 即失败——负向验证 G5→G9 已确认触发（缺「## 5. 最终答复与验证门（G9）」），恢复后全绿。补上阶段二只覆盖两注入面、SKILL 手写编号无校验的缺口。anchor-text 测试 13/13，CI 53/53。
- 阶段二·单一规则源（2026-12-17）：新增 lib/rules-manifest.js，把 G1–G5 编号与语义收为唯一来源（GATES / GATE_IDS / plain / tagged）；lib/index.js 提示摘要与 lib/anchor-text.js 每轮规则锚的编号改为从清单引用，不再各自硬编码字面 G 编号。tests/anchor-text.test.mjs 的编号断言与 RULES_INVARIANTS 也改用 GATE_IDS 派生。改造前后四注入面 SHA256 逐字等价（guidanceStd 1494 / guidancePtc 1769 / anchorStd 1105 / anchorPtc 1359 不变），字符预算未动。阶段三·漂移检测留待下一步。
- 注入面恢复 G1–G5 编号可追溯（2026-12-17）：规则摘要（lib/index.js GUIDANCE）第 1 条原只写「分档」漏标 G2，每轮规则锚（lib/anchor-text.js）五段则 G 编号全无，这是看不到 G2 的根因。现摘要第 1 条改为「G2 开工复述/分档」、规则锚五段补 [G2] 分档 / [G1] 技能 / [G3] 取证 / [G4] 委派 / [G5] 收尾；SKILL 正本各门标题本就带编号未改。cordis.patch.yml persona 不带编号（预算余量小，编号归摘要/锚点层）。tests/anchor-text.test.mjs 新增两处注入面 G1–G5 断言；字符实测仍在上限内，prompt-budget.test.mjs 上限不动并记实测。README/DETAIL 同步。
- 四副本收敛阶段 1+4（2026-12-17）：在 tests/anchor-text.test.mjs 新增机器可读清单 RULES_INVARIANTS（每条规则要点 = 一个 id + 四个注入面的命中 needle），一个测试遍历四面对清单做「每条要点在每面都存在」的双向覆盖断言（另断言 persona 被覆盖、每面至少被一条规则约束）。persona 因预算极小仅约束其实际负责的少数要点、其余为 null 跳过。改规则时改清单 + 各面，测试兜底防同步漂移。不改任何注入面文案与字符预算；阶段 2/3（运行时单一源生成 + 构建期漂移检测）因四面格式/宿主各异、预算余量 <40 字符，本轮不做并写取舍。node tools/ci/check.mjs 51/51（新断言计入后 52/52）。
- 用户判断权与口令授权归位宿主 USER.md（2026-12-17）：删除 `lib/index.js` 的 `AUTHORITY_TEXT` 硬编码与 order 10250 段的个人授权声明，该段现在只承载 deep-ptc 会话的 workflow-first 主从提示（`DEEP_PTC_PRIMARY_TEXT`），非 deep-ptc 时为空；`STANDARD/PTC` 进度句、`lib/anchor-text.js` 规则锚、`skills/workflow-gate/SKILL.md` §4 改为「判断权与口令遵循 USER.md 与用户技能正本，本插件不重复声明」。README/DETAIL/CHANGELOG 同步，测试删去 AUTHORITY_TEXT 依赖、夹具标题去具体口令。授权细化语义已补写到本机 USER.md，插件侧不再携带任何个人口令/判断权声明，交付给他用户不会空转或越权暗示。

## [0.3.0] - 2026-12-17

### Changed
- 委派复查锚衰减（2026-12-17）：前 30 步仍每 3 步投完整版，之后改为每 15 步（第 45、60、75… 步）只投短版——`DELEGATION_RECHECK_DENSE_UNTIL=30`、`DELEGATION_RECHECK_SPARSE_EVERY=15`；短版保留当步派（同条 todo_write 补派发/验收项、一事一主、已派不重派）、无则忽略、不硬凑、不重发开工复述与开工表，去掉背景重述。不按「已写不派」停投、不做状态表，步点仍由纯步数决定以保底。SKILL §3、GUIDANCE、规则锚、README/DETAIL、单测同步；预算按实测上调（见 DETAIL），`node tools/ci/check.mjs` 50/50 通过（exit 0）。
- 新增 Deep PTC 预设主从适配（2026-12-16）：Deep PTC 适配开启且会话为 `deep-ptc` 时，order 10250 的授权段在 `AUTHORITY_TEXT` 后追加 `DEEP_PTC_PRIMARY_TEXT`——workflow-gate 的流程、格式、判断权与委派规则为主，Deep PTC 的 persona 与工具说明为辅；保留 `run_code`/todo/skills/子代理/present/执行环境能力与不冲突的工作纪律，明确让位 `Plan by expected size`（>20 分钟先给计划并等批准）、`Understand what the user really wants`（不确定就问/早问/列选项/指令冲突先问谁赢）与动手前先批准等默认；显式 `/plan` 仍按 plan mode；提问卡/确认卡只用于四类例外，已授权范围不重问。`PTC_ADAPTATION_RULE` 同步加主从句（随 guidance 与每轮规则锚）。非 `deep-ptc` 与关闭适配时不追加该段（全局 `AUTHORITY_TEXT` 仍在）。新增回归；预算 guidancePtc 1739→1821（上限 1830）、anchorPtc 1318→1400（1410）、ptcRule 171→253（260），CI 48 项全过。
- 委派判断后置修补（2026-12-16）：开工表 `委派` 格新增语义校验——须当场写 `派：<首个子任务>` 或 `不派：<原因+对象>`，「先看主线再考虑/待定/稍后再定」等挂起值（除反引号后）按开工表格式不合规回注，堵住「填了格=已判断」的假结清；`不派` 只代表开工时结论，不封死中后段改派。新增独立「委派复查锚」（`lib/anchor-text.js` 的 `delegationRecheckText`/`delegationRecheckDue`，第 3、6、9… 步，`source.kind=plugin:workflow-gate:delegation-recheck`，PTC 适配下也投）：按已得事实证明有独立可验收/可并行/值得独立审查且未派的分片就当步派（todo 补派发/验收、分工、已派不重派），没有则照常继续；只唤回委派判断，**不重发开工复述、不改写开工表**（开工复述仍只发一次），中段改派直接在当步执行并留记录。规则正本 §1/§3/§4、GUIDANCE、规则锚、README/DETAIL 与测试同步。
- 将 G4 委派判断交还 AI：删除“有子代理就默认能拆就派”及固定数量阈值/触发清单，改为按独立性、可并行收益与独立审查价值自行决定是否委派；小任务、强依赖、写域重叠或自己做更快可直接做，不要求列未命中信号或证明为何不派。开工表两列五项、委派格 派/不派 与原因+对象、写派同条 todo/分工表/五格任务书/一事一主/失败打回原 owner 等既有输出和协作功能全部保留；开工/进度/取证/todo/最终答复各门禁与自动修正均未改动。
- 开工复述模板去掉表格上方的 `## 开工表` 标题行：`---` 后直接列两列五项竖排表（左列项名、右列值）；规则锚、系统提示摘要、preset persona 与 README/docs 统一改称“两列五项竖排”，消除“五栏”被误解成横向五列；新增开工表结构门禁：表格须紧跟横幅后的独立 `---`（上下空行，中间不得夹说明文字），横排五列、缺项/错列或表上方带「开工表」标题（含 H2-H6 变体）时回注 `plugin:workflow-gate:opening-format` 修正；转义竖线按值处理，每轮最多修正 1 次（turn-stopping 与 pre-step 共享）。
- 最终回答按区块做视觉分隔：结论与改动、验证证据、边界/未验证、过程之间各用独立一行 `---`（上下必须留空行，否则缺分隔线报错；解析标题跳过围栏代码块）；`FULL_FINAL_SKELETON`、规则锚、GUIDANCE、README/docs/persona 同步，轻任务单区块不加分隔线。
- 格式门禁升级为两遍校验：先按标题顺序匹配收尾骨架，再要求每个后续区段标题前最近的非空行为独立 `---`，缺失时回注 `区块「…」前须用独立 "---" 分隔`；补缺分隔线、同类断言更新与 turn-stopping 回归测试。
- 提示词精简（未删门禁）：以 `71ddf9a` 已提交文件为基线（JS `String.length`，LF），persona 332→288、plan-mode 2340→1722；guidance 1436→1260（PTC 1635→1431）、规则锚 792→766（PTC 992→938）、进度锚 164→143（静默 183→159）；SKILL raw 5203→4594（解析正文 5098→4509）。runtime 技能注册去 frontmatter，删除 persona/摘要/委派/锚点间重复措辞，维护口径移入 `docs/DETAIL`；条件续轮/轻量修正文案缩短（172→166，机制不变），完整修正因新增独立分隔线骨架 294→303；新增 `tests/prompt-budget.test.mjs`（除完整修正预算 308 外，上限均低于旧基线）与 CI 登记。
- 修正收尾自审回退：开工表/最终答复修正只让紧邻下一步跳过进度锚，assistant 已回应后恢复，不整轮静默；开工表预检只处理本轮真实工具调用前的复述，普通中途状态表不再误报；开工表校验补查横幅与独立 `---` 之间夹说明文字。新增 3 项回注/进度锚回归测试；除 `repairFull`（294→303）外，收紧预算上限至低于 `71ddf9a` 基线。
- 收紧最终答复「边界/未验证」口径：只写本轮「结论与改动」还没被本轮「验证证据」撑住的点（没验证的点 + 原因 + 会影响什么），能指回本轮某条结论或改动；只收四类（仅读了代码/文档没执行、只测部分路径/分支/平台/样本、环境或权限不允许实测、沿用旧证据本轮没重跑），全有证据写 `无`；不写泛泛项目局限、后续建议、可选优化、不敢动/没顺手做的事、验证证据里已贴出的失败、本轮没做但该做的事（归 `[待补: …]`）。SKILL §5 为正本，规则锚、GUIDANCE、完整修正骨架占位提示同步一句短定义；`tests/prompt-budget.test.mjs` 上调上限并记录于 `docs/DETAIL.md`，`tests/anchor-text.test.mjs` 新增回归。
- 最终答复各槽位补轻定义（不设字数门槛，门禁不校验语义）：`# 标题` 是话题标签（不写结论、通常比横幅短），`> 横幅` 是一句话主结论，`## 结论与改动` 是交付物本身，`## 验证证据` 是撑住结论的实测（本轮真跑过的命令/回读与输出），`## 过程` 是主线怎么走到的（关键步骤、决定与取舍，从简，不复述结论）；轻任务 `## 结论` 同结论与改动；开工复述的标题、横幅同此分工。SKILL §5 为正本，规则锚、GUIDANCE 与完整修正骨架「过程」占位各带一句同义短提示；`tests/prompt-budget.test.mjs` 上限按实测上调并记入 `docs/DETAIL.md`，`tests/anchor-text.test.mjs` 新增回归。
- 开工复述也补槽位轻定义（不设字数门槛，门禁不校验语义）：正本 SKILL §1 新增 bullet——`# 标题` 是本轮话题标签（不写做法/结论、通常比横幅短），`> 横幅` 是一句话本轮要办成什么（预期交付或要解决的问题，不是已发生的结果），开工表五格沿用既有字段说明；§5 的『开工复述的标题、横幅同此分工』改为『开工复述见 §1』。规则锚（lib/anchor-text.js）与 GUIDANCE（lib/index.js）各补同义短句，README/DETAIL 同步，tests/anchor-text.test.mjs 新增回归，tests/prompt-budget.test.mjs 按实测上调上限。
- 标题/横幅的槽位定义改为轻提醒（不设字数门槛，门禁仍不校验语义）：`# 标题` 写话题（如「缓存清理」），别把结论搬上来、通常比横幅短；`> 横幅` 写最想让人知道的那一句结论，别写成「时间 · 技能名 · 轮次」这类流水；开工复述同此，横幅写这一轮要办成什么（不是结果）。SKILL §1/§5、规则锚、GUIDANCE、README、docs 同步；`tests/anchor-text.test.mjs` 断言随文案更新，`tests/prompt-budget.test.mjs` 上限按实测上调。

- 新增「用户判断权与口令授权」提示层（2026-12-16）：宿主插件在 preset persona（`deep-ptc` suffix order 10200）之后注册 `plugin:workflow-gate-authority`（order 10250）；`AUTHORITY_TEXT` 声明 USER.md 判断权最高（能判最优解就直接做、答复写取舍；仅真偏好/不可逆/缺密钥/watchdog 或常驻进程重启四类请示），通用「大任务先等批准/不确定先问/列选项/问要不要做」默认让位；口令触发即授权其正本范围的检查、备份、可恢复清理/删除与 push，plan→validate→execute、删前三问与清单是 AI 自检而非用户签批。SKILL §4、GUIDANCE、规则锚同步；`tests/ptc-adaptation.test.mjs` fake 改为多段注册表并新增 order=10250 回归，`tests/prompt-budget.test.mjs` 锚点上限上调为 1080/1255/1120，`docs/DETAIL.md`/README 同步；CI 42 项全过。

### Fixed
- 修复 step≥2 pre-step 通知静默丢失（2026-12-16）：`insertAfterBase` 误把 `payload.messages` 当整段历史，但 DSH `agent/pre-step` 的 messages 只是本步 inbox 领取的新消息（工具续轮通常为空）；base 为空时 `base.includes(...)` 找不到、直接 return，导致委派复查锚、进度锚、开工修正回注在实机第 3 步起全不注入。改为 base 非空时按引用/id/内容定位，空 base 或找不到时插到最前；新增空 claimed base、克隆消息两项回归，CI 50 项全过。

## [0.2.0] - 2026-12-15

### Added
- Deep PTC 适配开关：`lib/ptc.js` 注册 `.volatile()` 配置 `deepPtcAdaptation`（默认开启）；开启时仅对 `deep-ptc` 会话提供 PTC 专用提示/规则锚、注册全局 runtime `workflow-gate` 技能，并把进度锚让给 Deep PTC 原生提醒；`turn-stopping` 的续轮文案同步说明在 `run_code` 里包装 `tools.todo_write(...)` 等调用。
- 插件设置页：`client.js` + `locale/` 通过宿主 `configForms` 读写 `deepPtcAdaptation`，可在插件配置或设置页实时切换；新增 `tests/ptc-adaptation.test.mjs`。

### Changed
- G4 委派门改为默认「能拆就派」：允许 1 块可独立验收的分片与成批只读取证直接触发，主线工具调用阈值 ≥6 调为 ≥4 且须可并行，去掉「单代理已够强」等主观否决；委派格改为 `派`/`不派` 二态，新增一事一主分工表、任务书五格、失败回打原 owner 与失联接手约定。
- 子任务完成即确认：skill、宿主提示摘要、规则锚与进度锚统一要求每完成一个 todo 项立刻 `todo_write` 标 completed 并推进下一项，禁止攒到收尾一次性确认；preset 的 `tool-todo` 开启宿主过期提醒（`intervalSteps: 4`）兜底。
- 将本地工作流的五门思路（技能、取证、委派、验证与自决）净室嵌入 `workflow-gate` skill 与宿主提示；不新增运行时依赖、不改 bundle 结构。
- README 与设计说明补充规则映射、公共边界与降级约定。
- 进度句规则对齐现有进度句插件；记录 `dsh-progress-nudge` 0.3.0 对 DSH `0.3.0-rc.2` 的 engines 不兼容事实（实测 2026-12-15）。
- 整合 `dsh-turn-anchor` 1.0.1 的 `agent/pre-step` 规则锚/进度锚与 `turn-stopping` 续轮防护进 `workflow-gate` 宿主插件（`lib/turn-anchor.js`、`lib/anchor-text.js`），不引入第三方运行时依赖；本 bundle 启用后可停用旧 `dsh-turn-anchor`。
- 修复最终答复掉格式：`turn-stopping` 校验 G5 可见结构，缺标题/横幅/分隔线或工具轮缺收尾骨架时自动回注修正并续轮（同一轮最多 2 次），保留开工复述既有续轮链路；新增 `tests/final-format.test.mjs`。

### Fixed
- 开工复述后误把 `run_code` 参数贴成正文 JSON 围栏：恢复迁移时遗漏的「必须发出真实 tool call、别把 run_code 贴成正文代码块」锚点约束，续轮提示明确正文 JSON 未执行，并补续轮回归测试。
- 收尾自审修复 preset YAML：persona 前缀里的 G4 委派新行恢复缩进，并在 CI 增加 `prefix: |-` 块缩进检查，避免不合法的 YAML 混过门禁。

## [0.1.0] - 2026-12-15

### Added
- 以 DSH 0.3.0-rc.2 bundle patch 形式定义 `三段式工作流门面`（`workflow-gate`）preset。
- 宿主插件 `workflow-gate`：`ctx.systemPrompt.section` 注入门面提醒。
- `workflow-gate` 技能：开工复述 → 进度 → 最终答复，含取证档、委派阈值与模板。
- 仓库门面：中文 README、Issue 模板、统一 CI 检查、node:test、图标。

### Changed
- 整个工作流内容替换了 fork 上游 `dsh-engineering-workflow` 的五阶段方法、技能与同步脚本。
