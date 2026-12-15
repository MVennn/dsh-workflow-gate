# 设计说明

## 加载链

- `package.json` 的 `dsh.bundle.patch` 指向 `cordis.patch.yml`；DSH `0.3.0-rc.2` 加载 bundle 时应用其中的两条 insert 行。
- 一行注册宿主插件 `workflow-gate`；另一行用 `@deepseek-ai/dsh-agent-preset` 声明预设 `preset-workflow-gate`（显示名「三段式工作流门面」）。
- preset 复用 DSH 自带的 16 个插件（persona、tool-*、planning、compaction、delegation、ask-user、todo、skill-filesystem 等）；`skill-filesystem` 指向包内 `skills/`。
- 宿主插件 `lib/index.js` 只负责用 `ctx.systemPrompt.section` 注入一条提示摘要，不是执行引擎。

## 规则映射

| 门 | 放在哪 | 要点 |
| --- | --- | --- |
| 技能选择（G1） | SKILL + 提示摘要 | 先查技能清单，命中先加载；没有匹配就声明无匹配 |
| 门面可见（G2） | SKILL + 提示摘要 | 开工复述、五栏开工表、进度句、最终答复骨架 |
| 取证（G3） | SKILL | A 免搜 / B 轻搜 / C 全搜；事实卡与免搜留痕 |
| 委派（G4） | SKILL + 提示摘要 | 六类否决、≥2/≥2/≥6 阈值、三白名单、验收 |
| 验证（G5） | SKILL + 提示摘要 | 测试/检查 exit code、回读、失败项恢复、收尾 |
| 自决与提问 | SKILL | 四例外自决、占位符继续、提问卡与 pending |

完整的表模板、阈值和收尾格式只在 `skills/workflow-gate/SKILL.md` 定义；`lib/index.js` 的字符串与 `cordis.patch.yml` 的 persona 只给摘要和指向，避免规则多处漂移。

## 净室与边界

本仓库的规则是对一套本地 DSH 工作流实践的概念提炼与独立表达，不复制源文长段，不带个人标识、本机路径或私有脚本依赖。公共环境中：

- 宿主没有技能、待办、提问卡、子代理或格式检查工具时，规则降级为提示词级自检，不伪造工具调用。
- 不读取、不修改 `~/.dsh` 下的任何文件；不导入任何第三方依赖。
- 所有门禁以「宿主提供则优先使用」表达，不要求特定脚本路径存在。

## 进度句插件联动

- **本地已启用：`dsh-turn-anchor` 1.0.1** —— 通过 `agent/pre-step` 在首步注入规则锚、后续步注入进度锚；锚要求「首行一句话，≤40 字：本轮拿到的事实和它意味着什么；没有新事实不写；之后每条同此」。本插件与它语义对齐，不再重复注入提醒。
- **`dsh-progress-nudge` 0.3.0（buaaflyaway/dsh-progress-nudge）** —— 仅在连续静默工具轮达到阈值后注入提醒（文档默认 20 轮，阈值可配置），支持配置提示语与语言；但 `package.json` 的 `engines.dsh` 为 `>=0.2.0-rc.2 <0.3.0-0`，与当前 DSH `0.3.0-rc.2` 不匹配（实测 2026-12-15），本仓库暂不接入；上游支持 0.3.x 后可改用它的触发层。
- **`dsh-todo-progress-guard` 1.0.2（D0ubleChess/dsh-todo-progress-guard）** —— MIT，负责 todo 同步与收口提醒，不是进度句插件；可作为可选补充，本仓库未强依赖。
- 分工：提醒频率、静默计数、提示语言由宿主进度插件负责；本 skill 只规定进度句的句式、位置与禁止事项。同一会话避免同时启用多个同类提醒器，以免重复催促。

## 兼容与验证

- 要求 DSH `^0.3.0-rc.2`；仓库检查用 Node 22+ 执行 `npm run check`。
- 检查覆盖：全部 `.mjs` 的 `node --check`、README 11 节与 80–110 行、绝对链接、相对 Markdown 链接可解析、docs 索引无孤儿、必需文件与资产、`cordis.patch.yml` 关键行、测试。
- 本地 bundle 加载步骤见 README「安装」；卸载时移除 bundle 并新建会话即可。
