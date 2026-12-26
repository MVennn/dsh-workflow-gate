import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { workflowGuidanceFor, hostProgressNotice } from '../lib/index.js';
import { anchorText, progressText, TODO_CONFIRM_RULE, PTC_ADAPTATION_RULE, delegationRecheckText, PROMPT_BUDGETS, PERSONA_PREFIX } from '../lib/anchor-text.js';
import { finalRepairText } from '../lib/format-guards.js';
import { DEEP_PTC_PRIMARY_TEXT } from '../lib/index.js';

function yamlScalar(file, marker, stopPattern) {
  const lines = readFileSync(new URL(file, import.meta.url), 'utf8').split(/\r?\n/);
  const at = lines.findIndex((line) => marker.test(line));
  assert.ok(at >= 0 && at + 1 < lines.length, 'YAML block scalar marker must exist: ' + marker);
  const indent = (lines[at + 1].match(/^\s*/) || [''])[0].length;
  const out = [];
  for (let i = at + 1; i < lines.length; i++) {
    if (stopPattern && stopPattern.test(lines[i])) break;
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
    guidancePtcFallback: workflowGuidanceFor({ deepPtc: true }).length + hostProgressNotice({}, false).length,
    guidancePtcNative: workflowGuidanceFor({ deepPtc: true }).length + hostProgressNotice({}, true).length,
    persona: yamlScalar('../cordis.patch.yml', /^\s+prefix: \|-/).length,
    planMode: yamlScalar('../cordis.patch.yml', /^\s+section: \|/, /^\s*- id: /).trim().length,
    authorityPtc: DEEP_PTC_PRIMARY_TEXT.length,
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
    delegationRecheck: delegationRecheckText(3).length,
    delegationRecheckBrief: delegationRecheckText(48).length,
  };
  // 历次实测与上限调整见 CHANGELOG.md / docs/DETAIL.md；超预算先精炼文案，确属新口径再带理由上调，并用实测更新下方 PROMPT_BUDGETS。
  assert.ok(Object.keys(measured).length === Object.keys(PROMPT_BUDGETS).length,
    'PROMPT_BUDGETS keys must cover every measured prompt surface');
  for (const [key, max] of Object.entries(PROMPT_BUDGETS)) {
    assert.ok(measured[key] > 0 && measured[key] <= max, key + ' prompt grew past budget: ' + measured[key] + ' > ' + max);
  }
  assert.ok(measured.skillBody < measured.skillRaw, 'runtime skill body should omit frontmatter');
  assert.equal(yamlScalar('../cordis.patch.yml', /^\s+prefix: \|-/), PERSONA_PREFIX,
    'cordis.patch.yml persona prefix must equal PERSONA_PREFIX');
});

test('prebuilt guidance and anchor bodies keep canonical content across calls', () => {
  const std = workflowGuidanceFor({ deepPtc: false });
  const ptc = workflowGuidanceFor({ deepPtc: true });
  assert.strictEqual(workflowGuidanceFor({ deepPtc: false }), std);
  assert.strictEqual(workflowGuidanceFor({ deepPtc: true }), ptc);
  assert.notStrictEqual(ptc, std);
  assert.ok(ptc.includes(PTC_ADAPTATION_RULE), 'PTC guidance must include the PTC rule');
  const bare = anchorText(7, '');
  assert.match(bare, /^\[workflow-gate · 第 7 轮规则锚\] 每轮归零重投；非用户发言。/);
  assert.equal(anchorText(7, '上一轮注记'), bare + '\n上一轮注记');
  assert.equal(anchorText(7, '', { deepPtc: true }).includes(PTC_ADAPTATION_RULE), true);
});
