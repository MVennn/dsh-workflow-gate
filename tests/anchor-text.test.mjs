import { test } from 'node:test';
import assert from 'node:assert/strict';
import { anchorText, progressText } from '../lib/anchor-text.js';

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
