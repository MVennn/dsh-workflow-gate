import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { anchorText, OPENING_TABLE_LITERAL, COMPACT_RULES, FINAL_SECTION_TITLES, FINAL_SKELETON_LITERAL, FULL_FINAL_SKELETON_HEAD, PERSONA_PREFIX, finalFormatIssues, finalRepairText } from '../lib/anchor-text.js';
import { GATES, tagged } from '../lib/rules-manifest.js';
import { WORKFLOW_GUIDANCE, COMPACT_HEADER } from '../lib/index.js';
import { OPENING_FIELDS } from '../lib/format-guards.js';

// 交接 §继续优化 第 1 项：SKILL 正本与紧凑摘要/格式门禁的逐字契约。
// 任一面的模板字段、分隔行或骨架顺序漂移，CI 立即失败；不改 persona 预算。
const skill = readFileSync(new URL('../skills/workflow-gate/SKILL.md', import.meta.url), 'utf8');

test('SKILL G2 locked template equals OPENING_TABLE_LITERAL field-by-field', () => {
  const fenced = /```markdown\r?\n([\s\S]*?)```/.exec(skill);
  assert.ok(fenced, 'SKILL missing fenced opening template');
  const table = fenced[1].replace(/\r\n?/g, '\n').split('\n').filter((l) => l.startsWith('| '));
  const normalized = table.map((line, idx) => (idx < 2 ? line : line.replace(/^(\| [^|]+ \| ).*(\|)$/, '$1… $2'))).join('\n');
  assert.equal(normalized, OPENING_TABLE_LITERAL, 'SKILL opening template drifted from OPENING_TABLE_LITERAL');
  assert.ok(WORKFLOW_GUIDANCE.includes(OPENING_TABLE_LITERAL));
  assert.deepEqual(OPENING_FIELDS, OPENING_TABLE_LITERAL.split('\n').slice(2).map((l) => l.replace(/^\| ([^|]+) \| … \|$/, '$1')),
    'OPENING_FIELDS drifted from OPENING_TABLE_LITERAL');
  for (const [name, text] of [
    ['anchor', anchorText(1, '')],
    ['COMPACT_HEADER', COMPACT_HEADER],
    ['persona', PERSONA_PREFIX],
  ]) assert.ok(text.includes(OPENING_TABLE_LITERAL), name + ' missing OPENING_TABLE_LITERAL');
});

test('G5 final skeleton order is single-sourced across SKILL, compact summary and format gate', () => {
  const skeletonLine = skill.split(/\r?\n/).find((l) => l.startsWith('- 最终答复首字符'));
  assert.ok(skeletonLine, 'SKILL G5 skeleton line missing');
  const titles = [...skeletonLine.split('；')[0].matchAll(/## ([^`（]+)/g)].map((m) => m[1].trim().replace(/`.*$/, ''));
  assert.deepEqual(titles, FINAL_SECTION_TITLES, 'SKILL G5 skeleton drifted from FINAL_SECTION_TITLES');
  assert.ok(COMPACT_RULES.includes(FINAL_SKELETON_LITERAL), 'compact summary drifted from FINAL_SECTION_TITLES');
  assert.ok(COMPACT_HEADER.includes(FINAL_SKELETON_LITERAL), 'COMPACT_HEADER drifted from FINAL_SECTION_TITLES');
  const yaml = readFileSync(new URL('../cordis.patch.yml', import.meta.url), 'utf8');
  const personaBlock = yaml.split(/\r?\n/).filter((l) => /^ {16}/.test(l)).map((l) => l.slice(16)).join('\n');
  assert.ok(personaBlock.includes(FINAL_SKELETON_LITERAL), 'persona prefix drifted from FINAL_SECTION_TITLES');
  const anchor = anchorText(1, '');
  const anchorLine = anchor.split(/\r?\n/).find((l) => l.startsWith(tagged(GATES.FINALIZE) + ' 收尾：'));
  assert.ok(anchorLine, 'rule anchor G5 line missing');
  assert.ok(anchorLine.includes(FULL_FINAL_SKELETON_HEAD), 'rule anchor G5 skeleton must be generated from FULL_FINAL_SKELETON_HEAD');
  const anchorSkeleton = [...anchorLine.matchAll(/## ([^`（；→]+)/g)].map((m) => m[1].trim());
  assert.deepEqual(anchorSkeleton, FINAL_SECTION_TITLES, 'rule anchor drifted from FINAL_SECTION_TITLES');
  assert.equal(FULL_FINAL_SKELETON_HEAD, '骨架 # 标题 → > 横幅 → --- → ## ' + FINAL_SECTION_TITLES.join(' → 独立 --- → ## '), 'FULL_FINAL_SKELETON_HEAD drifted from FINAL_SECTION_TITLES');
  const issues = finalFormatIssues('# 话题\n\n> 横幅\n\n---\n\n## 结论与改动\nx\n\n---\n\n## 验证证据\nx', { requireSections: true });
  assert.ok(issues.some((msg) => msg.includes('顺序：' + FINAL_SKELETON_LITERAL)), 'format gate order drifted from FINAL_SECTION_TITLES');
  assert.equal((skeletonLine.split('；')[0].match(/独立 `---`/g) || []).length, FINAL_SECTION_TITLES.length,
    'SKILL G5 skeleton separator count drifted from FINAL_SECTION_TITLES');
  const recovery = finalRepairText(['横幅后须用独立 "---" 分隔'], 2, true);
  assert.deepEqual([...recovery.matchAll(/## ([^&`（；→\n]+)/g)].map((m) => m[1].trim()), FINAL_SECTION_TITLES,
    'finalRepairText FULL_FINAL_SKELETON drifted from FINAL_SECTION_TITLES');
  for (const title of FINAL_SECTION_TITLES) assert.ok(WORKFLOW_GUIDANCE.includes(title), 'guidance G5 missing ' + title);
  assert.ok(PERSONA_PREFIX.includes(FINAL_SKELETON_LITERAL), 'PERSONA_PREFIX drifted from FINAL_SECTION_TITLES');
});

test('G4 delegation semantic contract stays aligned between SKILL and compact guidance', () => {
  for (const needle of ['按收益判断', '不设默认或数量阈值', '一事一主', '不派：<原因+对象>']) {
    assert.ok(skill.includes(needle), 'SKILL G4 missing: ' + needle);
    assert.ok(WORKFLOW_GUIDANCE.includes(needle), 'compact guidance missing: ' + needle);
  }
  assert.ok(COMPACT_RULES.includes('委派判据/防重复分工见 workflow-gate 技能'));
  for (const needle of ['前 18 步每 3 步', '之后每 20 步', '不派：<原因+对象>']) {
    assert.ok(skill.includes(needle), 'SKILL G4 missing: ' + needle);
    assert.ok(WORKFLOW_GUIDANCE.includes(needle), 'compact guidance missing: ' + needle);
    assert.ok(anchorText(1, '').includes(needle), 'rule anchor missing: ' + needle);
  }
});
