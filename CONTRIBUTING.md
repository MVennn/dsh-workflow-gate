# 贡献指南

提交前请在仓库根运行：

```powershell
npm run check
```

`tools/ci/check.mjs` 是唯一检查入口：它会校验 bundle patch、README 门面、Markdown 链接、docs 索引、资产尺寸、全部 `.mjs` 与 `.js` 语法、本地绝对路径，并由 `TEST_FILES` 自动发现并运行 11 个 `node:test` 测试文件（共 95 项，`tools/ci/check.mjs:10-11,705`）。

约定：
- 保持 DSH 0.4.1-alpha.1–0.4.x 的 bundle patch 结构（`package.json` 的 `engines.dsh` 为 `>=0.4.1-alpha.1 <0.5.0-0`）（`dsh.bundle.patch` + `cordis.patch.yml`）；不要把 preset 换回旧的 `.agent-presets` 同步方式。
- `skills/*/SKILL.md` 的 frontmatter `name` 必须与目录同名。
- README.md 是唯一中文门面，固定 10 节、80–110 行；不要再加 README.zh.md。
- 修改工作流规则时同步更新 README / docs / CHANGELOG；不要引入 HTML 注释到模型可读文本。
- 新增文件若进入 `docs/`，必须登记到 `docs/README.md`。
