import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkFacade } from '../tools/ci/check.mjs';

test('repository facade validates', () => { assert.deepEqual(checkFacade(), []); });

test('SKILL 正本含规则摘要关键锚点', () => {
  const skill = readFileSync(new URL('../skills/workflow-gate/SKILL.md', import.meta.url), 'utf8');
  for (const anchor of ['G1', 'G2', 'G3', 'G4', 'G5', '完成即确认', '记忆指针', 'PTC 适配', '| 做完的标志 |', '| 最大假设 |']) {
    assert.ok(skill.includes(anchor), 'SKILL.md missing ' + anchor);
  }
});
