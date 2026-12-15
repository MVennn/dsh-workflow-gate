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
  // 2026-12-15 新增「边界/未验证」语义定义，SKILL body 4550→4800、raw 4650→4900，规则锚/guidance/完整修正随之小幅上调；
  // 2026-12-15 新增最终答复槽位轻定义（标题/横幅/结论与改动/验证证据/过程）：SKILL raw 4836→5119、body 4751→5034，
  // guidance 1295→1333 / 1466→1504，规则锚 801→880 / 973→1052、上一轮锚 840→919、完整修正 351→375，上限按实测上调（记于 CHANGELOG/DETAIL）。
  // 2026-12-15 新增开工复述槽位轻定义（标题/横幅，正本 SKILL §1）：SKILL raw 5119→5228、body 5034→5143，
  // guidance 1333→1402 / 1504→1573，规则锚 880→949 / 1052→1121、上一轮锚 919→988，上限按实测上调（记于 CHANGELOG/DETAIL）；完整修正未变。
  // 超出时先精炼文案，确属新口径再带理由上调并记入 CHANGELOG/DETAIL。
  // 2026-12-15 标题/横幅改为轻提醒（加「别写成时间·技能名·轮次这类流水」、举例）：SKILL raw 5228→5250、body 5143→5165，
  // guidance 1402→1433 / 1573→1604，规则锚 949→968 / 1121→1140、上一轮锚 988→1007；上限按实测上调（记于 CHANGELOG/DETAIL）；完整修正未变。
  const budgets = {
    guidanceStd: 1450, guidancePtc: 1620, persona: 300, planMode: 1750,
    anchorStd: 985, anchorPtc: 1160, anchorPrev: 1025, progress: 150, progressSilent: 165,
    todo: 77, ptcRule: 175, repairLight: 170, repairFull: 385, skillRaw: 5270, skillBody: 5185,
  };
  for (const [key, max] of Object.entries(budgets)) {
    assert.ok(measured[key] > 0 && measured[key] <= max, key + ' prompt grew past budget: ' + measured[key] + ' > ' + max);
  }
  assert.ok(measured.skillBody < measured.skillRaw, 'runtime skill body should omit frontmatter');
});
