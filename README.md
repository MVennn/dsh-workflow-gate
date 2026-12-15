# dsh-yg-workflow

> A three-stage workflow facade for DeepSeekRuntime (DSH): opening restatement → progress line → final answer.

English · [简体中文](README.zh.md) · [Docs](docs/README.md) · [Changelog](CHANGELOG.md)

## What it is

`dsh-yg-workflow` is a DSH bundle that packages YG's personal workflow as one installable unit:
an agent preset (`yg-workflow`), a bundled `workflow-gate` skill, and a small host plugin that injects a short reminder.
It is forked from `dsh-engineering-workflow` and its upstream workflow files were replaced entirely.

## Features

- **Opening restatement**: five fixed rows — 做完的标志 / 最大假设 / 技能 / 取证 / 委派 — to decide search tier, delegation, and the done criterion.
- **Progress line**: every tool-call message starts with one short fact → meaning sentence.
- **Final answer**: `#` title, banner, `---` separated sections, verification evidence; no next-step section.
- **DSH 0.3.0-rc.2**: bundle patch declares the preset directly via `@deepseek-ai/dsh-agent-preset`; no host files are patched.

## Install

Requires DSH `^0.3.0-rc.2`.

1. Add this checkout (package `dsh-yg-workflow`) as a local DSH bundle — `package.json` declares `dsh.bundle.patch: ./cordis.patch.yml`.
2. Start a new session and pick the preset **YG 工作流门面** (`yg-workflow`).
3. Existing sessions keep their old preset revision; verify in a fresh session.

## Quick start

Once the preset is selected, the assistant opens any tool-using turn with the five-row 开工表, writes one progress line per tool step, and closes with the final-answer skeleton. The complete rules live in the bundled `workflow-gate` skill.

## Configuration

None. The host plugin injects its guidance unconditionally (system-prompt section `plugin:yg-workflow`, order 160) when the bundle is enabled; the preset carries the persona and the bundled skill.

## Repository layout

```text
cordis.patch.yml        bundle patch: host plugin + agent preset (16 plugin rows)
lib/index.js            host plugin: systemPrompt.section injection
skills/workflow-gate/   full workflow rules, templates and delegation thresholds
docs/                   architecture and removal notes
tools/validate.mjs      repository facade/contract validator
tests/                  node:test checks
assets/                 icon + social preview
```

## Development

```powershell
npm test
npm run validate
```

## Boundaries

- It composes DSH's own tools (bash/pwsh/fs/jobs/goal/planning/compaction/delegation/ask-user/todo/web/skill); it does not replace the DSH runtime.
- It does not patch host files and does not read `~/.dsh/tools` or `~/.dsh/skills`.
- Its host prompt section applies to every preset while enabled; disable or uninstall the bundle to remove it.

## License & provenance

MIT. Fork of [dsh-engineering-workflow](https://github.com/82c86b8z86-stack/dsh-engineering-workflow); original `LICENSE` retained, see [NOTICE.md](NOTICE.md).
