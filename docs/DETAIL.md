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

## 兼容与验证

- 要求 DSH `^0.3.0-rc.2`；仓库检查用 Node 22+ 执行 `npm run check`。
- 检查覆盖：全部 `.mjs` 的 `node --check`、README 11 节与 80–110 行、绝对链接、相对 Markdown 链接可解析、docs 索引无孤儿、必需文件与资产、`cordis.patch.yml` 关键行、测试。
- 本地 bundle 加载步骤见 README「安装」；卸载时移除 bundle 并新建会话即可。
