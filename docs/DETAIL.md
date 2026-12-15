# dsh-workflow-gate 细节

## 加载链

`package.json` → `dsh.bundle.patch: ./cordis.patch.yml` → 两条 `insert` 行：

1. `workflow-gate`：宿主插件 `dsh-workflow-gate`（`lib/index.js`），`inject: ["systemPrompt"]`，用 `ctx.systemPrompt.section()` 以 `order: 160` 注入简短门面提醒，`ctx.effect` 返回清理函数。
2. `preset-workflow-gate`：`@deepseek-ai/dsh-agent-preset`，`config.id: workflow-gate`、`config.name: 三段式工作流门面`，`config.plugins` 内联 16 个插件行：persona、agent-instructions、工具插件、planning、compaction、delegation、ask-user、todo、web、skill-filesystem、tool-skill。

`persona.config.prefix` 是本工作流的系统提示；完整规则与模板在 `skills/workflow-gate/SKILL.md`，由 `skill-filesystem` 的 `customSkillDirs` 指向本包 `skills/` 目录加载。

## DSH 版本

面向 DSH `0.3.0-rc.2`：agent preset 由 bundle patch 直接声明，不再使用 `~/.dsh/.agent-presets` 的旧同步脚本；`engines.dsh` 写 `^0.3.0-rc.2`。

## 上游替换

本仓库 fork 自 `dsh-engineering-workflow`，但上游的五阶段工程方法、6 个 skill、preset 同步脚本和提示词均已移除。`LICENSE` 与 `NOTICE.md` 保留 MIT 来源声明。

## 从旧流水线迁移（手动）

在另一个会话里验证本 bundle 通过后，再按需停用/卸载旧的 `dsh-purge-lite` 注入、`dsh-turn-anchor`，并从 `~/.dsh/AGENTS.md` 删除工作流专用段。AGENTS 的全局环境/凭据/路径基线可保留。`~/.dsh/tools` 里的门禁脚本可保留做自检，也可在之后移除。

## 运行时边界

- 宿主插件启用后，提示段对所有 preset 生效；preset 内 person 只作用于 `workflow-gate`。
- 不修改 DSH 安装目录，不读取 `~/.dsh` 的用户工作流文件；仍需 DSH 提供 systemPrompt、工具执行、会话与预设注册。
- plugin row 的其他工具来自 DSH 自带包；本包没有外部 npm 依赖。
