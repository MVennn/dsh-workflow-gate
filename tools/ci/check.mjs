import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { COMPACT_RULES, PERSONA_PREFIX, FULL_FINAL_SKELETON_HEAD, FINAL_SECTION_TITLES, anchorText } from "../../lib/anchor-text.js";
import { tagged, GATES } from "../../lib/rules-manifest.js";
import { COMPACT_HEADER } from "../../lib/index.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const README_SECTIONS = ["这是什么", "环境要求", "安装", "效果", "卸载", "备用模式（CDP）", "反馈", "免责声明", "开源鸣谢", "许可证"];
const TEST_FILES = readdirSync(join(ROOT, "tests"))
  .filter((f) => f.endsWith(".test.mjs")).sort().map((f) => "tests/" + f);
const REQUIRED_FILES = [
  "package.json", "cordis.patch.yml", "lib/index.js", "skills/workflow-gate/SKILL.md",
  "README.md", "LICENSE", "CHANGELOG.md", "CONTRIBUTING.md", "SECURITY.md", "NOTICE.md",
  "docs/README.md", "docs/DETAIL.md", "assets/icon.svg", "assets/icon.png", "assets/icon.ico",
  "assets/logo.png", "assets/social-preview.png", ".github/workflows/ci.yml",
  ".github/ISSUE_TEMPLATE/bug_report.yml", ".github/ISSUE_TEMPLATE/feature_request.yml",
  ".github/ISSUE_TEMPLATE/config.yml", "tools/ci/check.mjs", ...TEST_FILES, "lib/turn-anchor.js", "lib/anchor-text.js", "lib/ptc.js", "lib/rules-manifest.js", "client.js", "locale/en.json", "locale/zh.json"
];

function read(rel) { return readFileSync(join(ROOT, rel), "utf8"); }
function exists(rel) { return existsSync(join(ROOT, rel)); }
function walk(dir, predicate, out = []) {
  for (const name of readdirSync(join(ROOT, dir))) {
    if (name === ".git" || name === "node_modules") continue;
    const rel = dir === "." ? name : dir + "/" + name;
    const full = join(ROOT, rel);
    if (statSync(full).isDirectory()) walk(rel, predicate, out);
    else if (predicate(rel)) out.push(rel);
  }
  return out;
}

function linkTargets(text) {
  const links = [];
  for (const m of text.matchAll(/!?\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) links.push(m[1]);
  for (const m of text.matchAll(/^\s*\[[^\]]+\]:\s*(\S+)/gm)) links.push(m[1]);
  return links;
}

function png(rel) {
  if (!exists(rel)) return null;
  const b = readFileSync(join(ROOT, rel));
  if (b.length < 26 || b.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") return null;
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), colorType: b[25] };
}

