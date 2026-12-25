import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  ASSET_NAME,
  REPO_ROOT,
  buildReleaseAsset,
  parseStableTag,
  releaseTarballUrl,
  updateCatalogText,
  validatePackageManifest,
  validateReleaseMetadata
} from "../tools/release/market-sync.mjs";

const packageJson = JSON.parse(readFileSync(path.join(REPO_ROOT, "package.json"), "utf8"));
const url = releaseTarballUrl();

test("stable release tags and the fixed asset URL match marketplace constraints", () => {
  assert.equal(parseStableTag("v0.3.8"), "0.3.8");
  assert.equal(parseStableTag("0.3.8"), "0.3.8");
  for (const bad of ["", "latest", "v0.3", "v0.3.8-rc.1", "v0.3.8+build"]) {
    assert.throws(() => parseStableTag(bad));
  }
  assert.equal(url, "https://github.com/MVennn/dsh-workflow-gate/releases/latest/download/dsh-workflow-gate.tgz");
  assert.equal(ASSET_NAME, "dsh-workflow-gate.tgz");
});

test("catalog update adds, replaces, and preserves the top-level tarball field", () => {
  const base = "url: https://github.com/MVennn/dsh-workflow-gate\nname: dsh-workflow-gate\ncategory: workflow\n";
  const added = updateCatalogText(base, url);
  assert.ok(added.endsWith("tarball: " + url + "\n"));
  assert.equal(updateCatalogText(added, url), added);
  const replaced = updateCatalogText(added + "description: 三段式工作流\n", "https://example.test/new.tgz");
  assert.equal(replaced.match(/^tarball:/gm)?.length, 1);
  assert.ok(replaced.includes("tarball: https://example.test/new.tgz\n"));
  assert.ok(replaced.includes("description: 三段式工作流\n"));
  assert.throws(() => updateCatalogText("tarball: a\ntarball: b\n", url));
});

test("package validation requires the stable name, version, and DSH bundle", () => {
  assert.equal(validatePackageManifest(packageJson, "v" + packageJson.version), packageJson.version);
  assert.throws(() => validatePackageManifest({ ...packageJson, name: "other" }, "v" + packageJson.version));
  assert.throws(() => validatePackageManifest({ ...packageJson, version: "9.9.9" }, "v" + packageJson.version));
  assert.throws(() => validatePackageManifest({ ...packageJson, dsh: {} }, "v" + packageJson.version));
});

test("release validation rejects draft, prerelease, and mismatched tags", () => {
  const tag = "v0.3.8";
  assert.equal(validateReleaseMetadata({ tagName: tag, isDraft: false, isPrerelease: false }, tag), true);
  assert.throws(() => validateReleaseMetadata({ tagName: "v0.3.7", isDraft: false, isPrerelease: false }, tag));
  assert.throws(() => validateReleaseMetadata({ tagName: tag, isDraft: true, isPrerelease: false }, tag));
  assert.throws(() => validateReleaseMetadata({ tagName: tag, isDraft: false, isPrerelease: true }, tag));
});

test("buildReleaseAsset creates the fixed-name tarball with the declared manifest", { timeout: 60000 }, () => {
  const outDir = mkdtempSync(path.join(tmpdir(), "dsh-workflow-gate-asset-"));
  try {
    const result = buildReleaseAsset({ root: REPO_ROOT, outDir, tag: "v" + packageJson.version });
    assert.equal(result.assetName, ASSET_NAME);
    assert.equal(result.assetPath, path.join(outDir, ASSET_NAME));
    assert.equal(result.version, packageJson.version);
    assert.ok(result.files > 20);
    assert.ok(result.size > 0);
    assert.match(result.sha256, /^[0-9a-f]{64}$/);
    assert.equal(readFileSync(result.assetPath).length, result.size);
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
});
