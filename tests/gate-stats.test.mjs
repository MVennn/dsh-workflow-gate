import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installTurnAnchor, workflowGateStats, openingFormatIssues } from '../lib/turn-anchor.js';
import { workflowGateStats as publicWorkflowGateStats } from '../lib/index.js';

const STATS_LOG_PREFIX = '[workflow-gate] stats';
const OPENING_FORMAT_KIND = 'plugin:workflow-gate:opening-format';
const FINAL_FORMAT_KIND = 'plugin:workflow-gate:final-format';
const TURN_STOPPING_KIND = 'plugin:workflow-gate:turn-stopping';
const HORIZONTAL_OPENING = [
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
const BAD_FINAL = '已完成，但没有按收尾模板给出四段。';

function assistantEvent(text) {
  return { type: 'assistant/message', data: { message: { role: 'assistant', content: [{ type: 'text', text }] } } };
}

function makeHarness({ logger, loggerViaGet = false } = {}) {
  const handlers = new Map();
  const ctx = {
    on(type, handler) {
      if (!handlers.has(type)) handlers.set(type, []);
      handlers.get(type).push(handler);
    },
    get(name) {
      return loggerViaGet && name === 'logger' ? logger : undefined;
    },
  };
  if (logger && !loggerViaGet) ctx.logger = logger;
  installTurnAnchor(ctx);
  return {
    emit(type, ...args) {
      for (const handler of handlers.get(type) || []) handler(...args);
    },
    async preStep(payload) {
      let decision = { messages: payload.messages ?? [] };
      for (const handler of handlers.get('agent/pre-step') || []) {
        decision = await handler(payload, async () => decision);
      }
      return decision;
    },
  };
}

test('session stats accumulate over two turns and survive turn/end cleanup', async () => {
  const session = { id: 'gate-stats-two-turns' };
  const steered = [];
  const loggerCalls = [];
  const logger = { info(...args) { loggerCalls.push(args); } };
  const h = makeHarness({ logger });
  const agent = { session, steer(message) { steered.push(message); }, followup() {} };
  const openingIssues = openingFormatIssues(HORIZONTAL_OPENING);
  assert.ok(openingIssues.length > 0);

  await h.preStep({ agent, step: 1, messages: [] });
  assert.deepEqual(workflowGateStats(session.id), {
    turnCount: 1, openingAuditCount: 0, openingIssueCount: 0, openingRepairCount: 0, finalRepairCount: 0, delegationRecheckCount: 0, progressAnchorCount: 0,
  });

  h.emit('session/event', session, assistantEvent(HORIZONTAL_OPENING));
  h.emit('agent/turn-stopping', { agent, turn: 1 });
  assert.deepEqual(steered.map((m) => m.source.kind), [OPENING_FORMAT_KIND, TURN_STOPPING_KIND]);
  assert.deepEqual(workflowGateStats(session.id), {
    turnCount: 1, openingAuditCount: 1, openingIssueCount: openingIssues.length, openingRepairCount: 1, finalRepairCount: 0, delegationRecheckCount: 0, progressAnchorCount: 0,
  });

  for (let attempt = 1; attempt <= 3; attempt += 1) {
    h.emit('session/event', session, assistantEvent(`${BAD_FINAL} 第${attempt}版`));
    h.emit('agent/turn-stopping', { agent, turn: 1 });
  }
  assert.equal(steered.filter((m) => m.source.kind === FINAL_FORMAT_KIND).length, 2, 'per-turn final repair cap stays at two');
  const expectedAfterTurn1 = {
    turnCount: 1, openingAuditCount: 1, openingIssueCount: openingIssues.length, openingRepairCount: 1, finalRepairCount: 2, delegationRecheckCount: 0, progressAnchorCount: 0,
  };
  assert.deepEqual(workflowGateStats(session.id), expectedAfterTurn1);

  h.emit('session/event', session, { type: 'turn/end', data: { reason: { kind: 'completed' }, turn: 1 } });
  assert.deepEqual(workflowGateStats(session.id), expectedAfterTurn1, 'turn/end clears per-turn maps but keeps cumulative stats');
  assert.equal(loggerCalls.length, 1);
  assert.equal(loggerCalls[0][0], STATS_LOG_PREFIX);
  assert.deepEqual(JSON.parse(loggerCalls[0][1]), expectedAfterTurn1);

  await h.preStep({ agent, step: 1, messages: [] });
  h.emit('session/event', session, assistantEvent(HORIZONTAL_OPENING));
  h.emit('agent/turn-stopping', { agent, turn: 2 });
  h.emit('session/event', session, assistantEvent(BAD_FINAL));
  h.emit('agent/turn-stopping', { agent, turn: 2 });
  const expectedAfterTurn2 = {
    turnCount: 2, openingAuditCount: 2, openingIssueCount: openingIssues.length * 2,
    openingRepairCount: 2, finalRepairCount: 3, delegationRecheckCount: 0, progressAnchorCount: 0,
  };
  assert.deepEqual(workflowGateStats(session.id), expectedAfterTurn2);

  h.emit('session/event', session, { type: 'turn/end', data: { reason: { kind: 'completed' }, turn: 2 } });
  assert.deepEqual(workflowGateStats(session.id), expectedAfterTurn2);
  assert.equal(loggerCalls.length, 2);
  assert.equal(loggerCalls[1][0], STATS_LOG_PREFIX);
  assert.deepEqual(JSON.parse(loggerCalls[1][1]), expectedAfterTurn2);
});

test('silent pre-step opening audits also count toward session stats', async () => {
  const session = { id: 'gate-stats-silent-audit' };
  const h = makeHarness();
  const agent = { session, steer() {} };
  const issueCount = openingFormatIssues(HORIZONTAL_OPENING).length;

  h.emit('session/event', session, assistantEvent(HORIZONTAL_OPENING));
  await h.preStep({ agent, step: 2, turn: 7, messages: [] });
  assert.deepEqual(workflowGateStats(session.id), {
    turnCount: 0, openingAuditCount: 1, openingIssueCount: issueCount, openingRepairCount: 0, finalRepairCount: 0, delegationRecheckCount: 0, progressAnchorCount: 1,
  });
});

test('workflowGateStats returns frozen copies and falls back to ctx.get logger', async () => {
  const session = { id: 'gate-stats-readonly' };
  const loggerCalls = [];
  const logger = { info(...args) { loggerCalls.push(args); } };
  const h = makeHarness({ logger, loggerViaGet: true });
  const agent = { session, steer() {}, followup() {} };

  await h.preStep({ agent, step: 1, messages: [] });
  const first = workflowGateStats(session.id);
  assert.deepEqual(first, {
    turnCount: 1, openingAuditCount: 0, openingIssueCount: 0, openingRepairCount: 0, finalRepairCount: 0, delegationRecheckCount: 0, progressAnchorCount: 0,
  });
  assert.ok(Object.isFrozen(first));
  assert.throws(() => { first.turnCount = 99; }, TypeError);
  assert.throws(() => { first.extra = 'mutable'; }, TypeError);
  assert.equal(first.turnCount, 1);

  const all = workflowGateStats();
  assert.ok(Object.isFrozen(all));
  assert.ok(Object.isFrozen(all[session.id]));
  assert.throws(() => { all[session.id].turnCount = 99; }, TypeError);
  assert.throws(() => { all[session.id] = null; }, TypeError);
  assert.deepEqual(workflowGateStats(session.id), first, 'mutating returned snapshots cannot change internal state');
  assert.equal(workflowGateStats('gate-stats-no-such-session'), undefined);

  h.emit('session/event', session, { type: 'turn/end', data: { reason: { kind: 'completed' }, turn: 1 } });
  assert.equal(loggerCalls.length, 1, 'logger is resolved from ctx.get when ctx.logger is absent');
  assert.equal(loggerCalls[0][0], STATS_LOG_PREFIX);
  assert.deepEqual(JSON.parse(loggerCalls[0][1]), first);
  assert.deepEqual(workflowGateStats(session.id), first);

  await h.preStep({ agent, step: 1, messages: [] });
  assert.equal(first.turnCount, 1, 'earlier snapshot remains unchanged');
  assert.equal(workflowGateStats(session.id).turnCount, 2);
  assert.equal(workflowGateStats()[session.id].turnCount, 2);
});

test('silently audited opening is not audited or format-steered again at turn-stopping', async () => {
  const session = { id: 'gate-stats-silent-dedupe' };
  const steered = [];
  const h = makeHarness();
  const agent = { session, steer(message) { steered.push(message); } };
  const issueCount = openingFormatIssues(HORIZONTAL_OPENING).length;

  h.emit('session/event', session, assistantEvent(HORIZONTAL_OPENING));
  h.emit('session/event', session, { type: 'tool/call', data: { turn: 7 } });
  await h.preStep({ agent, step: 2, turn: 7, messages: [] });
  assert.deepEqual(workflowGateStats(session.id), {
    turnCount: 0, openingAuditCount: 1, openingIssueCount: issueCount, openingRepairCount: 0, finalRepairCount: 0, delegationRecheckCount: 0, progressAnchorCount: 1,
  });

  h.emit('agent/turn-stopping', {
    agent, turn: 7, message: assistantEvent(HORIZONTAL_OPENING).data.message,
  });
  assert.deepEqual(steered.map((m) => m.source.kind), [TURN_STOPPING_KIND], 'silent audit already happened; only the warranted continuation notice is sent');
  assert.deepEqual(workflowGateStats(session.id), {
    turnCount: 0, openingAuditCount: 1, openingIssueCount: issueCount, openingRepairCount: 0, finalRepairCount: 0, delegationRecheckCount: 0, progressAnchorCount: 1,
  }, 'the same session/turn/message must not record a second audit or opening repair');
});

test('turn/end for an unknown session creates no stats entry and logs nothing', () => {
  const calls = [];
  const session = { id: 'gate-stats-unknown-turn-end' };
  const h = makeHarness({ logger: { info(...args) { calls.push(args); } } });

  h.emit('session/event', session, { type: 'turn/end', data: { reason: { kind: 'completed' } } });
  assert.equal(workflowGateStats(session.id), undefined);
  assert.equal(calls.length, 0);
});

test('session stats keep the earliest of more than 200 tracked sessions', async () => {
  const h = makeHarness();
  const first = { id: 'gate-stats-retention-0' };
  await h.preStep({ agent: { session: first, steer() {} }, step: 1, messages: [] });
  for (let i = 1; i <= 200; i += 1) {
    const session = { id: `gate-stats-retention-${i}` };
    await h.preStep({ agent: { session, steer() {} }, step: 1, messages: [] });
  }

  assert.deepEqual(workflowGateStats(first.id), {
    turnCount: 1, openingAuditCount: 0, openingIssueCount: 0, openingRepairCount: 0, finalRepairCount: 0, delegationRecheckCount: 0, progressAnchorCount: 0,
  });
  assert.equal(workflowGateStats('gate-stats-retention-200').turnCount, 1);
});

test('a throwing opening steer does not consume repair budget or increment its counter', () => {
  const session = { id: 'gate-stats-opening-steer-throw' };
  const delivered = [];
  let shouldThrow = true;
  const agent = {
    session,
    steer(message) {
      if (shouldThrow) { shouldThrow = false; throw new Error('opening steer unavailable'); }
      delivered.push(message);
    },
  };
  const h = makeHarness();
  const issueCount = openingFormatIssues(HORIZONTAL_OPENING).length;

  h.emit('session/event', session, assistantEvent(HORIZONTAL_OPENING));
  const stopping = { agent, turn: 21, message: assistantEvent(HORIZONTAL_OPENING).data.message };
  h.emit('agent/turn-stopping', stopping);
  assert.equal(delivered.length, 0);
  assert.deepEqual(workflowGateStats(session.id), {
    turnCount: 0, openingAuditCount: 1, openingIssueCount: issueCount, openingRepairCount: 0, finalRepairCount: 0, delegationRecheckCount: 0, progressAnchorCount: 0,
  }, 'a failed steer must not consume the opening repair or its per-turn budget');

  h.emit('agent/turn-stopping', stopping);
  assert.deepEqual(delivered.map((m) => m.source.kind), [OPENING_FORMAT_KIND, TURN_STOPPING_KIND], 'the same-turn retry can still deliver both notices');
  assert.deepEqual(workflowGateStats(session.id), {
    turnCount: 0, openingAuditCount: 1, openingIssueCount: issueCount, openingRepairCount: 1, finalRepairCount: 0, delegationRecheckCount: 0, progressAnchorCount: 0,
  }, 'retry keeps the audit deduped and counts only the delivered repair');
});

test('a throwing final steer keeps the attempt and text for a same-turn retry', async () => {
  const session = { id: 'gate-stats-final-steer-throw' };
  const delivered = [];
  let shouldThrow = true;
  const agent = {
    session,
    steer(message) {
      if (shouldThrow) { shouldThrow = false; throw new Error('final steer unavailable'); }
      delivered.push(message);
    },
  };
  const h = makeHarness();
  await h.preStep({ agent, step: 1, messages: [] });
  h.emit('session/event', session, assistantEvent(BAD_FINAL));
  h.emit('agent/turn-stopping', { agent, turn: 23 });
  assert.equal(delivered.length, 0);
  assert.deepEqual(workflowGateStats(session.id), {
    turnCount: 1, openingAuditCount: 0, openingIssueCount: 0, openingRepairCount: 0, finalRepairCount: 0, delegationRecheckCount: 0, progressAnchorCount: 0,
  }, 'a failed final steer must not consume an attempt or increment its counter');

  h.emit('agent/turn-stopping', { agent, turn: 23 });
  assert.deepEqual(delivered.map((m) => m.source.kind), [FINAL_FORMAT_KIND], 'last assistant text was retained for retry without a new message');
  assert.equal(workflowGateStats(session.id).finalRepairCount, 1);
});

test('turn/end logging tolerates a missing logger and a throwing logger.info', async () => {
  const missing = { id: 'gate-stats-logger-missing' };
  const hMissing = makeHarness();
  await hMissing.preStep({ agent: { session: missing, steer() {} }, step: 1, messages: [] });
  assert.doesNotThrow(() => hMissing.emit('session/event', missing, {
    type: 'turn/end', data: { reason: { kind: 'completed' }, turn: 1 },
  }));
  assert.equal(workflowGateStats(missing.id).turnCount, 1);

  const broken = { id: 'gate-stats-logger-throws' };
  const hBroken = makeHarness({ logger: { info() { throw new Error('logger unavailable'); } } });
  await hBroken.preStep({ agent: { session: broken, steer() {} }, step: 1, messages: [] });
  assert.doesNotThrow(() => hBroken.emit('session/event', broken, {
    type: 'turn/end', data: { reason: { kind: 'completed' }, turn: 1 },
  }));
  assert.equal(workflowGateStats(broken.id).turnCount, 1);
});

test('the package entry re-exports workflowGateStats', () => {
  assert.equal(publicWorkflowGateStats, workflowGateStats);
});

test('delegationRecheckCount counts delivered delegation recheck anchors and dedupes same-step retries', async () => {
  const session = { id: 'gate-stats-delegation-recheck-count' };
  const h = makeHarness();
  const agent = { session, steer() {}, followup() {} };

  await h.preStep({ agent, step: 3, messages: [] });
  assert.equal(workflowGateStats(session.id).delegationRecheckCount, 1);

  await h.preStep({ agent, step: 3, messages: [] });
  assert.equal(workflowGateStats(session.id).delegationRecheckCount, 1, 'same step is deduped');

  await h.preStep({ agent, step: 9, messages: [] });
  assert.equal(workflowGateStats(session.id).delegationRecheckCount, 2);
});

test('progressAnchorCount counts emitted progress anchors', async () => {
  const session = { id: 'gate-stats-progress-anchor-count' };
  const h = makeHarness();
  const agent = { session, steer() {}, followup() {} };
  await h.preStep({ agent, step: 2, messages: [] });
  assert.equal(workflowGateStats(session.id).progressAnchorCount, 1);
});
