# Release 自动同步 dsh-market

稳定版 GitHub Release 发布后，`.github/workflows/release-market-sync.yml` 会为它附加固定文件名的 `dsh-workflow-gate.tgz`，并向 `awesome-dsh-plugin/awesome-dsh-plugin` 的精选目录提交 `tarball` 条目 PR。目录条目合并后，后续每次稳定 Release 只需继续上传同名资产，dsh-market 就会按 latest Release 的包清单自动发现新版本。

## 触发

- `release: published`：只处理非 prerelease 的正式 Release。
- `workflow_dispatch`：输入已经存在的 `vX.Y.Z` 标签，用于补跑旧 Release 或人工重试。工作流会先验证 Release 已发布且不是 draft/prerelease，并验证标签版本与 `package.json` 的 name、version、`dsh.bundle.patch` 一致。

## 工作流做什么

1. 默认分支只提供工具；源码从 Release 标签单独检出，避免把移动中的 main 打进旧版资产。
2. `tools/release/market-sync.mjs build` 运行 `npm pack --ignore-scripts`，核对包内 `package.json`，再输出固定名称 `dist/dsh-workflow-gate.tgz`。
3. 用工作流自带的 `GITHUB_TOKEN` 把资产上传到该 Release（`contents: write`），并回查资产名。
4. 若配置了 `MARKET_SYNC_TOKEN`：同步 fork 到上游 `main`，只给 `data/plugins/MVennn__dsh-workflow-gate.yml` 添加或替换顶层一行：

   ```yaml
   tarball: https://github.com/MVennn/dsh-workflow-gate/releases/latest/download/dsh-workflow-gate.tgz
   ```

   随后把改动推送到 fork 的固定分支 `automation/dsh-workflow-gate-tarball`，创建或刷新上游 PR；如果条目已经是该 URL，则直接跳过，不制造空 PR。

资产名保持版本无关，是因为 dsh-market 只接受 `releases/latest/download/<asset>.tgz|.tar.gz` 形式的自动更新通道；不能把它改成带版本号的资产名。目录中也不写 `npm:`，npm 字段由目录平台根据真实 npm 发布状态生成。

## 配置 `MARKET_SYNC_TOKEN`

仓库默认的 `GITHUB_TOKEN` 不能写其他仓库；自动开市场 PR 需要一个仓库 Secret：

1. 打开仓库 `Settings → Secrets and variables → Actions → New repository secret`。
2. 名称填 `MARKET_SYNC_TOKEN`。最简单是使用 `MVennn` 账号的 classic PAT，赋 `public_repo`；也可以使用能写 `MVennn/awesome-dsh-plugin` fork、并向 `awesome-dsh-plugin/awesome-dsh-plugin` 创建 PR 的细粒度 token。
3. 不配置该 Secret 时，发布资产的任务仍成功，市场 PR 步骤给出 warning 并跳过；可稍后补 Secret，再用 `workflow_dispatch` 输入原标签补跑。

凭据只在 `release` / `workflow_dispatch` 工作流里使用，不会暴露给普通 `pull_request` 工作流；不要把它写进源码、日志或提交信息。

## 上线状态与首次上线（已完成，2026-12-31 实测）

截至 2026-12-31 实测：`v0.4.1`（以及 `v0.4.0`、`v0.3.8`）的 Release 已有 `dsh-workflow-gate.tgz` 资产，`release-market-sync` 对 `v0.4.1` 运行成功，市场目录条目已带 `tarball` 字段（指向 `releases/latest/download/dsh-workflow-gate.tgz`）。新的 `vX.Y.Z` 正式 Release 按正常工作流发布即可，无需再改目录条目。

首次上线（历史，已完成）：`v0.3.8` 发布时还没有这套工作流，Release 没有资产，目录条目也没有 `tarball`，当时的补齐步骤是：

1. 把这套工作流推到默认分支，并配置 `MARKET_SYNC_TOKEN`。
2. 在 Actions 里运行 `release-market-sync`，tag 填要补的旧标签（例如 `v0.3.8`）。它会补传 Release 资产，并向市场目录开 PR（`v0.3.8` 已按此补齐，2026-12-31 实测其 Release 已有资产）。
3. 上游 PR 合并后，等目录定时构建刷新；之后新的 `vX.Y.Z` 正式 Release 无需再改目录条目，只需按正常工作流发布即可。

## 本地验证

```powershell
node --test tests/market-sync.test.mjs
node tools/release/market-sync.mjs verify-release --tag v0.4.1 --repo MVennn/dsh-workflow-gate
node tools/release/market-sync.mjs build --tag v0.4.1 --out-dir dist
```

第一项验证打包/目录逻辑，第二项验证当前稳定 Release 元数据；`build` 产物是 `dist/dsh-workflow-gate.tgz`（2026-12-31 实测 272063 字节，与 `v0.4.1` Release 资产一致）。`build` 会校验 `package.json` 的 `version` 等于 `--tag` 的版本（`validatePackageManifest`），所以示例用当前版本 `v0.4.1`；在 0.4.1 工作树上对旧标签跑 `build --tag v0.3.8` 会报 `package version 0.4.1 does not match Release tag v0.3.8`（2026-12-31 实测 exit 1，未生成 `dist`）。工作流实现在默认分支上运行，另检出标签源码到 `release-src` 并以 `--root release-src` 打包（`.github/workflows/release-market-sync.yml`），所以旧标签没有 `.github/workflows/release-market-sync.yml` 时也能由 `workflow_dispatch` 从默认分支补资产。
