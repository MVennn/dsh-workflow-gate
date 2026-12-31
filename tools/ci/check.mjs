import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { PERSONA_PREFIX, FULL_FINAL_SKELETON_HEAD, FINAL_SECTION_TITLES, anchorText } from "../../lib/anchor-text.js";
import { tagged, GATES } from "../../lib/rules-manifest.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const README_SECTIONS = ["这是什么", "环境要求", "安装", "效果", "卸载", "备用模式（CDP）", "反馈", "免责声明", "开源鸣谢", "许可证"];
const TEST_FILES = readdirSync(join(ROOT, "tests"))
  .filter((f) => f.endsWith(".test.mjs")).sort().map((f) => "tests/" + f);
const REQUIRED_FILES = [
  "package.json", "cordis.patch.yml", "lib/index.js", "skills/workflow-gate/SKILL.md",
  "README.md", "LICENSE", "CHANGELOG.md", "CONTRIBUTING.md", "SECURITY.md", "NOTICE.md",
  "docs/README.md", "docs/DETAIL.md", "assets/icon.svg", "assets/icon.png", "assets/icon.ico",
  "assets/logo.png", "assets/social-preview.png", ".github/workflows/ci.yml", ".github/workflows/release-market-sync.yml",
  "tools/release/market-sync.mjs", "docs/RELEASE-AUTOMATION.md",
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

const TICK = String.fromCharCode(96);

function isLineBreakChar(ch) {
  return ch === "\n" || ch === "\r" || ch === "\u2028" || ch === "\u2029";
}

function readJsString(src, start) {
  const quote = src[start];
  let i = start + 1;
  while (i < src.length) {
    const ch = src[i];
    if (ch === "\\") {
      i += src[i + 1] === "\r" && src[i + 2] === "\n" ? 3 : 2;
      continue;
    }
    if (ch === quote) return { value: src.slice(start + 1, i), end: i + 1 };
    if (ch === "\n" || ch === "\r") break;
    i++;
  }
  return { value: src.slice(start + 1, i), end: i };
}

function skipJsTemplateExpression(src, start) {
  let i = start;
  let depth = 1;
  while (i < src.length) {
    const ch = src[i];
    if (ch === "'" || ch === '"') { i = readJsString(src, i).end; continue; }
    if (ch === TICK) { i = skipJsTemplate(src, i); continue; }
    if (ch === "/" && src[i + 1] === "/") { i += 2; while (i < src.length && !isLineBreakChar(src[i])) i++; continue; }
    if (ch === "/" && src[i + 1] === "*") { i += 2; while (i < src.length && !(src[i] === "*" && src[i + 1] === "/")) i++; i += 2; continue; }
    if (ch === "{") { depth++; i++; continue; }
    if (ch === "}") { depth--; i++; if (depth === 0) return i; continue; }
    i++;
  }
  return i;
}

function skipJsTemplate(src, start) {
  let i = start + 1;
  while (i < src.length) {
    const ch = src[i];
    if (ch === "\\") { i += 2; continue; }
    if (ch === TICK) return i + 1;
    if (ch === "$" && src[i + 1] === "{") { i = skipJsTemplateExpression(src, i + 2); continue; }
    i++;
  }
  return i;
}

function skipJsRegex(src, start) {
  let i = start + 1;
  let inClass = false;
  while (i < src.length) {
    const ch = src[i];
    if (ch === "\\") { i += 2; continue; }
    if (isLineBreakChar(ch)) return -1;
    if (ch === "[") inClass = true;
    else if (ch === "]") inClass = false;
    else if (ch === "/" && !inClass) {
      i++;
      while (i < src.length && /[A-Za-z]/.test(src[i])) i++;
      return i;
    }
    i++;
  }
  return -1;
}

function regexAllowedAfter(prev) {
  if (!prev) return true;
  if (prev.t === "id") {
    return ["return", "throw", "case", "delete", "void", "typeof", "instanceof", "in", "of", "new", "do", "else", "yield", "await"].includes(prev.v);
  }
  if (prev.t === "punct") return prev.v !== ")" && prev.v !== "]" && prev.v !== "}";
  return false;
}

function tokenizeJs(src) {
  const tokens = [];
  let i = 0;
  let sawNewline = false;
  const push = (t, v) => { tokens.push({ t, v, nl: sawNewline }); sawNewline = false; };
  if (src.startsWith("#!")) { while (i < src.length && !isLineBreakChar(src[i])) i++; }
  while (i < src.length) {
    const ch = src[i];
    if (isLineBreakChar(ch)) { sawNewline = true; i++; continue; }
    if (/\s/.test(ch)) { i++; continue; }
    if (ch === "/" && src[i + 1] === "/") { i += 2; while (i < src.length && !isLineBreakChar(src[i])) i++; continue; }
    if (ch === "/" && src[i + 1] === "*") {
      i += 2;
      while (i < src.length && !(src[i] === "*" && src[i + 1] === "/")) { if (isLineBreakChar(src[i])) sawNewline = true; i++; }
      i += 2;
      continue;
    }
    if (ch === "'" || ch === '"') { const r = readJsString(src, i); push("str", r.value); i = r.end; continue; }
    if (ch === TICK) { i = skipJsTemplate(src, i); push("tmpl", TICK); continue; }
    if (ch === "/" && regexAllowedAfter(tokens[tokens.length - 1])) {
      const end = skipJsRegex(src, i);
      if (end !== -1) { push("regex", src.slice(i, end)); i = end; continue; }
    }
    if (/[A-Za-z_$]/.test(ch) || ch.charCodeAt(0) >= 128) {
      let j = i + 1;
      while (j < src.length && (/[A-Za-z0-9_$]/.test(src[j]) || src[j].charCodeAt(0) >= 128)) j++;
      push("id", src.slice(i, j));
      i = j;
      continue;
    }
    if (/[0-9]/.test(ch) || (ch === "." && /[0-9]/.test(src[i + 1] || ""))) {
      let j = i + 1;
      while (j < src.length && /[0-9A-Za-z_.]/.test(src[j])) j++;
      push("num", src.slice(i, j));
      i = j;
      continue;
    }
    push("punct", ch);
    i++;
  }
  return tokens;
}

function exportedNames(source) {
  const tokens = tokenizeJs(source);
  const names = new Set();
  const imported = new Set();
  const len = tokens.length;
  const isPunct = (tk, v) => !!tk && tk.t === "punct" && tk.v === v;
  const isId = (tk, v) => !!tk && tk.t === "id" && (v === undefined || tk.v === v);
  const isSpreadAt = (i) => isPunct(tokens[i], ".") && isPunct(tokens[i + 1], ".") && isPunct(tokens[i + 2], ".");
  const afterPropertyDot = (i) => isPunct(tokens[i - 1], ".");

  function parseImportClause(i) {
    if (i >= len) return i;
    if (tokens[i].t === "str") return i + 1;
    if (tokens[i].t === "id") {
      imported.add(tokens[i].v);
      i++;
      if (isPunct(tokens[i], ",")) i++;
    }
    if (isPunct(tokens[i], "*")) {
      i++;
      if (isId(tokens[i], "as")) {
        i++;
        if (tokens[i] && tokens[i].t === "id") { imported.add(tokens[i].v); i++; }
      }
    } else if (isPunct(tokens[i], "{")) {
      i++;
      while (i < len && !isPunct(tokens[i], "}")) {
        if (isPunct(tokens[i], ",")) { i++; continue; }
        const first = tokens[i];
        i++;
        if (!first || !(first.t === "id" || first.t === "str")) continue;
        let local = first.v;
        if (isId(tokens[i], "as")) {
          i++;
          if (tokens[i] && (tokens[i].t === "id" || tokens[i].t === "str")) { local = tokens[i].v; i++; }
          else local = null;
        }
        if (local !== null) imported.add(local);
      }
      if (isPunct(tokens[i], "}")) i++;
    }
    if (isId(tokens[i], "from")) i++;
    if (tokens[i] && tokens[i].t === "str") i++;
    return i;
  }

  function canEndExpression(tk) {
    if (!tk) return false;
    if (tk.t === "punct") return tk.v === ")" || tk.v === "]" || tk.v === "}";
    if (tk.t !== "id") return true;
    return !["return", "throw", "case", "delete", "void", "typeof", "instanceof", "in", "of", "new", "do", "else", "yield", "await", "async", "function", "class", "const", "let", "var", "import", "export", "extends", "default", "from", "as", "static", "get", "set", "if", "for", "while", "switch", "try", "catch", "finally", "with"].includes(tk.v);
  }

  function startsStatement(tk) {
    return tk.t === "id" && ["export", "import", "const", "let", "var", "function", "class", "async", "if", "for", "while", "do", "switch", "try", "with", "return", "throw", "debugger", "break", "continue"].includes(tk.v);
  }

  function skipInitializer(i) {
    let depth = 0;
    while (i < len) {
      const tk = tokens[i];
      if (tk.t === "punct") {
        if (tk.v === "(" || tk.v === "[" || tk.v === "{") { depth++; i++; continue; }
        if (tk.v === ")" || tk.v === "]" || tk.v === "}") {
          if (depth === 0) break;
          depth--;
          i++;
          continue;
        }
        if (depth === 0 && (tk.v === "," || tk.v === ";")) break;
        i++;
        continue;
      }
      if (depth === 0 && tk.nl && canEndExpression(tokens[i - 1]) && startsStatement(tk)) break;
      i++;
    }
    return i;
  }

  function skipPatternDefault(i) {
    let depth = 0;
    while (i < len) {
      const tk = tokens[i];
      if (tk.t === "punct") {
        if (tk.v === "(" || tk.v === "[" || tk.v === "{") { depth++; i++; continue; }
        if (tk.v === ")" || tk.v === "]" || tk.v === "}") {
          if (depth === 0) break;
          depth--;
          i++;
          continue;
        }
        if (depth === 0 && tk.v === ",") break;
      }
      i++;
    }
    return i;
  }

  function skipBalanced(i) {
    const open = tokens[i].v;
    const close = open === "{" ? "}" : open === "[" ? "]" : ")";
    let depth = 0;
    while (i < len) {
      const tk = tokens[i];
      if (tk.t === "punct") {
        if (tk.v === open) depth++;
        else if (tk.v === close) { depth--; i++; if (depth === 0) return i; continue; }
      }
      i++;
    }
    return i;
  }

  function parseObjectPattern(i) {
    while (i < len && !isPunct(tokens[i], "}")) {
      if (isPunct(tokens[i], ",")) { i++; continue; }
      const start = i;
      if (isSpreadAt(i)) { i = parseBindingPattern(i + 3); continue; }
      let keyName = null;
      const key = tokens[i];
      if (isPunct(key, "[")) {
        i = skipBalanced(i);
      } else {
        if (key.t === "id" || key.t === "str" || key.t === "num") keyName = key.v;
        i++;
      }
      if (isPunct(tokens[i], ":")) {
        i++;
        i = parseBindingPattern(i);
      } else if (keyName !== null) {
        names.add(keyName);
      }
      if (isPunct(tokens[i], "=")) i = skipPatternDefault(i + 1);
      if (isPunct(tokens[i], ",")) i++;
      else if (i === start) i++;
    }
    return isPunct(tokens[i], "}") ? i + 1 : i;
  }

  function parseArrayPattern(i) {
    while (i < len && !isPunct(tokens[i], "]")) {
      if (isPunct(tokens[i], ",")) { i++; continue; }
      const start = i;
      if (isSpreadAt(i)) { i = parseBindingPattern(i + 3); continue; }
      i = parseBindingPattern(i);
      if (isPunct(tokens[i], "=")) i = skipPatternDefault(i + 1);
      if (isPunct(tokens[i], ",")) i++;
      else if (i === start) i++;
    }
    return isPunct(tokens[i], "]") ? i + 1 : i;
  }

  function parseBindingPattern(i) {
    if (i >= len) return i;
    const tk = tokens[i];
    if (tk.t === "id") { names.add(tk.v); return i + 1; }
    if (isPunct(tk, "{")) return parseObjectPattern(i + 1);
    if (isPunct(tk, "[")) return parseArrayPattern(i + 1);
    return i + 1;
  }

  function parseVariableDeclarators(i) {
    if (i >= len) return i;
    i = parseBindingPattern(i);
    while (i < len) {
      const start = i;
      if (isPunct(tokens[i], "=")) i = skipInitializer(i + 1);
      if (isPunct(tokens[i], ",")) {
        i++;
        i = parseBindingPattern(i);
        continue;
      }
      if (isPunct(tokens[i], ";")) return i + 1;
      if (i === start) break;
      return i;
    }
    return i;
  }

  function parseExportList(i) {
    i++;
    const entries = [];
    while (i < len && !isPunct(tokens[i], "}")) {
      if (isPunct(tokens[i], ",")) { i++; continue; }
      const localTok = tokens[i];
      if (!localTok || !(localTok.t === "id" || localTok.t === "str")) { i++; continue; }
      i++;
      let exported = localTok.v;
      let hadAs = false;
      if (isId(tokens[i], "as")) {
        hadAs = true;
        i++;
        const aliasTok = tokens[i];
        if (aliasTok && (aliasTok.t === "id" || aliasTok.t === "str")) { exported = aliasTok.v; i++; }
        else continue;
      }
      entries.push({ local: localTok.v, exported, hadAs });
    }
    if (isPunct(tokens[i], "}")) i++;
    if (isId(tokens[i], "from")) {
      i++;
      if (tokens[i] && tokens[i].t === "str") i++;
      for (const e of entries) if (e.hadAs && e.exported !== e.local) names.add(e.exported);
      return i;
    }
    for (const e of entries) if (!imported.has(e.local)) names.add(e.exported);
    return i;
  }

  function parseExportStatement(i) {
    if (i >= len) return i;
    const first = tokens[i];
    if (isId(first, "default")) { names.add("default"); return i + 1; }
    let kw = first;
    if (isId(first, "async") && isId(tokens[i + 1], "function")) { kw = tokens[i + 1]; i++; }
    if (isId(kw, "function")) {
      i++;
      if (isPunct(tokens[i], "*")) i++;
      if (tokens[i] && tokens[i].t === "id") { names.add(tokens[i].v); i++; }
      return i;
    }
    if (isId(kw, "class")) {
      i++;
      if (tokens[i] && tokens[i].t === "id") { names.add(tokens[i].v); i++; }
      return i;
    }
    if (isId(kw, "const") || isId(kw, "let") || isId(kw, "var")) return parseVariableDeclarators(i + 1);
    if (isPunct(first, "*")) {
      i++;
      if (isId(tokens[i], "as")) {
        i++;
        if (tokens[i] && (tokens[i].t === "id" || tokens[i].t === "str")) { names.add(tokens[i].v); i++; }
      }
      return i;
    }
    if (isPunct(first, "{")) return parseExportList(i);
    return i;
  }

  let i = 0;
  let depth = 0;
  while (i < len) {
    const tk = tokens[i];
    if (tk.t === "punct") {
      if (tk.v === "{" || tk.v === "(" || tk.v === "[") depth++;
      else if (tk.v === "}" || tk.v === ")" || tk.v === "]") depth = Math.max(0, depth - 1);
      i++;
      continue;
    }
    if (depth === 0 && tk.t === "id" && tk.v === "import" && !afterPropertyDot(i) && !isPunct(tokens[i + 1], "(") && !isPunct(tokens[i + 1], ".")) {
      i = parseImportClause(i + 1);
      continue;
    }
    i++;
  }

  i = 0;
  depth = 0;
  while (i < len) {
    const tk = tokens[i];
    if (tk.t === "punct") {
      if (tk.v === "{" || tk.v === "(" || tk.v === "[") depth++;
      else if (tk.v === "}" || tk.v === ")" || tk.v === "]") depth = Math.max(0, depth - 1);
      i++;
      continue;
    }
    if (depth === 0 && tk.t === "id" && tk.v === "export" && !afterPropertyDot(i)) {
      i = parseExportStatement(i + 1);
      continue;
    }
    i++;
  }
  return names;
}

function findDuplicateExports(sources) {
  const owners = new Map();
  for (const { file, source } of sources) {
    for (const name of exportedNames(source)) {
      if (!owners.has(name)) owners.set(name, new Set());
      owners.get(name).add(file);
    }
  }
  const duplicates = [];
  for (const [name, files] of owners) if (files.size > 1) duplicates.push({ name, files: [...files] });
  return duplicates;
}

function exportScanSelfTest() {
  const js = (...lines) => lines.join("\n");
  const cases = [
    {
      name: "两模块同名多声明 export const a=1,b=2 应检出",
      sources: [
        { file: "a.js", source: js("export const a = 1, b = 2;") },
        { file: "b.js", source: js("export const a = 3, b = 4;") },
      ],
      expected: ["a", "b"],
    },
    {
      name: "对象解构导出（别名/默认值/嵌套/剩余）应检出",
      sources: [
        { file: "a.js", source: js("const obj = {}; export const { left, right: alias = 1, nested: { deep = 2 } = {}, ...rest } = obj;") },
        { file: "b.js", source: js("const obj = {}; export const { left, right: alias = 3, nested: { deep = 4 } = {}, ...rest } = obj;") },
      ],
      expected: ["alias", "deep", "left", "rest"],
    },
    {
      name: "数组解构导出（空洞/默认值/嵌套/剩余）应检出",
      sources: [
        { file: "a.js", source: js("const xs = []; export const [first, , third = 1, [fourth], ...tail] = xs;") },
        { file: "b.js", source: js("const xs = []; export const [first, , third = 2, [fourth], ...tail] = xs;") },
      ],
      expected: ["first", "fourth", "tail", "third"],
    },
    {
      name: "export { a, b } 本地导出列表应检出",
      sources: [
        { file: "a.js", source: js("const a = 1; let b = 2; export { a, b };") },
        { file: "b.js", source: js("let a = 3; const b = 4; export { a, b };") },
      ],
      expected: ["a", "b"],
    },
    {
      name: "export { x as y } 应按导出别名 y 检出",
      sources: [
        { file: "a.js", source: js("const x = 1; export { x as y };") },
        { file: "b.js", source: js("const x = 2; export { x as y };") },
      ],
      expected: ["y"],
    },
    {
      name: "跨形态同名：声明 const y 与 export { x as y } 应检出",
      sources: [
        { file: "a.js", source: js("export const y = 1;") },
        { file: "b.js", source: js("const x = 2; export { x as y };") },
      ],
      expected: ["y"],
    },
    {
      name: "function/async function/class/生成器导出应检出",
      sources: [
        { file: "a.js", source: js("export function fn() {}", "export async function afn() {}", "export function* gen() {}", "export async function* agen() {}", "export class Box {}") },
        { file: "b.js", source: js("export function fn() {}", "export async function afn() {}", "export function* gen() {}", "export async function* agen() {}", "export class Box {}") },
      ],
      expected: ["Box", "afn", "agen", "fn", "gen"],
    },
    {
      name: "export default 按名 default 检出且不把本地函数名当导出名",
      sources: [
        { file: "a.js", source: js("export default function leftName() {}") },
        { file: "b.js", source: js("export default function rightName() {}") },
      ],
      expected: ["default"],
    },
    {
      name: "export * from 无名忽略；export * as ns 别名应检出",
      sources: [
        { file: "a.js", source: js("export * from './x.js';", "export * as sharedNs from './y.js';") },
        { file: "b.js", source: js("export * from './z.js';", "export * as sharedNs from './w.js';") },
      ],
      expected: ["sharedNs"],
    },
    {
      name: "export { x as y } from 重命名转出应按导出别名检出",
      sources: [
        { file: "a.js", source: js("export { x as y } from './m.js';") },
        { file: "b.js", source: js("export { z as y } from './n.js';") },
      ],
      expected: ["y"],
    },
    {
      name: "单模块多种导出形态不误报",
      sources: [
        { file: "only.js", source: js("const a = 1, b = 2; export { a, b as bee };", "export const c = 1, d = 2;", "export const { e, f: g = 1 } = obj;", "export function h() {}", "export class K {}", "export function* gen() {}", "export default function named() {}", "export * from './m.js';") },
      ],
      expected: [],
    },
    {
      name: "两模块导出名互不重叠不误报",
      sources: [
        { file: "a.js", source: js("export const alpha = 1, beta = 2;", "export { alpha as gamma };") },
        { file: "b.js", source: js("export const delta = 1;", "export function epsilon() {}") },
      ],
      expected: [],
    },
    {
      name: "同名本地变量用不同别名导出不误报",
      sources: [
        { file: "a.js", source: js("const x = 1; export { x as alpha };") },
        { file: "b.js", source: js("const x = 2; export { x as beta };") },
      ],
      expected: [],
    },
    {
      name: "注释/字符串/模板/正则/属性名中的 export 字样不算导出",
      sources: [
        { file: "a.js", source: js("// export const ghost = 1;", "/* export function ghost2() {} */", "const text = 'export const ghost3 = 1;';", "const tpl = " + TICK + "export const ghost4 = 1;" + TICK + ";", "const re = /export\\s+const\\s+ghost6/;", "const obj = { export: 1 }; obj.export = 2;", "export const real = 1;") },
        { file: "b.js", source: js("const text = \"export { real }\";", "export const realB = 2;") },
      ],
      expected: [],
    },
    {
      name: "同名同义转发重导出与 import 后 re-export 不误报",
      sources: [
        { file: "origin.js", source: js("export const Config = 1;") },
        { file: "facade.js", source: js("import { Config } from './origin.js';", "export { Config };") },
        { file: "facade2.js", source: js("export { Config } from './origin.js';") },
      ],
      expected: [],
    },
  ];
  const failures = [];
  for (const c of cases) {
    const actual = findDuplicateExports(c.sources).map((d) => d.name).sort();
    const expected = [...c.expected].sort();
    if (actual.join("\u0000") !== expected.join("\u0000")) {
      failures.push(c.name + "：期望 [" + expected.join(", ") + "]，实际 [" + actual.join(", ") + "]");
    }
  }
  return failures;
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

  const libSources = readdirSync(join(ROOT, "lib"))
    .filter((f) => f.endsWith(".js"))
    .sort()
    .map((f) => ({ file: "lib/" + f, source: read("lib/" + f) }));
  for (const { name, files } of findDuplicateExports(libSources)) {
    fail("导出名重复: " + name + " → " + files.join(", "));
  }
  for (const problem of exportScanSelfTest()) fail("导出解析自测失败: " + problem);

  const pkg = JSON.parse(read("package.json"));
  const pkgChecks = [
    ["name", pkg.name === "dsh-workflow-gate"],
    ["engines.dsh", pkg.engines && pkg.engines.dsh === ">=0.4.1-alpha.1 <0.5.0-0"],
    ["dsh.bundle.patch", pkg.dsh && pkg.dsh.bundle && pkg.dsh.bundle.patch === "./cordis.patch.yml"],
    ["exports", pkg.exports && pkg.exports["."] === "./lib/index.js"],
    ["exports.client", pkg.exports && pkg.exports["./client"] === "./client.js"],
    ["dsh.client", pkg.dsh && pkg.dsh.client && pkg.dsh.client.platform === "web"],
    ["scripts.check", pkg.scripts && pkg.scripts.check === "node tools/ci/check.mjs"],
    ["README.zh.md in files", Array.isArray(pkg.files) && !pkg.files.includes("README.zh.md")]
  ];
  for (const [name, ok] of pkgChecks) if (!ok) fail("package.json check failed: " + name);

  const patch = read("cordis.patch.yml");
  for (const needle of ["id: workflow-gate", "name: dsh-workflow-gate", "@deepseek-ai/dsh-agent-preset", "id: workflow-gate", "name: '三段式工作流门面'", "id: tool-cua", "name: '@deepseek-ai/dsh-tool-cua'", "exposedTool: cua_run_code"]) {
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
