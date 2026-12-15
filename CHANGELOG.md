# Changelog

## [Unreleased]

### Changed
- 开工复述模板去掉表格上方的 `## 开工表` 标题行：`---` 后直接列两列五项竖排表（左列项名、右列值）；规则锚、系统提示摘要、preset persona 与 README/docs 统一改称“两列五项竖排”，消除“五栏”被误解成横向五列；新增开工表结构门禁：表格须紧跟横幅后的独立 `---`（上下空行，中间不得夹说明文字），横排五列、缺项/错列或表上方带「开工表」标题（含 H2-H6 变体）时回注 `plugin:workflow-gate:opening-format` 修正；转义竖线按值处理，每轮最多修正 1 次（turn-stopping 与 pre-step 共享）。
- 最终回答按区块做视觉分隔：结论与改动、验证证据、边界/未验证、过程之间各用独立一行 `---`（上下必须留空行，否则缺分隔线报错；解析标题跳过围栏代码块）；`FULL_FINAL_SKELETON`、规则锚、GUIDANCE、README/docs/persona 同步，轻任务单区块不加分隔线。
- 格式门禁升级为两遍校验：先按标题顺序匹配收尾骨架，再要求每个后续区段标题前最近的非空行为独立 `---`，缺失时回注 `区块「…」前须用独立 "---" 分隔`；补缺分隔线、同类断言更新与 turn-stopping 回归测试。
- 提示词精简（未删门禁）：以 `71ddf9a` 已提交文件为基线（JS `String.length`，LF），persona 332→288、plan-mode 2340→1722；guidance 1436→1260（PTC 1635→1431）、规则锚 792→766（PTC 992→938）、进度锚 164→143（静默 183→159）；SKILL raw 5203→4594（解析正文 5098→4509）。runtime 技能注册去 frontmatter，删除 persona/摘要/委派/锚点间重复措辞，维护口径移入 `docs/DETAIL`；条件续轮/轻量修正文案缩短（172→166，机制不变），完整修正因新增独立分隔线骨架 294→303；新增 `tests/prompt-budget.test.mjs`（除完整修正预算 308 外，上限均低于旧基线）与 CI 登记。
- 修正收尾自审回退：开工表/最终答复修正只让紧邻下一步跳过进度锚，assistant 已回应后恢复，不整轮静默；开工表预检只处理本轮真实工具调用前的复述，普通中途状态表不再误报；开工表校验补查横幅与独立 `---` 之间夹说明文字。新增 3 项回注/进度锚回归测试；除 `repairFull`（294→303）外，收紧预算上限至低于 `71ddf9a` 基线。
- 收紧最终答复「边界/未验证」口径：只写本轮「结论与改动」还没被本轮「验证证据」撑住的点（没验证的点 + 原因 + 会影响什么），能指回本轮某条结论或改动；只收四类（仅读了代码/文档没执行、只测部分路径/分支/平台/样本、环境或权限不允许实测、沿用旧证据本轮没重跑），全有证据写 `无`；不写泛泛项目局限、后续建议、可选优化、不敢动/没顺手做的事、验证证据里已贴出的失败、本轮没做但该做的事（归 `[待补: …]`）。SKILL §5 为正本，规则锚、GUIDANCE、完整修正骨架占位提示同步一句短定义；`tests/prompt-budget.test.mjs` 上调上限并记录于 `docs/DETAIL.md`，`tests/anchor-text.test.mjs` 新增回归。
- 最终答复各槽位补轻定义（不设字数门槛，门禁不校验语义）：`# 标题` 是话题标签（不写结论、通常比横幅短），`> 横幅` 是一句话主结论，`## 结论与改动` 是交付物本身，`## 验证证据` 是撑住结论的实测（本轮真跑过的命令/回读与输出），`## 过程` 是主线怎么走到的（关键步骤、决定与取舍，从简，不复述结论）；轻任务 `## 结论` 同结论与改动；开工复述的标题、横幅同此分工。SKILL §5 为正本，规则锚、GUIDANCE 与完整修正骨架「过程」占位各带一句同义短提示；`tests/prompt-budget.test.mjs` 上限按实测上调并记入 `docs/DETAIL.md`，`tests/anchor-text.test.mjs` 新增回归。
- 开工复述也补槽位轻定义（不设字数门槛，门禁不校验语义）：正本 SKILL §1 新增 bullet——`# 标题` 是本轮话题标签（不写做法/结论、通常比横幅短），`> 横幅` 是一句话本轮要办成什么（预期交付或要解决的问题，不是已发生的结果），开工表五格沿用既有字段说明；§5 的『开工复述的标题、横幅同此分工』改为『开工复述见 §1』。规则锚（lib/anchor-text.js）与 GUIDANCE（lib/index.js）各补同义短句，README/DETAIL 同步，tests/anchor-text.test.mjs 新增回归，tests/prompt-budget.test.mjs 按实测上调上限。
- 标题/横幅的槽位定义改为轻提醒（不设字数门槛，门禁仍不校验语义）：`# 标题` 写话题（如「缓存清理」），别把结论搬上来、通常比横幅短；`> 横幅` 写最想让人知道的那一句结论，别写成「时间 · 技能名 · 轮次」这类流水；开工复述同此，横幅写这一轮要办成什么（不是结果）。SKILL §1/§5、规则锚、GUIDANCE、README、docs 同步；`tests/anchor-text.test.mjs` 断言随文案更新，`tests/prompt-budget.test.mjs` 上限按实测上调。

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
