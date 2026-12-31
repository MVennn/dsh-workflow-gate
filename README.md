<div align="center">

  <img src="https://raw.githubusercontent.com/MVennn/dsh-workflow-gate/main/assets/logo.png" width="128" alt="dsh-workflow-gate logo">

  <h1>dsh-workflow-gate</h1>

  <p>给 DSH 会话装上一套三段式工作门面：开工复述、进度句、最终答复。</p>

  <p><a href="https://github.com/MVennn/dsh-workflow-gate/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/MVennn/dsh-workflow-gate/ci.yml?branch=main" alt="CI"></a> <a href="https://github.com/MVennn/dsh-workflow-gate/blob/main/LICENSE"><img src="https://img.shields.io/github/license/MVennn/dsh-workflow-gate" alt="License"></a> <img src="https://img.shields.io/badge/DSH-0.4.1--alpha.1-4f46e5" alt="DSH 0.4.1-alpha.1"> <img src="https://img.shields.io/badge/version-0.4.1-16a34a" alt="version 0.4.1"></p>
</div>

## 这是什么

dsh-workflow-gate 是 DSH 的本地 bundle，为当前 profile 增加一个名为「三段式工作流门面」的 agent preset。
它把开工复述、进度句和最终答复，以及技能、取证、委派、验证与自决规则写进宿主提示与包内 skill。
 它面向使用 DSH 0.4.1-alpha.1 至 0.4.x 的团队与个人工作流：不替换 DSH 本体，也不动你现有的 DSH 旧流水线配置。
它只负责会话门面，不提供模型、工具、网关或新的运行环境。

## 环境要求

- DSH `>=0.4.1-alpha.1 <0.5.0-0`；其他版本请先在测试 profile 验证。
- Windows、macOS 或 Linux 上的 DSH 桌面端或 Web 端。
- 本地运行仓库检查需要 Node 22+；不需要安装 npm 运行依赖。
- 预设只引用 DSH 内置插件行，不依赖外部插件包。
- 当前支持级别：已在 DSH 0.4.0-rc.1 与 0.4.1-alpha.1 上完成接口与静态校验，0.4.1-alpha.1 已在本机 profile 加载本地 bundle；真实会话注入仍建议先在测试 profile 验证。

## 安装

1. 在 DSH 0.4.1-alpha.1 至 0.4.x 的当前 profile 里，把本仓库作为本地 bundle 加载；它会应用 `cordis.patch.yml`，注册宿主插件条目 `workflow-gate`（name `dsh-workflow-gate`）和 preset 条目 `preset-workflow-gate`（preset 配置 id `workflow-gate`，显示名「三段式工作流门面」）。
2. 新建会话，在 agent preset 里选择「三段式工作流门面」。
3. 发送任意任务；正常情况下首条回复应以开工复述开头（标题、横幅、独立分隔线（上下留空行），后接两列五项竖排表：左列项名、右列值；表格上方不再写「开工表」标题）。完整格式口径见下方「效果」一节。

