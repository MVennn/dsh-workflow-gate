import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ASSET_NAME = "dsh-workflow-gate.tgz";
export const REPO = "MVennn/dsh-workflow-gate";
export const CATALOG_FILE = "data/plugins/MVennn__dsh-workflow-gate.yml";
export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

export function parseStableTag(value) {
  const text = String(value ?? "").trim();
  const match = /^v?(\d+\.\d+\.\d+)$/.exec(text);
  if (!match) throw new Error("expected a stable vX.Y.Z release tag, got " + JSON.stringify(value));
  return match[1];
}

export function releaseTarballUrl(repo = REPO) {
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) {
    throw new Error("invalid GitHub repository: " + repo);
  }
  return "https://github.com/" + repo + "/releases/latest/download/" + ASSET_NAME;
}

export function updateCatalogText(yaml, url = releaseTarballUrl()) {
  if (typeof yaml !== "string") throw new Error("catalog must be text");
  const newline = yaml.includes("\r\n") ? "\r\n" : "\n";
  const lines = yaml.split(/\r?\n/);
  const hits = [];
  for (let index = 0; index < lines.length; index += 1) {
    if (/^tarball\s*:/.test(lines[index])) hits.push(index);
  }
  if (hits.length > 1) throw new Error("catalog has more than one top-level tarball field");
  if (hits.length === 1) {
    lines[hits[0]] = "tarball: " + url;
  } else {
    let at = lines.length;
    while (at > 0 && lines[at - 1].trim() === "") at -= 1;
    lines.splice(at, 0, "tarball: " + url);
  }
  const result = lines.join(newline);
  return result.endsWith(newline) ? result : result + newline;
}

export function validatePackageManifest(pkg, tag) {
  if (pkg?.name !== "dsh-workflow-gate") throw new Error("package name must be dsh-workflow-gate");
  const version = parseStableTag(tag);
  if (pkg.version !== version) {
    throw new Error("package version " + pkg.version + " does not match Release tag " + tag);
  }
  if (!pkg.dsh?.bundle?.patch) throw new Error("package is missing dsh.bundle.patch");
  return version;
}

export function validateReleaseMetadata(meta, tag) {
  if (meta?.tagName !== tag) throw new Error("Release tag does not match " + tag);
  if (meta.isDraft !== false || meta.isPrerelease !== false) {
    throw new Error("Release must be published and stable (not draft or prerelease)");
  }
  return true;
}

function runNpm(args, options) {
  if (process.platform !== "win32") return execFileSync("npm", args, options);
  // npm.cmd is a batch shim. Let cmd.exe run it without shell:true, so Node
  // quotes argument paths and does not emit the DEP0190 shell warning.
  return execFileSync(process.env.ComSpec || "cmd.exe", ["/d", "/s", "/c", "npm.cmd", ...args], options);
}

export function buildReleaseAsset({ root = REPO_ROOT, outDir, tag }) {
  const packageRoot = path.resolve(root);
  const pkg = JSON.parse(readFileSync(path.join(packageRoot, "package.json"), "utf8"));
  const version = validatePackageManifest(pkg, tag);
  const targetDir = path.resolve(outDir ?? path.join(packageRoot, "dist"));
  mkdirSync(targetDir, { recursive: true });
  const temporary = mkdtempSync(path.join(tmpdir(), "dsh-workflow-gate-pack-"));

  try {
    const raw = runNpm(["pack", "--json", "--ignore-scripts", "--pack-destination", temporary], {
      cwd: packageRoot,
      encoding: "utf8",
      maxBuffer: 16 * 1024 * 1024
    });
    const parsed = JSON.parse(raw);
    const packed = Array.isArray(parsed) ? parsed[0] : parsed;
    if (!packed?.filename) throw new Error("npm pack did not return a tarball filename");

    const packedFile = path.join(temporary, packed.filename);
    const packedManifest = JSON.parse(execFileSync("tar", ["-xOf", packedFile, "package/package.json"], {
      encoding: "utf8",
      maxBuffer: 16 * 1024 * 1024
    }));
    validatePackageManifest(packedManifest, tag);

    const assetPath = path.join(targetDir, ASSET_NAME);
    copyFileSync(packedFile, assetPath);
    return {
      assetName: ASSET_NAME,
      assetPath,
      files: Array.isArray(packed.files) ? packed.files.length : null,
      sha256: createHash("sha256").update(readFileSync(assetPath)).digest("hex"),
      size: statSync(assetPath).size,
      tag,
      version
    };
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
}

function requireStableRelease(tag, repo) {
  const raw = execFileSync("gh", ["release", "view", tag, "--repo", repo, "--json", "tagName,isDraft,isPrerelease"], {
    encoding: "utf8",
    env: process.env
  });
  const metadata = JSON.parse(raw);
  validateReleaseMetadata(metadata, tag);
  return metadata;
}

function parseFlags(args) {
  const flags = {};
  for (let index = 0; index < args.length; index += 2) {
    const key = args[index];
    const value = args[index + 1];
    if (!key?.startsWith("--") || value === undefined) throw new Error("expected --key value pairs");
    const name = key.slice(2).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
    flags[name] = value;
  }
  return flags;
}

function main() {
  const command = process.argv[2];
  const flags = parseFlags(process.argv.slice(3));

  if (command === "build") {
    if (!flags.tag) throw new Error("build requires --tag");
    const result = buildReleaseAsset({ root: flags.root ?? REPO_ROOT, outDir: flags.outDir, tag: flags.tag });
    process.stdout.write(JSON.stringify(result, null, 2) + "\n");
    return;
  }
  if (command === "catalog") {
    if (!flags.file) throw new Error("catalog requires --file");
    const before = readFileSync(flags.file, "utf8");
    const after = updateCatalogText(before, releaseTarballUrl(flags.repo ?? REPO));
    if (before !== after) writeFileSync(flags.file, after, "utf8");
    process.stdout.write((before === after ? "unchanged " : "updated ") + flags.file + "\n");
    return;
  }
  if (command === "verify-release") {
    if (!flags.tag) throw new Error("verify-release requires --tag");
    if (!flags.repo) throw new Error("verify-release requires --repo");
    requireStableRelease(flags.tag, flags.repo);
    process.stdout.write("stable release " + flags.tag + "\n");
    return;
  }
  throw new Error("usage: market-sync.mjs <build|catalog|verify-release> [--key value]");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
