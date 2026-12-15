# Changelog

## [Unreleased]

### Changed
- 将本地工作流的五门思路（技能、取证、委派、验证与自决）净室嵌入 `workflow-gate` skill 与宿主提示；不新增运行时依赖、不改 bundle 结构。
- README 与设计说明补充规则映射、公共边界与降级约定。
- 进度句规则对齐现有进度句插件；记录 `dsh-progress-nudge` 0.3.0 对 DSH `0.3.0-rc.2` 的 engines 不兼容事实（实测 2026-12-15）。
- 整合 `dsh-turn-anchor` 1.0.1 的 `agent/pre-step` 规则锚/进度锚与 `turn-stopping` 续轮防护进 `workflow-gate` 宿主插件（`lib/turn-anchor.js`、`lib/anchor-text.js`），不引入第三方运行时依赖；本 bundle 启用后可停用旧 `dsh-turn-anchor`。

## [0.1.0] - 2026-12-15

### Added
- 以 DSH 0.3.0-rc.2 bundle patch 形式定义 `三段式工作流门面`（`workflow-gate`）preset。
- 宿主插件 `workflow-gate`：`ctx.systemPrompt.section` 注入门面提醒。
- `workflow-gate` 技能：开工复述 → 进度 → 最终答复，含取证档、委派阈值与模板。
- 仓库门面：中文 README、Issue 模板、统一 CI 检查、node:test、图标。

### Changed
- 整个工作流内容替换了 fork 上游 `dsh-engineering-workflow` 的五阶段方法、技能与同步脚本。
