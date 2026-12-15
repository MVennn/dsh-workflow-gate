# dsh-yg-workflow

> 面向 DeepSeekRuntime（DSH）的三段式工作流门面：开工复述 → 进度句 → 最终答复。

[English](README.md) · [文档](docs/README.md) · [更新记录](CHANGELOG.md)

## 是什么

`dsh-yg-workflow` 把一个安装单元打包成 YG 的个人工作流：
agent preset（`yg-workflow`）+ 内置 `workflow-gate` 技能 + 一个注入短提醒的宿主插件。
它 fork 自 `dsh-engineering-workflow`，上游的工作流内容已全部替换。

## 特性

- **开工复述**：固定五栏 做完的标志 / 最大假设 / 技能 / 取证 / 委派，用来决定搜不搜、派不派、做到什么算完。
- **进度句**：每条带工具调用的消息先写一行「事实 → 含义」。
- **最终答复**：`#` 标题、横幅、`---` 分节、验证证据；不写「下一步」尾节。
- **适配 DSH 0.3.0-rc.2**：bundle patch 直接用 `@deepseek-ai/dsh-agent-preset` 声明 preset，不改宿主文件。

## 安装

要求 DSH `^0.3.0-rc.2`。

1. 把本仓库（包名 `dsh-yg-workflow`）作为本地 DSH bundle 加入——`package.json` 里声明了 `dsh.bundle.patch: ./cordis.patch.yml`。
2. 新建会话，选择预设 **YG 工作流门面**（`yg-workflow`）。
3. 已有会话保留旧的 preset revision；请在新会话验证。

## 快速开始

选中预设后，任何会调用工具的轮次都以五栏开工表开头，每步先写一行进度，结束时按最终答复骨架交付。完整规则在内置 `workflow-gate` 技能中。

## 配置

无。bundle 启用时宿主插件无条件注入提示段（system-prompt section `plugin:yg-workflow`，order 160）；preset 负责 persona 与内置技能。

## 仓库结构

```text
cordis.patch.yml        bundle patch：宿主插件行 + agent preset 行（16 个 plugin 行）
lib/index.js            宿主插件：systemPrompt.section 注入
skills/workflow-gate/   完整工作流规则、模板、委派阈值
docs/                   架构与卸载旧流水线说明
tools/validate.mjs      仓库门面/契约校验
tests/                  node:test 测试
assets/                 图标与社交预览
```

## 开发

```powershell
npm test
npm run validate
```

## 边界

- 它组合 DSH 自带工具（bash/pwsh/fs/jobs/goal/planning/compaction/delegation/ask-user/todo/web/skill），不替换 DSH 运行时。
- 它不改宿主文件，不读取 `~/.dsh/tools` 或 `~/.dsh/skills`。
- 启用时宿主提示段对所有预设生效；卸载/停用 bundle 即移除。

## 许可与来源

MIT。fork 自 [dsh-engineering-workflow](https://github.com/82c86b8z86-stack/dsh-engineering-workflow)，保留原 `LICENSE`；见 [NOTICE.md](NOTICE.md)。
