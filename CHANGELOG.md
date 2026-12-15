# Changelog

## [Unreleased]

### Changed
- 子任务完成即确认：skill、宿主提示摘要、规则锚与进度锚统一要求每完成一个 todo 项立刻 `todo_write` 标 completed 并推进下一项，禁止攒到收尾一次性确认；preset 的 `tool-todo` 开启宿主过期提醒（`intervalSteps: 4`）兜底。
- 将本地工作流的五门思路（技能、取证、委派、验证与自决）净室嵌入 `workflow-gate` skill 与宿主提示；不新增运行时依赖、不改 bundle 结构。
- README 与设计说明补充规则映射、公共边界与降级约定。
- 进度句规则对齐现有进度句插件；记录 `dsh-progress-nudge` 0.3.0 对 DSH `0.3.0-rc.2` 的 engines 不兼容事实（实测 2026-12-15）。
- 整合 `dsh-turn-anchor` 1.0.1 的 `agent/pre-step` 规则锚/进度锚与 `turn-stopping` 续轮防护进 `workflow-gate` 宿主插件（`lib/turn-anchor.js`、`lib/anchor-text.js`），不引入第三方运行时依赖；本 bundle 启用后可停用旧 `dsh-turn-anchor`。
- 修复最终答复掉格式：`turn-stopping` 校验 G5 可见结构，缺标题/横幅/分隔线或工具轮缺收尾骨架时自动回注修正并续轮（同一轮最多 2 次），保留开工复述既有续轮链路；新增 `tests/final-format.test.mjs`。

### Fixed
- 开工复述后误把 `run_code` 参数贴成正文 JSON 围栏：恢复迁移时遗漏的「必须发出真实 tool call、别把 run_code 贴成正文代码块」锚点约束，续轮提示明确正文 JSON 未执行，并补续轮回归测试。

## [0.1.0] - 2026-12-15

### Added
- 以 DSH 0.3.0-rc.2 bundle patch 形式定义 `三段式工作流门面`（`workflow-gate`）preset。
- 宿主插件 `workflow-gate`：`ctx.systemPrompt.section` 注入门面提醒。
- `workflow-gate` 技能：开工复述 → 进度 → 最终答复，含取证档、委派阈值与模板。
- 仓库门面：中文 README、Issue 模板、统一 CI 检查、node:test、图标。

### Changed
- 整个工作流内容替换了 fork 上游 `dsh-engineering-workflow` 的五阶段方法、技能与同步脚本。
