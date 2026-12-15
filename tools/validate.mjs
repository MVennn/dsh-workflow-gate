import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function validate(root = ROOT) {
  const errs = [];
  const read = (rel) => { const p = path.join(root, rel); if (!fs.existsSync(p)) { errs.push('missing ' + rel); return ''; } return fs.readFileSync(p, 'utf8'); };
  let pkg = null; try { pkg = JSON.parse(read('package.json')); } catch { errs.push('package.json not valid JSON'); }
  if (pkg) {
    if (pkg.name !== 'dsh-yg-workflow') errs.push('package.json name');
    if (pkg.license !== 'MIT') errs.push('package.json license');
    if (!pkg.engines || !pkg.engines.dsh) errs.push('package.json engines.dsh missing');
    if (!pkg.dsh || !pkg.dsh.bundle || pkg.dsh.bundle.patch !== './cordis.patch.yml') errs.push('package.json dsh.bundle.patch');
    if (!Array.isArray(pkg.files) || !pkg.files.includes('cordis.patch.yml')) errs.push('package.json files missing cordis.patch.yml');
  }
  const patch = read('cordis.patch.yml');
  for (const s of ['- insert:', 'name: dsh-yg-workflow', "name: '@deepseek-ai/dsh-agent-preset'", 'id: yg-workflow', '- id: persona', 'prefix: |-', '@deepseek-ai/dsh-skill-filesystem', '@deepseek-ai/dsh-tool-skill']) if (!patch.includes(s)) errs.push('cordis.patch.yml missing: ' + s);
  if (patch.includes('engineering-workflow')) errs.push('cordis.patch.yml still references upstream preset');
  const lib = read('lib/index.js');
  if (!lib.includes('export function apply') || !lib.includes('ctx.systemPrompt.section')) errs.push('lib/index.js host plugin shape');
  const skill = read('skills/workflow-gate/SKILL.md');
  if (!skill.startsWith('---\nname: workflow-gate\n')) errs.push('SKILL.md frontmatter name');
  if (!skill.includes('## 1. 开工复述') || !skill.includes('## 2. 进度') || !skill.includes('## 3. 最终答复')) errs.push('SKILL.md sections');
  for (const rel of ['assets/icon.svg','assets/icon.png','assets/icon.ico','assets/social-preview.png']) read(rel);
  for (const rel of ['README.md','README.zh.md','CHANGELOG.md','CONTRIBUTING.md','SECURITY.md','LICENSE','NOTICE.md','docs/README.md','docs/DETAIL.md','.github/workflows/ci.yml']) read(rel);
  return errs;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const errs = validate();
  if (errs.length) { console.error('[validate] FAIL\n- ' + errs.join('\n- ')); process.exit(1); }
  console.log('[validate] OK — bundle patch, preset, skill and facade files present');
}
