import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { workflowGuidanceFor } from '../lib/index.js';
import { anchorText, progressText, finalRepairText, TODO_CONFIRM_RULE, PTC_ADAPTATION_RULE } from '../lib/anchor-text.js';

function yamlScalar(file, marker) {
  const lines = readFileSync(new URL(file, import.meta.url), 'utf8').split(/\r?\n/);
  const at = lines.findIndex((line) => marker.test(line));
  assert.ok(at >= 0 && at + 1 < lines.length, 'YAML block scalar marker must exist: ' + marker);
  const indent = (lines[at + 1].match(/^\s*/) || [''])[0].length;
  const out = [];
  for (let i = at + 1; i < lines.length; i++) {
    if (!lines[i].trim()) { out.push(''); continue; }
    if ((lines[i].match(/^\s*/) || [''])[0].length < indent) break;
    out.push(lines[i].slice(indent));
  }
  return out.join('\n');
}

test('injected prompt surfaces stay within the slimmed character budgets', () => {
  const skill = readFileSync(new URL('../skills/workflow-gate/SKILL.md', import.meta.url), 'utf8');
  const skillBody = skill.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '').trim();
  const prev = '上一轮 3 次工具调用却没有四件套复述；上一轮末 2 步无进度行，本轮别继承';
  const measured = {
    guidanceStd: workflowGuidanceFor({ deepPtc: false }).length,
    guidancePtc: workflowGuidanceFor({ deepPtc: true }).length,
    persona: yamlScalar('../cordis.patch.yml', /^\s+prefix: \|-/).length,
    planMode: yamlScalar('../cordis.patch.yml', /^\s+section: \|/).length,
    anchorStd: anchorText(1, '').length,
    anchorPtc: anchorText(1, '', { deepPtc: true }).length,
    anchorPrev: anchorText(1, prev).length,
    progress: progressText(2, 0).length,
    progressSilent: progressText(4, 3).length,
    todo: TODO_CONFIRM_RULE.length,
    ptcRule: PTC_ADAPTATION_RULE.length,
    repairLight: finalRepairText(['首字符须是 "# " 一级标题'], 1, false).length,
    repairFull: finalRepairText(['横幅后须用独立 "---" 分隔'], 2, true).length,
    skillRaw: skill.length,
    skillBody: skillBody.length,
  };
  // Ceilings stay below the committed 71ddf9a baseline except repairFull (294→303: added standalone-separator skeleton).
  const budgets = {
    guidanceStd: 1300, guidancePtc: 1450, persona: 300, planMode: 1750,
    anchorStd: 780, anchorPtc: 950, anchorPrev: 815, progress: 150, progressSilent: 165,
    todo: 77, ptcRule: 175, repairLight: 170, repairFull: 308, skillRaw: 4650, skillBody: 4550,
  };
  for (const [key, max] of Object.entries(budgets)) {
    assert.ok(measured[key] > 0 && measured[key] <= max, key + ' prompt grew past budget: ' + measured[key] + ' > ' + max);
  }
  assert.ok(measured.skillBody < measured.skillRaw, 'runtime skill body should omit frontmatter');
});
