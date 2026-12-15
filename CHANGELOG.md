# Changelog

## [0.1.0] - 2026-12-15

### Added
- 以 DSH 0.3.0-rc.2 bundle patch 形式定义 `YG 工作流门面`（`yg-workflow`）preset。
- 宿主插件 `yg-workflow-gate`：`ctx.systemPrompt.section` 注入门面提醒。
- `workflow-gate` 技能：开工复述 → 进度 → 最终答复，含取证档、委派阈值与模板。
- 仓库门面：双语文档、验证脚本、node:test、CI、图标。

### Changed
- 整个工作流内容替换了 fork 上游 `dsh-engineering-workflow` 的五阶段方法、技能与同步脚本。
