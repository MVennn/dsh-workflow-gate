import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyTurnStopGuard, installTurnAnchor, openingFormatIssues } from '../lib/turn-anchor.js';
import { anchorText } from '../lib/anchor-text.js';
import { WORKFLOW_GUIDANCE } from '../lib/index.js';

const LEAKED_OPENING = [
  '# 阶段审计 · 自定义层盘点与退役审计',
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

test('horizontal five-column opening table gets one literal template repair and a continue notice', () => {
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
  assert.equal(steered.length, 2);
  assert.equal(steered[0].source.kind, 'plugin:workflow-gate:opening-format');
  assert.match(steerText(steered[0]), /\| 项 \| 值 \|\n\| --- \| --- \|\n\| 做完的标志/);
  assert.doesNotMatch(steerText(steered[0]), /重发开工复述|开工复述已收到/);
  assert.equal(steered[1].source.kind, 'plugin:workflow-gate:turn-stopping');
  emit('agent/turn-stopping', { agent, turn: 4 });
  assert.equal(steered.length, 2, 'must not steer the same turn twice');
});

test('a heading above the opening table or a missing field is audited silently too', () => {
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
  assert.equal(steered.length, 2);
  assert.equal(steered[0].source.kind, 'plugin:workflow-gate:opening-format');
  assert.equal(steered[1].source.kind, 'plugin:workflow-gate:turn-stopping');

  const missingField = withHeading
    .replace('## 开工表\n\n', '')
    .replace('\n| 委派 | 不派：无并行块 |', '');
  emit('session/event', session, assistantMessage(missingField));
  emit('agent/turn-stopping', { agent, turn: 6 });
  assert.equal(steered.length, 3, 'second malformed opening in same session stays silent');
  assert.equal(steered[2].source.kind, 'plugin:workflow-gate:turn-stopping');
});

test('opening table layout issues get one literal template repair then silent audit', () => {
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
    { text: valid.replace('\n\n---\n\n| 项 | 值 |', '\n\n| 项 | 值 |'), turn: 9 },
    { text: valid.replace('\n\n---\n\n| 项 | 值 |', '\n\n---\n\n说明文字\n\n| 项 | 值 |'), turn: 10 },
    { text: valid.replace('\n\n---\n\n| 项 | 值 |', '\n\n### 开工表\n\n---\n\n| 项 | 值 |'), turn: 11 },
    { text: valid.replace('\n\n---\n\n| 项 | 值 |', '\n---\n\n| 项 | 值 |'), turn: 12 },
    { text: valid.replace('\n\n---\n\n| 项 | 值 |', '\n\n这里夹了一条说明。\n\n---\n\n| 项 | 值 |'), turn: 14 },
  ];
  for (const item of cases) {
    emit('session/event', session, assistantMessage(item.text));
    emit('agent/turn-stopping', { agent, turn: item.turn });
    const last = steered.at(-1);
    assert.equal(last.source.kind, 'plugin:workflow-gate:turn-stopping');
  }
  assert.equal(steered.length, cases.length + 1);
  assert.equal(steered[0].source.kind, 'plugin:workflow-gate:opening-format');
  assert.match(steerText(steered[0]), /\| 项 \| 值 \|\n\| --- \| --- \|/);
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

test('malformed opening with a real tool call is audited silently without format correction', async () => {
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
  assert.equal(notice.source.kind, 'plugin:workflow-gate:progress');
  assert.equal(first.messages.filter((m) => m.source && m.source.kind === 'plugin:workflow-gate:opening-format').length, 0, '后台静默校验，不投可见格式修正回注');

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
  assert.equal(nextTurn.messages.filter((m) => m.source && m.source.kind === 'plugin:workflow-gate:opening-format').length, 0, '新轮次同样只做后台静默审计');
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

test('silent opening-table audit does not suppress progress anchors for the rest of the turn', async () => {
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
  assert.equal(notice.source.kind, 'plugin:workflow-gate:progress');
  assert.equal(first.messages.filter((m) => m.source && m.source.kind === 'plugin:workflow-gate:opening-format').length, 0, 'no visible opening-format repair notice');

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
function openingWithDelegation(value) {
  return [
    '# 开工复述',
    '',
    '> 开工表委派格必须当场定论。',
    '',
    '---',
    '',
    '| 项 | 值 |',
    '| --- | --- |',
    '| 做完的标志 | 完成 |',
    '| 最大假设 | 假设 |',
    '| 技能 | workflow-gate |',
    '| 取证 | A 免搜 |',
    '| 委派 | ' + value + ' |',
  ].join('\n');
}

test('opening table rejects a deferred or placeholder delegation cell (silent audit)', () => {
  for (const value of ['先看主线再考虑委派', '待定', '不派：待定', '不派：先看主线再考虑', '不派：稍后再定', '派：等主线看完再决定', '派：']) {
    const issues = openingFormatIssues(openingWithDelegation(value));
    assert.ok(issues.length > 0, value + ' must be rejected');
    assert.ok(issues.some((issue) => /委派格/.test(issue)), value + ' -> ' + JSON.stringify(issues));
  }
  for (const value of ['派：先复核委派规则与相关测试', '不派：先读规则再实现，单线更快', '不派：无并行块，主线单步直做', '`不派：单文件小任务，主线自做更快`']) {
    assert.deepEqual(openingFormatIssues(openingWithDelegation(value)), [], value);
  }

  const { emit } = makeHarness();
  const steered = [];
  const session = {};
  const agent = { session, steer(message) { steered.push(message); } };
  emit('session/event', session, assistantMessage(openingWithDelegation('先看主线再考虑委派')));
  emit('agent/turn-stopping', { agent, turn: 21 });
  assert.equal(steered.length, 2);
  assert.equal(steered[0].source.kind, 'plugin:workflow-gate:opening-format');
  assert.equal(steered[1].source.kind, 'plugin:workflow-gate:turn-stopping');
  assert.doesNotMatch(steerText(steered[1]), /委派格只写|开工表格式/);
});

function installWithOptions(options = {}) {
  const handlers = new Map();
  installTurnAnchor({
    on(type, handler) {
      if (!handlers.has(type)) handlers.set(type, []);
      handlers.get(type).push(handler);
    },
  }, options);
  return handlers;
}

const ORIGINAL_USER = { id: 'u-recheck', role: 'user', content: [{ type: 'text', text: '执行任务' }], source: { kind: 'user' } };
const ASSISTANT_TEXT = { role: 'assistant', content: [{ type: 'text', text: '已拿到事实。' }] };
const TOOL_RESULT = { role: 'tool', content: [{ type: 'text', text: 'ok' }] };
const kindsOf = (decision) => decision.messages.filter((m) => m.source && m.source.kind && m.source.kind.includes('workflow-gate')).map((m) => m.source.kind);

test('delegation recheck anchor fires on the decayed schedule in Deep PTC, dedupes a step, and is not a progress anchor', async () => {
  const handlers = installWithOptions({ ptcAdaptationEnabled: () => true, isDeepPtcSession: (session) => session.preset === 'deep-ptc', hasNativeProgress: () => true });
  const session = { id: 'recheck-ptc', preset: 'deep-ptc' };
  const agent = { session, steer() {}, followup() {} };
  const preStep = handlers.get('agent/pre-step')[0];
  const at = (step, messages = [ORIGINAL_USER]) => preStep({ agent, messages, step, turn: 2 }, async () => ({ messages: [...messages] }));

  assert.deepEqual(kindsOf(await at(2)), [], 'step 2 keeps the native-progress handoff when 0.4 progress-updates is present');
  const due3 = await at(3);
  assert.deepEqual(kindsOf(due3), ['plugin:workflow-gate:delegation-recheck']);
  const text = steerText(due3.messages.at(-1));
  assert.match(text, /委派复查锚 · 第 3 步/);
  assert.match(text, /当步就派/);
  assert.match(text, /已派不重派/);
  assert.match(text, /开工复述与开工表不重发、不回改/);
  assert.doesNotMatch(text, /重发开工复述：/);
  assert.deepEqual(kindsOf(await at(3)), [], 'retry of the same step must not inject twice');
  assert.deepEqual(kindsOf(await at(4)), []);
  assert.deepEqual(kindsOf(await at(5)), []);
  assert.deepEqual(kindsOf(await at(6)), []);
  assert.deepEqual(kindsOf(await at(9)), ['plugin:workflow-gate:delegation-recheck']);
  assert.deepEqual(kindsOf(await at(37)), [], 'step 37 is outside the decayed schedule');
  const dense15 = await at(15);
  assert.deepEqual(kindsOf(dense15), ['plugin:workflow-gate:delegation-recheck']);
  assert.match(steerText(dense15.messages.at(-1)), /委派复查锚 · 第 15 步/);
  assert.match(steerText(dense15.messages.at(-1)), /按现已拿到的事实回看委派/);
  assert.deepEqual(kindsOf(await at(44)), []);
  const brief48 = await at(48);
  assert.deepEqual(kindsOf(brief48), ['plugin:workflow-gate:delegation-recheck']);
  assert.match(steerText(brief48.messages.at(-1)), /委派复查锚 · 第 48 步/);
  assert.match(steerText(brief48.messages.at(-1)), /有独立可验收/);
  assert.match(steerText(brief48.messages.at(-1)), /最大假设/);
  assert.doesNotMatch(steerText(brief48.messages.at(-1)), /按现已拿到的事实回看委派/);
  assert.deepEqual(kindsOf(await at(46)), []);
  assert.deepEqual(kindsOf(await at(58)), []);
  assert.deepEqual(kindsOf(await at(78)), ['plugin:workflow-gate:delegation-recheck']);
});

test('a delegation tool-call event puts the next delegation recheck anchors on a 15-step quiet cooldown', async () => {
  const handlers = installWithOptions({ ptcAdaptationEnabled: () => true, isDeepPtcSession: (session) => session.preset === 'deep-ptc', hasNativeProgress: () => true });
  const session = { id: 'recheck-cooldown', preset: 'deep-ptc' };
  const agent = { session, steer() {}, followup() {} };
  const preStep = handlers.get('agent/pre-step')[0];
  const at = (step, messages = [ORIGINAL_USER]) => preStep({ agent, messages, step, turn: 2 }, async () => ({ messages: [...messages] }));

  handlers.get('session/event')[0](session, { type: 'tool/call', data: { name: 'subagent', turn: 2 } });
  assert.deepEqual(kindsOf(await at(3)), [], 'delegation was observed, so the next due anchor is skipped');
  assert.deepEqual(kindsOf(await at(9)), [], 'still inside the 15-step quiet cooldown');
  assert.deepEqual(kindsOf(await at(15)), [], 'still inside the quiet cooldown');
  assert.deepEqual(kindsOf(await at(48)), ['plugin:workflow-gate:delegation-recheck'], 'the cooldown ends and the schedule resumes');
});

test('a PTC ptc-dispatch-start subagent call also triggers the delegation quiet cooldown', async () => {
  const handlers = installWithOptions({ ptcAdaptationEnabled: () => true, isDeepPtcSession: (session) => session.preset === 'deep-ptc', hasNativeProgress: () => true });
  const session = { id: 'recheck-cooldown-ptc', preset: 'deep-ptc' };
  const agent = { session, steer() {}, followup() {} };
  const preStep = handlers.get('agent/pre-step')[0];
  const at = (step) => preStep({ agent, messages: [ORIGINAL_USER], step, turn: 2 }, async () => ({ messages: [ORIGINAL_USER] }));
  handlers.get('session/event')[0](session, { type: 'tool/ptc-dispatch-start', data: { name: 'subagent' } });
  assert.deepEqual(kindsOf(await at(3)), [], 'the PTC dispatch-start signal also starts the quiet cooldown');
});

test('delegation recheck reaches standard sessions while the opening anchor stays once per turn', async () => {
  const handlers = installWithOptions();
  const session = { id: 'recheck-standard' };
  const agent = { session, steer() {}, followup() {} };
  const preStep = handlers.get('agent/pre-step')[0];
  const at = (step, messages) => preStep({ agent, messages, step, turn: 5 }, async () => ({ messages: [...messages] }));

  const s1 = await at(1, [ORIGINAL_USER]);
  assert.deepEqual(kindsOf(s1), ['plugin:workflow-gate:anchor']);
  const conv2 = [...s1.messages, ASSISTANT_TEXT, TOOL_RESULT];
  const s2 = await at(2, conv2);
  assert.equal(s2.messages.at(-1).source.kind, 'plugin:workflow-gate:progress');
  assert.ok(!kindsOf(s2).includes('plugin:workflow-gate:delegation-recheck'));

  const conv3 = [...s2.messages, ASSISTANT_TEXT, TOOL_RESULT];
  const s3 = await at(3, conv3);
  assert.equal(s3.messages.at(-1).source.kind, 'plugin:workflow-gate:delegation-recheck');
  assert.equal(kindsOf(s3).filter((kind) => kind === 'plugin:workflow-gate:anchor').length, 1, 'opening rule anchor is still sent once per turn');
  assert.match(steerText(s3.messages.at(-1)), /委派复查锚 · 第 3 步/);

  const conv6 = [...s3.messages, ASSISTANT_TEXT, TOOL_RESULT, ASSISTANT_TEXT, TOOL_RESULT];
  const s9 = await at(9, conv6);
  assert.equal(s9.messages.at(-1).source.kind, 'plugin:workflow-gate:delegation-recheck');
  assert.equal(kindsOf(s9).filter((kind) => kind === 'plugin:workflow-gate:anchor').length, 1, 'no second opening restatement at later steps');
});

test('delegation recheck is withheld while a final-format repair is pending and resumes after the answer', async () => {
  const handlers = installWithOptions();
  const session = { id: 'recheck-repair-pending' };
  const agent = { session, steer() {}, followup() {} };
  const preStep = handlers.get('agent/pre-step')[0];
  const repairNotice = {
    id: 'repair-1',
    role: 'user',
    content: [{ type: 'text', text: '[workflow-gate · 收尾格式门禁 · 第 1 次修正] 收尾未按模板输出。' }],
    source: { kind: 'plugin:workflow-gate:final-format', form: 'notice' },
  };
  const blocked = await preStep({ agent, messages: [ORIGINAL_USER, repairNotice], step: 3, turn: 6 }, async () => ({ messages: [ORIGINAL_USER, repairNotice] }));
  assert.ok(!kindsOf(blocked).includes('plugin:workflow-gate:delegation-recheck'));

  const afterAnswer = [ORIGINAL_USER, repairNotice, ASSISTANT_TEXT, TOOL_RESULT];
  const resumed = await preStep({ agent, messages: afterAnswer, step: 3, turn: 6 }, async () => ({ messages: [...afterAnswer] }));
  assert.equal(resumed.messages.at(-1).source.kind, 'plugin:workflow-gate:delegation-recheck');
});


test('pre-step notices still inject when the downstream pre-step clones base messages by reference', async () => {
  const handlers = installWithOptions({ ptcAdaptationEnabled: () => true, isDeepPtcSession: (session) => session.preset === 'deep-ptc' });
  const session = { id: 'recheck-cloned-base', preset: 'deep-ptc' };
  const agent = { session, steer() {}, followup() {} };
  const preStep = handlers.get('agent/pre-step')[0];
  const clone = (messages) => messages.map((m) => JSON.parse(JSON.stringify(m)));

  const s1 = await preStep({ agent, messages: [ORIGINAL_USER], step: 1, turn: 9 }, async () => ({ messages: clone([ORIGINAL_USER]) }));
  assert.deepEqual(kindsOf(s1), ['plugin:workflow-gate:anchor'], 'step-1 rule anchor must survive a cloned decision');

  const conv3 = [ORIGINAL_USER, ASSISTANT_TEXT, TOOL_RESULT, ASSISTANT_TEXT, TOOL_RESULT];
  const cloned3 = clone(conv3);
  for (let i = 0; i < conv3.length; i++) assert.notStrictEqual(cloned3[i], conv3[i], 'decision objects are cloned');
  const s3 = await preStep({ agent, messages: conv3, step: 3, turn: 9 }, async () => ({ messages: cloned3 }));
  assert.equal(s3.messages.length, conv3.length + 1);
  assert.equal(s3.messages.at(-1).source.kind, 'plugin:workflow-gate:delegation-recheck');
  assert.match(steerText(s3.messages.at(-1)), /委派复查锚 · 第 3 步/);
});


test('pre-step injects recheck and progress when a tool continuation has empty payload.messages', async () => {
  const history = [ORIGINAL_USER, ASSISTANT_TEXT, TOOL_RESULT, ASSISTANT_TEXT, TOOL_RESULT];
  const runtimeContext = { role: 'user', content: [{ type: 'text', text: 'runtime context' }] };

  const ptcHandlers = installWithOptions({ ptcAdaptationEnabled: () => true, isDeepPtcSession: (session) => session.preset === 'deep-ptc' });
  const ptcSession = { id: 'recheck-empty-claimed-ptc', preset: 'deep-ptc' };
  const ptcAgent = { session: ptcSession, steer() {}, followup() {} };
  const ptcPreStep = ptcHandlers.get('agent/pre-step')[0];
  const out = await ptcPreStep({ agent: ptcAgent, messages: [], step: 3, turn: 3 }, async () => ({ messages: [...history, runtimeContext] }));
  assert.equal(out.messages.length, history.length + 2);
  assert.equal(out.messages[0].source.kind, 'plugin:workflow-gate:delegation-recheck', 'empty claimed base must still get the recheck notice');
  assert.match(steerText(out.messages[0]), /委派复查锚 · 第 3 步/);
  assert.equal(out.messages.at(-1), runtimeContext, 'runtime context stays at the tail');

  const stdHandlers = installWithOptions();
  const stdSession = { id: 'recheck-empty-claimed-std' };
  const stdAgent = { session: stdSession, steer() {}, followup() {} };
  const stdPreStep = stdHandlers.get('agent/pre-step')[0];
  const p2 = await stdPreStep({ agent: stdAgent, messages: [], step: 2, turn: 3 }, async () => ({ messages: [...history, runtimeContext] }));
  assert.equal(p2.messages[0].source.kind, 'plugin:workflow-gate:progress', 'existing progress anchor also survives an empty claimed base');
});

function installWithAgents(agents) {
  const handlers = new Map();
  installTurnAnchor({
    on(type, handler) {
      if (!handlers.has(type)) handlers.set(type, []);
      handlers.get(type).push(handler);
    },
    get(name) { return name === 'agents' ? agents : undefined; },
  });
  return handlers;
}

test('turn/end completed does not follow up again after turn-stopping steered the turn', () => {
  const session = { id: 'completed-opening-after-steer' };
  const steered = [];
  const followed = [];
  const agent = { session, steer(message) { steered.push(message); }, followup(message) { followed.push(message); } };
  const handlers = installWithAgents(new Map([[session.id, agent]]));
  const emit = (type, ...args) => { for (const handler of handlers.get(type) || []) handler(...args); };
  const opening = openingWithDelegation('不派：单步小任务，主线直做更快');
  assert.deepEqual(openingFormatIssues(opening), []);

  emit('session/event', session, assistantMessage(opening));
  emit('agent/turn-stopping', { agent, turn: 1 });
  assert.equal(steered.length, 1);
  assert.equal(steered[0].source.kind, 'plugin:workflow-gate:turn-stopping');

  emit('session/event', session, {
    type: 'turn/end',
    data: {
      reason: { kind: 'completed' },
      turn: 1,
      message: { role: 'assistant', content: [{ type: 'text', text: opening }] },
    },
  });

  assert.equal(followed.length, 0, 'already steered this turn, so completed fallback must not follow up again');
  assert.equal(steered.length, 1);
});

test('agent/turn-stopping without numeric turn uses the recorded turn fallback', async () => {
  const session = { id: 'turn-stopping-recorded-turn-fallback' };
  const steered = [];
  const followed = [];
  const agent = { session, steer(message) { steered.push(message); }, followup(message) { followed.push(message); } };
  const handlers = installWithOptions();
  const emit = (type, ...args) => { for (const handler of handlers.get(type) || []) handler(...args); };
  const opening = openingWithDelegation('不派：单步小任务，主线直做更快');
  assert.deepEqual(openingFormatIssues(opening), []);

  const preStep = handlers.get('agent/pre-step')[0];
  const initial = await preStep({ agent, messages: [ORIGINAL_USER], step: 1, turn: 1 }, async () => ({ messages: [ORIGINAL_USER] }));
  assert.deepEqual(kindsOf(initial), ['plugin:workflow-gate:anchor']);
  emit('session/event', session, assistantMessage(opening));

  const stopping = { agent, message: assistantMessage(opening).data.message };
  emit('agent/turn-stopping', stopping);
  assert.equal(followed.length, 0);
  assert.equal(steered.length, 1);
  assert.equal(steered[0].source.kind, 'plugin:workflow-gate:turn-stopping');
  assert.equal(steered[0].source.turn, '1', 'missing payload.turn must fall back to the turn recorded by pre-step');
  assert.match(steerText(steered[0]), /自动续轮/);

  emit('agent/turn-stopping', stopping);
  assert.equal(steered.length, 1, 'the recorded fallback turn should dedupe repeated stops');
});

test('turn/end completed with compliant opening still follows up when the turn was not steered', () => {
  const session = { id: 'completed-opening-followup-unsteered' };
  const steered = [];
  const followed = [];
  const agent = { session, steer(message) { steered.push(message); }, followup(message) { followed.push(message); } };
  const handlers = installWithAgents(new Map([[session.id, agent]]));
  const emit = (type, ...args) => { for (const handler of handlers.get(type) || []) handler(...args); };
  const opening = openingWithDelegation('不派：单步小任务，主线直做更快');
  assert.deepEqual(openingFormatIssues(opening), []);

  emit('session/event', session, assistantMessage(opening));
  emit('session/event', session, {
    type: 'turn/end',
    data: {
      reason: { kind: 'completed' },
      turn: 1,
      message: { role: 'assistant', content: [{ type: 'text', text: opening }] },
    },
  });

  assert.equal(steered.length, 0, 'completed fallback runs only when the turn was not steered');
  assert.equal(followed.length, 1);
  assert.equal(followed[0].source.kind, 'plugin:workflow-gate:turn-stopping');
  assert.equal(followed[0].source.form, 'notice');
  assert.equal(followed[0].source.summary, '复述后自动续轮');
  assert.equal(followed[0].source.turn, 1);
  assert.match(steerText(followed[0]), /自动续轮/);
});

test('turn/end without data.turn uses the pre-step recorded turn for the completed fallback', async () => {
  const session = { id: 'completed-opening-recorded-turn' };
  const steered = [];
  const followed = [];
  const agent = { session, steer(message) { steered.push(message); }, followup(message) { followed.push(message); } };
  const handlers = installWithAgents(new Map([[session.id, agent]]));
  const emit = (type, ...args) => { for (const handler of handlers.get(type) || []) handler(...args); };
  const opening = openingWithDelegation('不派：单步小任务，主线直做更快');
  assert.deepEqual(openingFormatIssues(opening), []);

  const preStep = handlers.get('agent/pre-step')[0];
  const initial = await preStep({ agent, messages: [ORIGINAL_USER], step: 1, turn: 1 }, async () => ({ messages: [ORIGINAL_USER] }));
  assert.deepEqual(kindsOf(initial), ['plugin:workflow-gate:anchor']);
  emit('session/event', session, assistantMessage(opening));
  emit('session/event', session, {
    type: 'turn/end',
    data: {
      reason: { kind: 'completed' },
      message: { role: 'assistant', content: [{ type: 'text', text: opening }] },
    },
  });

  assert.equal(followed.length, 1);
  assert.equal(followed[0].source.kind, 'plugin:workflow-gate:turn-stopping');
  assert.equal(followed[0].source.turn, '1', 'completed fallback must read turns before turn/end clears it');
});

test('turn-stopping does not force G5 on a plain interim message while a subagent is still running', () => {
  const handlers = new Map();
  const ctx = {
    on(type, handler) { if (!handlers.has(type)) handlers.set(type, []); handlers.get(type).push(handler); },
    agents: { list: () => [{ status: 'running', session: { header: { origin: 'subagent', parentSession: 'interim-subagent-running' } } }] },
  };
  applyTurnStopGuard(ctx);
  const emit = (type, ...args) => { for (const handler of handlers.get(type) || []) handler(...args); };
  const session = { id: 'interim-subagent-running' };
  const steered = [];
  const agent = { session, steer(message) { steered.push(message); } };
  emit('session/event', session, assistantMessage('等子代理回传，先压一轮。'));
  emit('agent/turn-stopping', { agent, turn: 1 });
  assert.equal(steered.length, 0, 'a pending subagent makes this an interim message, not a final answer');
});

test('turn-stopping does not force G5 while a background job is running', () => {
  const handlers = new Map();
  const ctx = {
    on(type, handler) { if (!handlers.has(type)) handlers.set(type, []); handlers.get(type).push(handler); },
    jobs: { list: () => [{ status: 'running' }] },
  };
  applyTurnStopGuard(ctx);
  const emit = (type, ...args) => { for (const handler of handlers.get(type) || []) handler(...args); };
  const session = { id: 'interim-job-running' };
  const steered = [];
  const agent = { session, steer(message) { steered.push(message); } };
  emit('session/event', session, assistantMessage('后台任务还在跑，先等。'));
  emit('agent/turn-stopping', { agent, turn: 1 });
  assert.equal(steered.length, 0, 'a pending background job makes this an interim message');
});
