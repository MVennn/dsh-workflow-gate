import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyTurnStopGuard, installTurnAnchor } from '../lib/turn-anchor.js';
import { anchorText } from '../lib/anchor-text.js';
import { WORKFLOW_GUIDANCE } from '../lib/index.js';

const LEAKED_OPENING = [
  '# 体检 · DSH 自定义层盘点与退役审计',
  '',
  '> 开工复述后发现命令条泄漏，先锁定渲染责任面。',
  '',
  '---',
  '',
  '| 项 | 值 |',
  '| --- | --- |',
  '| 做完的标志 | 完成 |',
  '| 最大假设 | 假设 |',
  '| 技能 | workflow-gate |',
  '| 取证 | B：本地仓取证 |',
  '| 委派 | 派：先复核委派规则与相关测试 |',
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
  assert.doesNotMatch(s, /## 开工表/);
  assert.match(s, /两列五项竖排表/);
  assert.match(s, /不得横排五列/);
  assert.doesNotMatch(s, /五栏/);
  assert.match(s, /表含做完的标志行/);
  assert.match(s, /独立 --- → ## 验证证据/);
  assert.match(s, /必须发出真实 tool call/);
  assert.match(s, /别把 run_code 贴成正文代码块/);
  assert.match(s, /正文 JSON 不算调用、不会执行/);
  assert.match(WORKFLOW_GUIDANCE, /别把 run_code 程序或参数贴成正文代码块/);
  assert.match(WORKFLOW_GUIDANCE, /正文 JSON 不算调用、不会执行/);
  assert.match(WORKFLOW_GUIDANCE, /禁止横排五列/);
  assert.doesNotMatch(WORKFLOW_GUIDANCE, /五栏/);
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

test('horizontal five-column opening table is rejected with a vertical-table correction', () => {
  const { emit } = makeHarness();
  const steered = [];
  const session = {};
  const agent = { session, steer(message) { steered.push(message); } };
  const horizontal = [
    '# 开工复述',
    '',
    '> 开工表写错了排布方向。',
    '',
    '---',
    '',
    '| 做完的标志 | 最大假设 | 技能 | 取证 | 委派 |',
    '| --- | --- | --- | --- | --- |',
    '| 完成 | 假设 | workflow-gate | A | 不派：无并行块 |',
  ].join('\n');
  emit('session/event', session, assistantMessage(horizontal));
  emit('agent/turn-stopping', { agent, turn: 4 });
  assert.equal(steered.length, 1);
  assert.equal(steered[0].source.kind, 'plugin:workflow-gate:opening-format');
  const text = steerText(steered[0]);
  assert.match(text, /开工表格式不合规/);
  assert.match(text, /开工表必须两列竖排/);
  assert.match(text, /不得横排五列/);
  assert.match(text, /两列五项竖排表/);
  assert.match(text, /发出真实工具调用继续/);
  emit('agent/turn-stopping', { agent, turn: 4 });
  assert.equal(steered.length, 1, 'must not steer the same turn twice');
});

test('a heading above the opening table or a missing field is rejected too', () => {
  const { emit } = makeHarness();
  const steered = [];
  const session = {};
  const agent = { session, steer(message) { steered.push(message); } };
  const withHeading = [
    '# 开工复述',
    '',
    '> 表格上方多了一行标题。',
    '',
    '---',
    '',
    '## 开工表',
    '',
    '| 项 | 值 |',
    '| --- | --- |',
    '| 做完的标志 | 完成 |',
    '| 最大假设 | 假设 |',
    '| 技能 | workflow-gate |',
    '| 取证 | A：本地规则 |',
    '| 委派 | 不派：无并行块 |',
  ].join('\n');
  emit('session/event', session, assistantMessage(withHeading));
  emit('agent/turn-stopping', { agent, turn: 5 });
  assert.equal(steered.length, 1);
  assert.equal(steered[0].source.kind, 'plugin:workflow-gate:opening-format');
  assert.match(steerText(steered[0]), /不要写「开工表」标题行/);

  const missingField = withHeading
    .replace('## 开工表\n\n', '')
    .replace('\n| 委派 | 不派：无并行块 |', '');
  emit('session/event', session, assistantMessage(missingField));
  emit('agent/turn-stopping', { agent, turn: 6 });
  assert.equal(steered.length, 2);
  assert.equal(steered[1].source.kind, 'plugin:workflow-gate:opening-format');
  assert.match(steerText(steered[1]), /五项须按顺序各占一行/);
});

test('opening table must directly follow a blank-padded --- line', () => {
  const { emit } = makeHarness();
  const steered = [];
  const session = {};
  const agent = { session, steer(message) { steered.push(message); } };
  const valid = [
    '# 开工复述',
    '',
    '> 开工表贴近校验。',
    '',
    '---',
    '',
    '| 项 | 值 |',
    '| --- | --- |',
    '| 做完的标志 | 完成 |',
    '| 最大假设 | 假设 |',
    '| 技能 | workflow-gate |',
    '| 取证 | A：本地规则 |',
    '| 委派 | 不派：无并行块 |',
  ].join('\n');
  const cases = [
    { text: valid.replace('\n\n---\n\n| 项 | 值 |', '\n\n| 项 | 值 |'), message: /开工表须紧接在横幅后的独立一行 --- 之下/, turn: 9 },
    { text: valid.replace('\n\n---\n\n| 项 | 值 |', '\n\n---\n\n说明文字\n\n| 项 | 值 |'), message: /中间不能夹标题或说明文字/, turn: 10 },
    { text: valid.replace('\n\n---\n\n| 项 | 值 |', '\n\n### 开工表\n\n---\n\n| 项 | 值 |'), message: /不要写「开工表」标题行/, turn: 11 },
    { text: valid.replace('\n\n---\n\n| 项 | 值 |', '\n---\n\n| 项 | 值 |'), message: /开工表须紧接在横幅后的独立一行 --- 之下/, turn: 12 },
    { text: valid.replace('\n\n---\n\n| 项 | 值 |', '\n\n这里夹了一条说明。\n\n---\n\n| 项 | 值 |'), message: /横幅与独立一行 --- 之间不能夹标题或说明文字/, turn: 14 },
  ];
  for (const item of cases) {
    emit('session/event', session, assistantMessage(item.text));
    emit('agent/turn-stopping', { agent, turn: item.turn });
    const last = steered.at(-1);
    assert.equal(last.source.kind, 'plugin:workflow-gate:opening-format');
    assert.match(steerText(last), item.message);
  }
  assert.equal(steered.length, cases.length);
});

test('escaped pipes in an opening table value stay in one cell', () => {
  const { emit } = makeHarness();
  const steered = [];
  const session = {};
  const agent = { session, steer(message) { steered.push(message); } };
  const escaped = [
    '# 开工复述',
    '',
    '> 值里有转义竖线。',
    '',
    '---',
    '',
    '| 项 | 值 |',
    '| --- | --- |',
    '| 做完的标志 | 完成 |',
    '| 最大假设 | A \\| B |',
    '| 技能 | workflow-gate |',
    '| 取证 | A：本地规则 |',
    '| 委派 | 不派：无并行块 |',
  ].join('\n');
  emit('session/event', session, assistantMessage(escaped));
  emit('agent/turn-stopping', { agent, turn: 13 });
  assert.equal(steered.length, 1);
  assert.equal(steered[0].source.kind, 'plugin:workflow-gate:turn-stopping');
  assert.doesNotMatch(steerText(steered[0]), /开工表格式不合规/);
});

test('malformed opening with a real tool call gets a pre-step format correction', async () => {
  const handlers = new Map();
  installTurnAnchor({
    on(type, handler) {
      if (!handlers.has(type)) handlers.set(type, []);
      handlers.get(type).push(handler);
    },
  });
  const session = { id: 'malformed-opening-with-tool' };
  const agent = { session, steer() {} };
  const emitSessionEvent = (event) => {
    for (const handler of handlers.get('session/event') || []) handler(session, event);
  };
  const preStep = handlers.get('agent/pre-step')[0];
  const horizontal = [
    '# 开工复述',
    '',
    '> 横排表已随工具调用同条发出。',
    '',
    '---',
    '',
    '| 做完的标志 | 最大假设 | 技能 | 取证 | 委派 |',
    '| --- | --- | --- | --- | --- |',
    '| 完成 | 假设 | workflow-gate | A | 不派：无并行块 |',
  ].join('\n');
  emitSessionEvent(assistantMessage(horizontal));
  emitSessionEvent({ type: 'tool/call', data: { turn: 7 } });

  const original = { id: 'u-1', role: 'user', content: [{ type: 'text', text: '执行任务' }], source: { kind: 'user' } };
  const first = await preStep(
    { agent, messages: [original], step: 2, turn: 7 },
    async () => ({ messages: [original] }),
  );
  const notice = first.messages.at(-1);
  assert.equal(notice.source.kind, 'plugin:workflow-gate:opening-format');
  assert.match(notice.content[0].text, /开工表格式修正回注/);
  assert.match(notice.content[0].text, /不得横排五列/);
  assert.match(notice.content[0].text, /不要重做已完成的工具调用/);

  emitSessionEvent(assistantMessage(horizontal));
  emitSessionEvent({ type: 'tool/call', data: { turn: 7 } });
  const second = await preStep(
    { agent, messages: [original], step: 3, turn: 7 },
    async () => ({ messages: [original] }),
  );
  assert.ok(!second.messages.some((m) => m.source && m.source.kind === 'plugin:workflow-gate:opening-format'));

  emitSessionEvent({ type: 'turn/end', data: { reason: { kind: 'other' } } });
  emitSessionEvent(assistantMessage(horizontal));
  emitSessionEvent({ type: 'tool/call', data: { turn: 8 } });
  const nextTurn = await preStep(
    { agent, messages: [original], step: 2, turn: 8 },
    async () => ({ messages: [original] }),
  );
  assert.ok(nextTurn.messages.some((m) => m.source && m.source.kind === 'plugin:workflow-gate:opening-format'));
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

test('ordinary mid-turn tables after tool calls do not trigger opening-format', async () => {
  const handlers = new Map();
  installTurnAnchor({
    on(type, handler) {
      if (!handlers.has(type)) handlers.set(type, []);
      handlers.get(type).push(handler);
    },
  });
  const session = { id: 'mid-turn-status' };
  const agent = { session, steer() {}, followup() {} };
  const emit = (event) => { for (const handler of handlers.get('session/event') || []) handler(session, event); };
  const preStep = handlers.get('agent/pre-step')[0];
  const original = { role: 'user', content: [{ type: 'text', text: '执行任务' }], source: { kind: 'user' } };
  const status = [
    '# 进度审计',
    '',
    '> 阶段状态表，不是开工复述。',
    '',
    '---',
    '',
    '| 任务 | 负责人 | 状态 |',
    '| --- | --- | --- |',
    '| 核对测试 | lead | 进行中 |',
  ].join('\n');
  emit({ type: 'tool/call', data: { turn: 3 } });
  emit(assistantMessage(status));
  emit({ type: 'tool/call', data: { turn: 3 } });
  const afterStatus = await preStep({ agent, messages: [original], step: 3, turn: 3 }, async () => ({ messages: [original] }));
  assert.ok(!afterStatus.messages.some((m) => m.source && m.source.kind === 'plugin:workflow-gate:opening-format'));

  // 中途即使表里出现五项标签，也因前面已有真实工具调用而不按“开工表”追问。
  const midStatus = [
    '# 阶段状态',
    '',
    '> 中途进度核对。',
    '',
    '---',
    '',
    '| 项 | 值 |',
    '| --- | --- |',
    '| 做完的标志 | 阶段检查 |',
    '| 最大假设 | 无 |',
    '| 技能 | 已加载 |',
    '| 取证 | 已记录 |',
    '| 委派 | 不派：单步 |',
  ].join('\n');
  emit(assistantMessage(midStatus));
  emit({ type: 'tool/call', data: { turn: 3 } });
  const afterMid = await preStep({ agent, messages: [original], step: 4, turn: 3 }, async () => ({ messages: [original] }));
  assert.ok(!afterMid.messages.some((m) => m.source && m.source.kind === 'plugin:workflow-gate:opening-format'));
});

test('opening-table repair does not suppress progress anchors for the rest of the turn', async () => {
  const handlers = new Map();
  installTurnAnchor({
    on(type, handler) {
      if (!handlers.has(type)) handlers.set(type, []);
      handlers.get(type).push(handler);
    },
  });
  const session = { id: 'repair-then-progress' };
  const agent = { session, steer() {}, followup() {} };
  const emit = (event) => { for (const handler of handlers.get('session/event') || []) handler(session, event); };
  const original = { role: 'user', content: [{ type: 'text', text: '执行任务' }], source: { kind: 'user' } };
  const preStep = handlers.get('agent/pre-step')[0];
  const horizontal = [
    '# 开工复述', '', '> 横排表已写错。', '', '---', '',
    '| 做完的标志 | 最大假设 | 技能 | 取证 | 委派 |',
    '| --- | --- | --- | --- | --- |',
    '| 完成 | 假设 | workflow-gate | B：本地核查 | 不派：单步 |',
  ].join('\n');
  emit(assistantMessage(horizontal));
  emit({ type: 'tool/call', data: { turn: 7 } });
  const first = await preStep({ agent, messages: [original], step: 2, turn: 7 }, async () => ({ messages: [original] }));
  const notice = first.messages.at(-1);
  assert.equal(notice.source.kind, 'plugin:workflow-gate:opening-format');

  const repaired = [
    '# 开工复述', '', '> 改正为竖排表。', '', '---', '',
    '| 项 | 值 |', '| --- | --- |',
    '| 做完的标志 | 完成 |', '| 最大假设 | 假设 |', '| 技能 | workflow-gate |', '| 取证 | B：本地核查 |', '| 委派 | 不派：单步 |',
  ].join('\n');
  emit(assistantMessage(repaired));
  emit({ type: 'tool/call', data: { turn: 7 } });
  const rawAssistant = (text) => ({ role: 'assistant', content: text ? [{ type: 'text', text }] : [{ type: 'reasoning', text: '只发工具调用。' }] });
  const toolResult = { role: 'tool', content: [{ type: 'text', text: 'ok' }] };
  const conversation = [original, notice, rawAssistant(repaired), toolResult, rawAssistant(''), toolResult];
  const later = await preStep({ agent, messages: conversation, step: 4, turn: 7 }, async () => ({ messages: [...conversation] }));
  assert.ok(later.messages.some((m) => m.source && m.source.kind === 'plugin:workflow-gate:progress'), 'later tool-only step must get a progress anchor again');
});
