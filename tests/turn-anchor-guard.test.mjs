import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyTurnStopGuard } from '../lib/turn-anchor.js';
import { anchorText } from '../lib/anchor-text.js';
import { WORKFLOW_GUIDANCE } from '../lib/index.js';

const LEAKED_OPENING = [
  '# 体检 · DSH 自定义层盘点与退役审计',
  '',
  '> 开工复述后发现命令条泄漏，先锁定渲染责任面。',
  '',
  '---',
  '',
  '| 做完的标志 | 最大假设 | 技能 | 取证 | 委派 |',
  '| --- | --- | --- | --- | --- |',
  '| 完成 | 假设 | workflow-gate | B | 派：先复核委派规则与相关测试 |',
  '',
  '```json',
  '{"code":"await tools.skill(name)","description":"Load workflow-gate and patch-audit skills and set todos"}',
  '```',
].join('\n');

function makeHarness() {
  const handlers = new Map();
  applyTurnStopGuard({
    on(type, handler) {
      if (!handlers.has(type)) handlers.set(type, []);
      handlers.get(type).push(handler);
    },
  });
  return { emit(type, ...args) { for (const handler of handlers.get(type) || []) handler(...args); } };
}

function assistantMessage(text) {
  return { type: 'assistant/message', data: { message: { role: 'assistant', content: [
    { type: 'reasoning', text: '想先发开工复述，再调用工具。' },
    { type: 'text', text },
  ] } } };
}

function steerText(message) {
  return message.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n');
}

test('anchor and system guidance require a genuine tool call after recap', () => {
  const s = anchorText(1, '上一轮无遗漏');
  assert.match(s, /## 开工表/);
  assert.match(s, /表含做完的标志行/);
  assert.match(s, /必须发出真实 tool call/);
  assert.match(s, /别把 run_code 贴成正文代码块/);
  assert.match(s, /正文 JSON 不算调用、不会执行/);
  assert.match(WORKFLOW_GUIDANCE, /别把 run_code 程序或参数贴成正文代码块/);
  assert.match(WORKFLOW_GUIDANCE, /正文 JSON 不算调用、不会执行/);
});

test('leaked fenced JSON after an opener triggers an explicit real-tool-call retry', () => {
  const { emit } = makeHarness();
  const steered = [];
  const session = {};
  const agent = { session, steer(message) { steered.push(message); } };
  emit('session/event', session, assistantMessage(LEAKED_OPENING));
  emit('agent/turn-stopping', { agent, turn: 1 });
  assert.equal(steered.length, 1);
  assert.equal(steered[0].role, 'user');
  const text = steerText(steered[0]);
  assert.match(text, /系统自动续轮/);
  assert.match(text, /只有正文，没有可执行的工具调用/);
  assert.match(text, /正文里的命令 JSON 不算调用/);
  assert.match(text, /真实工具调用/);
  assert.match(text, /不要把 run_code 贴成正文/);
  assert.equal(steered[0].source.kind, 'plugin:workflow-gate:turn-stopping');
  emit('agent/turn-stopping', { agent, turn: 1 });
  assert.equal(steered.length, 1, 'must not steer the same turn twice');
});

test('a real tool call clears the opening-only guard', () => {
  const { emit } = makeHarness();
  let steered = 0;
  const session = {};
  const agent = { session, steer() { steered++; } };
  emit('session/event', session, assistantMessage(LEAKED_OPENING));
  emit('session/event', session, { type: 'tool/call', data: { name: 'run_code' } });
  emit('agent/turn-stopping', { agent, turn: 2 });
  assert.equal(steered, 0);
});

test('ordinary final answer is not mistaken for an opening', () => {
  const { emit } = makeHarness();
  let steered = 0;
  const session = {};
  const agent = { session, steer() { steered++; } };
  const final = '# 完成\n\n> 已修复并验证\n\n---\n\n## 结论与改动\n\n已完成。';
  emit('session/event', session, assistantMessage(final));
  emit('agent/turn-stopping', { agent, turn: 3 });
  assert.equal(steered, 0);
});
