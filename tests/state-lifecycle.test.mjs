import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installTurnAnchor, createUserMessage } from '../lib/turn-anchor.js';
import { anchorText } from '../lib/anchor-text.js';
import { WORKFLOW_GUIDANCE } from '../lib/index.js';

const ANCHOR_KIND = 'plugin:workflow-gate:anchor';
const FINAL_FORMAT_KIND = 'plugin:workflow-gate:final-format';
const TURN_STOPPING_KIND = 'plugin:workflow-gate:turn-stopping';

function textOf(m) {
  return typeof m.content === 'string' ? m.content : (m.content || []).map((c) => c.text || '').join('\n');
}

function makeCtx(getDecision = null) {
  const listeners = new Map();
  const ctx = {
    listeners,
    messages: [],
    on(name, fn) {
      if (!listeners.has(name)) listeners.set(name, []);
      listeners.get(name).push(fn);
    },
    async emit(name, payload) {
      const fns = listeners.get(name) || [];
      for (const fn of fns) {
        if (name === 'agent/pre-step') {
          const result = await fn(payload, getDecision || (async () => ({ messages: [...ctx.messages] })));
          if (result && Array.isArray(result.messages)) ctx.lastDecision = result;
        } else {
          await fn(payload);
        }
      }
      return ctx;
    },
  };
  return ctx;
}

function msg(role, content, source) {
  return { id: role + '-' + Math.random(), role, content, ...(source ? { source } : {}) };
}

function assistant(content) {
  return msg('assistant', [{ type: 'text', text: content }]);
}

test('turn/end 清理按 id 共享的会话状态，不依赖 session 对象身份', async () => {
  const ctx = makeCtx();
  installTurnAnchor(ctx, { hasNativeProgress: () => true });
  const first = { id: 'sess-id-1' };
  await ctx.emit('agent/pre-step', { agent: { session: first }, step: 1, messages: [] });
  const anchor1 = ctx.lastDecision.messages.find((m) => m.source?.kind === ANCHOR_KIND);
  assert.ok(anchor1);
  assert.equal(anchor1.source.turn, 1);
  assert.ok(textOf(anchor1).includes('第 1 轮'));
  assert.ok(!textOf(anchor1).includes('上一轮末'), '首轮锚点不应含上一轮末提示');

  await ctx.emit('turn/end', { session: first, turn: 1 });
  const second = { id: 'sess-id-1' }; // 不同包装对象，同一会话 id
  await ctx.emit('agent/pre-step', { agent: { session: second }, step: 1, messages: [] });
  assert.ok(ctx.lastDecision.messages.some((m) => m.source?.kind === ANCHOR_KIND), 'turn/end 后仍应重锚');
  assert.equal(ctx.lastDecision.messages.at(-1).source.kind, ANCHOR_KIND, '空 base 时锚点插在末尾');
});

test('turn/end 重置本轮最终答复修正预算，新轮坏收尾不被旧状态吞掉', async () => {
  const ctx = makeCtx();
  installTurnAnchor(ctx, { hasNativeProgress: () => true });
  const session = { id: 'sess-id-2' };
  const badFinal = assistant('# 标题\n正文无横幅');
  const steers = [];
  const fire = (name, ...args) => { for (const fn of ctx.listeners.get(name) || []) fn(...args); };
  const emitSession = (event) => fire('session/event', session, event);
  const emitStopping = (turn) => fire('agent/turn-stopping', { agent: { session, steer: (m) => steers.push(m) }, turn, message: badFinal });
  // 先发一条 assistant 消息供 guard 捕获，再触发 turn-stopping
  const emitAssistant = (text) => {
    emitSession({ type: 'assistant/message', data: { message: assistant(text) } });
    emitStopping(1);
  };
  emitAssistant('# 标题\n正文无横幅');
  assert.equal(steers.length, 1);
  emitAssistant('# 标题\n正文无横幅');
  assert.equal(steers.length, 2);
  emitAssistant('# 标题\n正文无横幅');
  assert.equal(steers.length, 2, '同轮最多两次修正');

  emitSession({ type: 'turn/end', data: {} });
  emitAssistant('# 标题\n正文无横幅');
  assert.equal(steers.length, 3, 'turn/end 后新轮重新触发门禁');
});

test('自动续轮通知属于内部通知，不计入进度静默判定', async () => {
  const notice = createUserMessage({ content: [{ type: 'text', text: '复述后自动续轮' }], source: { kind: TURN_STOPPING_KIND } });
  const ctx = makeCtx(async () => ({ messages: [msg('user', '真实需求'), assistant('合规正文'), notice] }));
  installTurnAnchor(ctx, { hasNativeProgress: () => true });
  await ctx.emit('agent/pre-step', { agent: { session: { id: 'sess-id-3' } }, step: 3, messages: [msg('user', '真实需求')] });
  assert.ok(!ctx.lastDecision.messages.some((m) => m.source?.kind === 'plugin:workflow-gate:progress'), '自动续轮通知不应触发进度锚');
});

test('基础消息为空或非空时，锚点都插在本步新消息之后而非末尾', async () => {
  const base = msg('user', '真实新消息');
  const filler = msg('assistant', '   ');
  const decisionMessages = [base, filler, msg('user', WORKFLOW_GUIDANCE)];
  const ctx = makeCtx(async () => ({ messages: [...decisionMessages] }));
  installTurnAnchor(ctx, { hasNativeProgress: () => true });
  await ctx.emit('agent/pre-step', { agent: { session: { id: 'sess-id-4' } }, step: 1, messages: [base] });
  const anchor = ctx.lastDecision.messages.find((m) => m.source?.kind === ANCHOR_KIND);
  assert.ok(anchor);
  assert.equal(ctx.lastDecision.messages.indexOf(anchor), 1, '非空 base 时插在 base 之后、历史之前');
  assert.equal(textOf(anchor), anchorText(1, '上一轮末 1 步无进度行，本轮别继承'));
});
