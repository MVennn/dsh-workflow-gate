import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { anchorText, progressText, TODO_CONFIRM_RULE } from '../lib/anchor-text.js';
import { WORKFLOW_GUIDANCE } from '../lib/index.js';

test('rule anchor explains gates for the turn', () => {
  const s = anchorText(3, '上一轮无遗漏');
  assert.match(s, /第 3 轮/);
  assert.match(s, /开工表/);
  assert.match(s, /≤40/);
  assert.match(s, /上一轮无遗漏/);
  assert.doesNotMatch(s, /YG/i);
});

test('progress anchor names step and does not count silence at zero', () => {
  const s = progressText(2, 0);
  assert.match(s, /进度锚 · 第 2 步/);
  assert.match(s, /不复述锚点/);
  assert.doesNotMatch(s, /连续/);
});

test('progress anchor reports a silence streak', () => {
  const s = progressText(4, 3);
  assert.match(s, /连续 3 步/);
});

test('todo items are confirmed as soon as each sub-task finishes', () => {
  const anchor = anchorText(1, '');
  assert.ok(anchor.includes(TODO_CONFIRM_RULE));
  assert.match(TODO_CONFIRM_RULE, /每完成一个 todo 小任务/);
  assert.match(TODO_CONFIRM_RULE, /立刻 todo_write 把它标 completed/);
  assert.match(TODO_CONFIRM_RULE, /禁止攒到最后一次性确认/);
  assert.ok(progressText(2, 0).includes(TODO_CONFIRM_RULE));
  assert.ok(progressText(4, 3).includes(TODO_CONFIRM_RULE));
  assert.ok(WORKFLOW_GUIDANCE.includes(TODO_CONFIRM_RULE));
});

test('the rulebook and preset keep the finish-and-confirm contract', () => {
  const skill = readFileSync(new URL('../skills/workflow-gate/SKILL.md', import.meta.url), 'utf8');
  assert.match(skill, /完成即确认/);
  assert.match(skill, /立刻 `todo_write` 把它标 `completed`/);
  assert.match(skill, /禁止把多个已完成项攒到收尾一次性确认/);

  const patch = readFileSync(new URL('../cordis.patch.yml', import.meta.url), 'utf8');
  assert.match(patch, /- 每完成一个 todo 小任务立刻 todo_write 把它标 completed/);
  const block = patch.slice(patch.indexOf('- id: tool-todo'));
  const config = block.slice(0, block.indexOf('- id:', 10));
  assert.match(config, /allowParallelInProgress: true/);
  assert.match(config, /reminder:\n\s+enabled: true/);
  assert.match(config, /intervalSteps: 4/);
});
