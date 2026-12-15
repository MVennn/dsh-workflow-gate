# Contributing

提交前请跑：

```powershell
npm run validate
npm test
```

约定：
- 保持 DSH 0.3.x 的 bundle patch 结构（`dsh.bundle.patch` + `cordis.patch.yml`）；不要把 preset 换回旧的 `.agent-presets` 同步方式。
- `skills/*/SKILL.md` 的 frontmatter `name` 必须与目录同名。
- 修改工作流规则时同步更新 README / docs / CHANGELOG；不要引入 HTML 注释到模型可读文本。