仓库已收录到 dsh-market 的精选目录，条目已带 `tarball` 字段指向 `https://github.com/MVennn/dsh-workflow-gate/releases/latest/download/dsh-workflow-gate.tgz`（2026-12-31 实测：市场目录条目已含该字段，`v0.4.1` 的 Release 资产 `dsh-workflow-gate.tgz` 为 272063 字节，`v0.4.0` 与 `v0.3.8` 也已有同名资产）；npm 包仍未发布（2026-12-31 实测 npm 404）。稳定 Release 会由[发布自动同步流程](https://github.com/MVennn/dsh-workflow-gate/blob/main/docs/RELEASE-AUTOMATION.md)附加固定名称的 `dsh-workflow-gate.tgz`，并在配置 `MARKET_SYNC_TOKEN` 后向市场目录提交或刷新 `tarball` 条目 PR；合并后可按 Release 资产安装和自动更新。
安装验收：新会话的预设列表里应出现「三段式工作流门面」，首条回复的开工表按「效果」一节格式输出。
本包只新增预设与宿主提示；不改 DSH 安装目录，也不替换现有 `~/.dsh` 配置。

## 效果

- 每轮第一个工具调用前先出现两列五项竖排开工表（直接列在 `---` 后、`---` 上下各留空行，表头 `| 项 | 值 |`，五项各占一行，左列项名右列值，表格上方不加「开工表」标题，禁止横排五列）：做完的标志、最大假设、技能、取证、委派。复述后必须发出真实 tool call；正文里的 `run_code` 代码块不会被当成调用，`turn-stopping` 会自动续轮要求重新发起。开工复述锁模板：`# 标题` 写本轮话题（≤20 字，别把做法/结论搬上来，通常比横幅短），`> 横幅` 写这一轮要办成什么（不是结果；别写成时间/技能名/轮次流水）；只照抄模板填值，不自创字段/章节、不写开场白，格式门禁额外拦截自创二级标题与自创字段。
- 只读评价档（0 次工具调用、0 写 0 改）免开复述表与 todo，只答结论（以 `#` 起）并过轻任务格式门禁（`skills/workflow-gate/SKILL.md:12`）。
- 工具调用之间只有一句不超过 40 字的进度句；Deep PTC 与 0.4.1 默认 Agent Mode（`ptc` 预设）会话按宿主 `progress-updates` 探测结果由原生提醒接管或回退本插件内置进度锚（整合自 dsh-turn-anchor 1.0.1）；若同时装其他进度提醒插件请二选一。
- 最终答复以 `#` 开头，按模板输出标题、横幅、分隔线与收尾骨架：结论与改动、验证证据、边界/未验证、过程之间各用独立一行 `---` 分隔，发送前还要过格式门禁；本插件在收尾检查可见结构，并要求「验证证据」含硬可判定标记（命令+参数 / `exit code N` / 测试数 / `路径:行号`），裸「通过/失败/全绿/工具名」与空泛「已验证」会被回注修正（只判形状不判真伪）；不合规时自动回注修正并续轮（同一轮最多 2 次）。各槽位只需轻提醒、不设字数门槛：`# 标题` 写话题、别把结论搬上来（通常比横幅短），`> 横幅` 写最想让人知道的那一句结论（别写成时间/技能名这类流水）；`结论与改动` 写交付物本身，`验证证据` 写本轮真跑过的命令/回读与输出，`过程` 写主线怎么走到的（从简，不复述结论）。「边界/未验证」只写本轮「结论与改动」还没被本轮「验证证据」撑住的点（没验证的点 + 原因 + 会影响什么），全有证据写 `无`；泛泛项目局限、后续建议、可选优化、不敢动/没顺手做的事与 `[待补: …]` 缺口不写。
- 门面规则不读取本机旧配置、不依赖私有路径或外部脚本。
- SKILL 正本门编号与 manifest 保持同步由漂移检测守护：改编号忘改 SKILL 章节标题会被测试抓到。
- G1–G5 的编号、门名与 SKILL 标题锚点由 `lib/rules-manifest.js` 统一提供；提示摘要、每轮规则锚和漂移测试都从它派生编号（编号只定义一次）。完整规则语义仍在 `skills/workflow-gate/SKILL.md`，由 `RULES_INVARIANTS` 约束各注入面，不在 manifest 里定义语义。
- 五门编号贯穿规则摘要与每轮规则锚：开工复述/门面可见（G2）、技能（G1）、取证（G3）、委派（G4）、验证（G5）；正本 SKILL 各门标题与技能字段也带编号，不再出现「摘要里找不到 G2」。
- SKILL 正本的开工表与最终骨架由 `tests/skill-compact-contract.test.mjs` 逐字对账 `lib/anchor-text.js` 的 `OPENING_TABLE_LITERAL` / `FINAL_SECTION_TITLES`，模板或顺序漂移即 CI 失败；persona 与紧凑摘要共享同一最终骨架顺序。
- 四个注入面（SKILL 正本 / 提示摘要 / 每轮规则锚 / persona）的规则一致性由 tests/anchor-text.test.mjs 的 RULES_INVARIANTS 清单驱动断言兜底：每条核心规则要点必须在每个被约束的注入面出现，防「正本改了锚点没改」的同步漂移；persona 预算极小只约束其负责的少数要点。
- 委派由 AI 按收益判断，不设默认或数量阈值：有真正独立可验收的分片、可并行的成批只读取证，或独立审查/多视角/跨轮调研确有价值时再派；小任务、强依赖不可拆、写域重叠或自己做更快时直做。委派格仍写 派/不派，派时沿用一事一主分工表、同写文件单写者和任务书要求。委派格必须当场写 `派：<首个子任务>` 或 `不派：<原因+对象>`，「先看主线再考虑/待定」会被开工表格式门禁打回；开工时的 `不派` 只代表当时可见信息下的结论。同一轮前 18 步每 6 步、之后每 30 步（第 48、78… 步）插件还会投「委派复查锚」（前 18 步完整版、后段短版）：按已拿到的事实回看，把可拆的只读取证/独立审查分出去加速：出现真正独立可验收/可并行的新分片就当场派（同样走 todo 派发/验收项、分工表与一事一主，已派不重派），并顺带复核开工表「最大假设」是否仍成立；没有就照常继续；复查不重发开工复述、不回改开工表，开工复述仍只发一次。
- 规则是公开、无个人化路径的净室实现；宿主没有对应工具时降级为自检，不伪造工具。
- 完成即确认：每完成一个 todo 小任务立刻 `todo_write` 标 completed 并推进下一项，不攒到收尾；SKILL、提示摘要、每轮规则锚与 persona 仍都写明，进度锚自 0.3.8 起不再逐轮重复这句，宿主 todo 过期提醒（4 步）兜底。
- Deep PTC 适配默认开启，可在「插件 → 三段式工作流门面 → 配置」或「设置 → 三段式工作流」的「Deep PTC 模式适配」开关关闭。开启时仅在 PTC 形态会话（`deep-ptc` 含 `deep-ptc:*`，以及 0.4.1 默认 Agent Mode 的 `ptc` 预设含 `ptc:*`）：注册全局 `workflow-gate` 技能、提示通过一条 `run_code` 包住 `await tools.todo_write(...)` 等工具调用、规则锚追加 PTC 约束（含「记忆快照≠证据」）；按宿主 `progress-updates` 探测结果决定由原生提醒接管还是回退本插件进度锚（委派复查锚独立于进度锚，开启适配时仍按步投递）；0.4.0-rc.1 起探测当前 agent 可见的 global 与 preset/agent scope 层中活跃的 `behavior:progress-updates` 注册，不再读取已提交 admission 投影，其他预设挂载不会误吞当前会话的内置进度锚；关闭后回退普通文案与进度锚，非 PTC 形态会话不受影响。预设 `workflow-gate` 的 bundle patch 自带 `tool-cua`（`@deepseek-ai/dsh-tool-cua`，`exposedTool: cua_run_code`），0.4.1 原生 Computer use 按 preset 挂载后仍可在该预设使用。
- 预设主从（2026-12-16，2026-12-31 校订）：Deep PTC 适配开启时，order 10250 的授权段会对 `deep-ptc` 会话追加「workflow-gate 为主、Deep PTC 为辅」的优先声明——流程、格式、判断权、委派按 workflow-gate，Deep PTC 的 run_code/todo/skills/子代理/present/环境能力与不冲突纪律照用；Deep PTC persona 里「大任务先给计划等批准」「不确定先问/列选项/指令冲突问谁赢」等默认让位，显式 `/plan` 仍按 plan mode，提问卡/确认卡只用于四类例外；PTC 专用规则与每轮规则锚同步带一句「宿主 PTC persona 为辅」的主从提示。`ptc` 内置预设会话走 PTC 适配（技能、run_code 提示、进度接管）但不追加这段 deep-ptc 专属授权块；非 `ptc`/`deep-ptc` 不追加，关适配时不追加。
- 会话级统计（0.3.8）：`lib/turn-anchor.js` 导出 `workflowGateStats(sessionId)`，并由 `lib/index.js:9` 再导出；`package.json` 的 `exports["."]` 指向 `./lib/index.js`，可直接从包根入口 `import { workflowGateStats } from 'dsh-workflow-gate'`（仓内/宿主源码也可相对导入 `./lib/turn-anchor.js`，但 package exports 不暴露该子路径）。返回冻结的只读计数快照（无参时按 `String(sessionKey)` 返回全部会话）；`turnCount` 是已分配的新轮锚数，`openingAuditCount` / `openingIssueCount` 是问题开工审计次数 / issues 条数合计，`openingRepairCount` / `finalRepairCount` 是分别通过每轮预算并发起开工 / 最终格式修正回注的次数（超预算不计，不保证宿主投递结果）；`delegationRecheckCount`（0.4.0 起）是发起委派复查锚的次数（同一步去重、不重复计）；`progressAnchorCount` 是发起进度锚的次数（0.4.0 起）；委派工具事件（`tool/call` 或 PTC 派发的 subagent/task 名）会让委派复查锚静默 15 步；`ctx.agents.list()` 有 status==='running' 的子代理（parentSession 为本会话）或 `ctx.jobs.list()` 有 running/stopping 时，turn-stopping 跳过 G5 校验（中间态）。累计只存于宿主进程内存（普通 `Map`，**无 200 键上限、无 FIFO 淘汰**），`turn/end` 清理本轮状态；仅当该会话已有统计对象（`sessionStats.has(key)`）时，经宿主 logger 本地打 `[workflow-gate] stats` + JSON，无外传；目前没有 A/B 数据，提速与完成度收益靠这些计数观测。
- 提示分层与有意重复：完整口径仅在 `skills/workflow-gate/SKILL.md`，但并非零重复——`完成即确认` 等关键约束仍同时出现在 SKILL、全局 guidance、每轮规则锚与 persona 四处，开工表字面也由这四处共用，作为近位约束与入口的有意冗余。0.3.8 去掉了 `progressText` 每步重复的 TODO 确认句，并删除 `lib/anchor-text.js` 中与 `lib/format-guards.js` 重复的旧格式守卫副本（0.3.8 时该文件 203→73 行；0.4.0 预构建后 2026-12-31 实测 84 行）；Deep PTC runtime 注册只注入去 frontmatter 的正文，条件修正文案只给必要诊断与可执行下一步。

完整口径见 [workflow-gate 规则](https://github.com/MVennn/dsh-workflow-gate/blob/main/skills/workflow-gate/SKILL.md) 与 [机制说明](https://github.com/MVennn/dsh-workflow-gate/blob/main/docs/DETAIL.md)。

- 判断权与口令：由宿主 `USER.md` 与用户已启用的技能正本承载，本插件不重复声明个人授权（2026-12-17 剥离）；插件在 preset persona 之后（order 10250）只注入 deep-ptc 会话的 workflow-first 主从提示。四类请示中的「不可逆」由插件给出判据：仅无备份且无法一句话恢复的破坏才算，有备份/可重建/本轮产物/缓存临时清理不请示（2026-12-18）；系统安全、凭据与宿主拒绝仍是硬边界，详见 docs/DETAIL.md。

## 卸载

1. 在当前 profile 中停用或移除 `dsh-workflow-gate` bundle。
2. 新建会话，确认预设列表里不再出现「三段式工作流门面」。
3. 本包不改 DSH 安装目录和 `~/.dsh` 里的既有文件；要清理时删除本仓库目录即可。

卸载后，旧会话保持原样；只有新建会话才会缺少这个预设，需要时重新加载本目录即可恢复。

## 备用模式（CDP）

不适用：本包是 DSH 服务端 bundle，不经过 Chrome CDP，也没有 CDP 备用模式。
若加载异常，先按「反馈」一节收集版本、报错和截图，再在 profile 里切回其他预设。

## 反馈

- [提交 Issue](https://github.com/MVennn/dsh-workflow-gate/issues/new/choose)：bug 请带上 DSH 版本、复现步骤、相关自检命令输出和截图。
- 贡献前读 [CONTRIBUTING.md](https://github.com/MVennn/dsh-workflow-gate/blob/main/CONTRIBUTING.md)。
- 安全相关请按 [SECURITY.md](https://github.com/MVennn/dsh-workflow-gate/blob/main/SECURITY.md) 私下报告。
- 提问前先附上 `node tools/ci/check.mjs` 的输出，能省掉来回确认。

## 免责声明

非官方项目，与 DeepSeek 无关联。
按现状提供，不附带任何明示或暗示的担保；使用前请自行评估对现有 DSH profile 的影响。
本仓库不向外部发送遥测；插件仅在宿主进程内存中保留会话级计数，并在 `turn/end` 经宿主 logger 本地记录 `[workflow-gate] stats`（见 `docs/DETAIL.md`），不网络上报；安装前请自行备份 profile 与相关配置。

## 开源鸣谢

本仓库 fork 自 [82c86b8z86-stack/dsh-engineering-workflow](https://github.com/82c86b8z86-stack/dsh-engineering-workflow)（MIT），保留其许可与来源声明。
插件接口与运行环境来自 DeepSeekRuntime；感谢上游作者的工作。

## 许可证

[MIT](https://github.com/MVennn/dsh-workflow-gate/blob/main/LICENSE)
