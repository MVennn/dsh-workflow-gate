# dsh-workflow-gate — 仓库约定

DSH 插件仓：三段式工作流门面（agent preset：开工复述、进度句、最终答复，含技能、取证、委派与验证门）。上游 `82c86b8z86-stack/dsh-engineering-workflow`，本仓 fork `MVennn/dsh-workflow-gate`。

## 目录

| 路径 | 作用 |
| --- | --- |
| `lib/index.js` | 宿主插件：注入 workflow-gate 提示摘要，安装进度锚 |
| `lib/turn-anchor.js` | 规则锚 / 进度锚 + turn-stopping 续轮防护与最终答复格式门禁（整合自 dsh-turn-anchor 1.0.1） |
| `lib/anchor-text.js` | 锚点文本构造 |
| `lib/ptc.js` | Deep PTC 会话识别、设置 schema 与开关读取 |
| `client.js` + `locale/` | 插件设置页（Deep PTC 模式适配开关）与插件元数据 |
| `skills/workflow-gate/SKILL.md` | 门面规则正本（开工表、进度句、最终答复、G1–G5） |
| `cordis.patch.yml` | bundle patch：注册宿主插件 `workflow-gate` 与 preset「三段式工作流门面」 |
| `tools/ci/check.mjs` | 唯一检查入口（语法、补丁、README 门面、链接、docs 索引、资产、测试） |
| `tests/` | `node --test` 测试（validate / anchor-text / turn-anchor-guard / ptc-adaptation / message-id / final-format） |
| `docs/` | 机制说明与兼容边界 |

## 改前必读

- 规则正本只在 `skills/workflow-gate/SKILL.md`；README、docs 与 `lib/index.js` 提示摘要只留摘要与指向，避免多处漂移。
- README.md 是唯一中文门面，固定 11 节、80–110 行；不要新增 README.zh.md。
- `skills/*/SKILL.md` 的 frontmatter `name` 必须与目录同名。
- 检查脚本会扫全仓 Markdown：不要写本机绝对路径。
- 改规则同步 README / docs / CHANGELOG；新增 `docs/` 文档必须登记到 `docs/README.md`。

## 验收

```powershell
npm run check   # node tools/ci/check.mjs + node --test，必须 exit 0
```

## 提交

Conventional Commits，按对象拆行：`feat:` / `fix:` / `docs:` / `chore:`。

## 边界

- 只注册 preset 与宿主提示；不改 DSH 安装目录，也不替换 `~/.dsh` 里的既有文件。
- 不引入第三方运行时依赖；`@deepseek-ai/schemastery` 仅作宿主提供的 optional peer，用来声明设置 schema。不上传本机路径、凭据或宿主文件内容。