export function checkFacade() {
  const errors = [];
  const fail = (msg) => errors.push(msg);
  for (const rel of REQUIRED_FILES) if (!exists(rel)) fail("missing required file: " + rel);
  for (const rel of walk(".", (p) => p.endsWith(".mjs") || p.endsWith(".js"))) {
    const r = spawnSync(process.execPath, ["--check", join(ROOT, rel)], { encoding: "utf8" });
    if (r.status !== 0) fail("node --check failed: " + rel + "\n" + (r.stderr || "").trim());
  }

  const pkg = JSON.parse(read("package.json"));
  const pkgChecks = [
    ["name", pkg.name === "dsh-workflow-gate"],
    ["engines.dsh", pkg.engines && pkg.engines.dsh === ">=0.3.0-rc.2 <0.5.0-0"],
    ["dsh.bundle.patch", pkg.dsh && pkg.dsh.bundle && pkg.dsh.bundle.patch === "./cordis.patch.yml"],
    ["exports", pkg.exports && pkg.exports["."] === "./lib/index.js"],
    ["exports.client", pkg.exports && pkg.exports["./client"] === "./client.js"],
    ["dsh.client", pkg.dsh && pkg.dsh.client && pkg.dsh.client.platform === "web"],
    ["scripts.check", pkg.scripts && pkg.scripts.check === "node tools/ci/check.mjs"],
    ["README.zh.md in files", Array.isArray(pkg.files) && !pkg.files.includes("README.zh.md")]
  ];
  for (const [name, ok] of pkgChecks) if (!ok) fail("package.json check failed: " + name);

  const patch = read("cordis.patch.yml");
  for (const needle of ["id: workflow-gate", "name: dsh-workflow-gate", "@deepseek-ai/dsh-agent-preset", "id: workflow-gate", "name: '三段式工作流门面'"]) {
    if (!patch.includes(needle)) fail("cordis.patch.yml missing: " + needle);
  }
  const patchLines = patch.split(/\r?\n/);
  const personaStart = patchLines.findIndex((line) => /^\s*prefix: \|-\s*$/.test(line));
  const personaEnd = patchLines.findIndex((line, i) => i > personaStart && /^\s*- id: agent-instructions\s*$/.test(line));
  if (personaStart < 0 || personaEnd < 0) fail("cordis.patch.yml missing persona prefix block or following agent-instructions entry");
  else {
    const blockIndent = patchLines[personaStart].match(/^\s*/)[0].length + 2;
    const personals = [];
    for (let i = personaStart + 1; i < personaEnd; i++) {
      if (!patchLines[i].trim()) continue;
      const indent = patchLines[i].match(/^\s*/)[0].length;
      if (indent < blockIndent) fail("cordis.patch.yml persona prefix line " + (i + 1) + " is under-indented (" + indent + " < " + blockIndent + ")");
      personals.push(patchLines[i].slice(blockIndent));
    }
    const expectedPersona = PERSONA_PREFIX;
    if (personals.join("\n") !== expectedPersona) fail("cordis.patch.yml persona prefix must be generated from lib/anchor-text.js COMPACT_RULES");
  }
  if (!COMPACT_HEADER.includes(COMPACT_RULES)) fail("lib/index.js COMPACT_HEADER must share lib/anchor-text.js COMPACT_RULES");
  const irreversible = "无备份且无法一句话恢复的破坏";
  if (read("lib/index.js").includes(irreversible) !== read("skills/workflow-gate/SKILL.md").includes(irreversible)) fail("irreversible criterion must stay aligned between SKILL and authority");
  if (FULL_FINAL_SKELETON_HEAD !== "骨架 # 标题 → > 横幅 → --- → ## " + FINAL_SECTION_TITLES.join(" → 独立 --- → ## ")) fail("lib/anchor-text.js FULL_FINAL_SKELETON_HEAD must derive from FINAL_SECTION_TITLES");
  const ruleAnchorG5 = anchorText(1, "").split(/\r?\n/).find((l) => l.startsWith(tagged(GATES.FINALIZE) + " 收尾："));
  if (!ruleAnchorG5 || !ruleAnchorG5.includes(FULL_FINAL_SKELETON_HEAD)) fail("lib/anchor-text.js rule anchor G5 skeleton must consume FULL_FINAL_SKELETON_HEAD");
  if (!/^---[\s\S]*?name:\s*workflow-gate/m.test(read("skills/workflow-gate/SKILL.md"))) fail("skill frontmatter name must be workflow-gate");
  if (exists("README.zh.md")) fail("README.zh.md must stay removed; README.md is the single Chinese storefront");

  const readme = read("README.md").replace(/\r\n/g, "\n");
  const lines = readme.split("\n");
  const lineCount = lines[lines.length - 1] === "" ? lines.length - 1 : lines.length;
  if (lineCount < 80 || lineCount > 110) fail("README.md must be 80-110 lines, got " + lineCount);
  const sections = [...readme.matchAll(/^##\s+(.+?)\s*$/gm)].map((m) => m[1].trim());
  if (JSON.stringify(sections) !== JSON.stringify(README_SECTIONS)) fail("README.md sections mismatch: " + JSON.stringify(sections));
  if (!/<h1[^>]*>\s*dsh-workflow-gate\s*<\/h1>/.test(readme)) fail("README.md missing centered title");
  if (!readme.includes("raw.githubusercontent.com/MVennn/dsh-workflow-gate/main/assets/logo.png")) fail("README.md must use raw.githubusercontent.com logo URL");
  if (!lines.some((l) => (l.match(/<img/g) || []).length >= 3)) fail("README.md badge row must be on one line");
  for (const target of linkTargets(readme)) {
    if (!/^https:\/\//.test(target) && !target.startsWith("#")) fail("README.md link must be absolute: " + target);
  }

  for (const rel of walk(".", (p) => p.endsWith(".md"))) {
    const text = read(rel).replace(/\r\n/g, "\n");
    for (const raw of linkTargets(text)) {
      const target = raw.replace(/^<|>$/g, "").trim();
      if (!target || /^(https?:|mailto:|tel:|data:|#)/.test(target)) continue;
      const clean = decodeURIComponent(target.split("#")[0].split("?")[0]);
      if (!clean) continue;
      const dest = clean.startsWith("/") ? resolve(ROOT, clean.slice(1)) : resolve(ROOT, dirname(rel), clean);
      if (!existsSync(dest)) fail("broken markdown link in " + rel + ": " + target);
    }
  }

  const docsIndex = read("docs/README.md");
  for (const rel of walk("docs", (p) => p.endsWith(".md"))) {
    if (rel === "docs/README.md") continue;
    const local = rel.slice("docs/".length);
    if (!docsIndex.includes(local)) fail("docs/README.md does not index " + local);
  }

  const logo = png("assets/logo.png");
  if (!logo || logo.w !== 512 || logo.h !== 512 || logo.colorType !== 6) fail("assets/logo.png must be 512x512 RGBA");
  const social = png("assets/social-preview.png");
  if (!social || social.w !== 1280 || social.h !== 640) fail("assets/social-preview.png must be 1280x640");
  const icon = png("assets/icon.png");
  if (!icon || icon.w !== 512 || icon.h !== 512) fail("assets/icon.png must be 512x512");

  const localPath = /(?:^|[\s"\x27(])[A-Za-z]:[\\/](?:Users|Project|Program)|\/Users\/|\/home\//;
  for (const rel of walk(".", (p) => /\.(md|mjs|js|json|yml|yaml|txt|svg)$/.test(p))) {
    if (localPath.test(read(rel))) fail("local absolute path found in " + rel);
  }
  return errors;
}

function main() {
  const errors = checkFacade();
  const budgetTest = read("tests/prompt-budget.test.mjs");
  if (!/Object\.entries\(PROMPT_BUDGETS\)/.test(budgetTest) || /const budgets =/.test(budgetTest)) {
    errors.push("tests/prompt-budget.test.mjs must consume lib/anchor-text.js PROMPT_BUDGETS as the single budget source");
  }
  for (const e of errors) console.error("[ci] " + e);
  const test = spawnSync(process.execPath, ["--test", ...TEST_FILES], { cwd: ROOT, stdio: "inherit" });
  if (test.status !== 0) console.error("[ci] tests failed with exit " + test.status);
  if (errors.length || test.status !== 0) process.exit(1);
  console.log("[ci] OK — facade, links, docs index, assets, syntax and tests are clean");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
