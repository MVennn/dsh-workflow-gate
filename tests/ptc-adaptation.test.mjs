import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { anchorText, PTC_ADAPTATION_RULE } from '../lib/anchor-text.js';
import { apply, DEEP_PTC_PRIMARY_TEXT, WORKFLOW_GUIDANCE, hasNativeProgressReminder, workflowAuthorityFor, workflowGuidanceFor } from '../lib/index.js';
import { buildWorkflowGateConfig, deepPtcAdaptationEnabled, isDeepPtcSession, isPtcSession } from '../lib/ptc.js';

const LEAKED_OPENING = [
  '# PTC 会话开工',
  '',
  '> 复述已发，下一步必须真正调用工具。',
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
  '{"code":"await tools.todo_write(...)","description":"Load workflow-gate"}',
  '```',
].join('\n');

function messageText(message) {
  return (message?.content || []).filter(block => block.type === 'text').map(block => block.text).join('\n');
}

function promptLayer(sectionNames = []) {
  return { sections: new Map(sectionNames.map(name => [name, [{ definition: { name } }]])) };
}

function scopedSystemPrompt({ global = [], layersByScope = new Map(), committed = [] } = {}) {
  const admissionCalls = [];
  return {
    admissionCalls,
    systemPrompt: {
      getSectionOrder: name => name === 'behavior:progress-updates' ? 100 : undefined,
      admission: {
        stateOf(...args) {
          admissionCalls.push(args);
          return { sections: committed.map(name => ({ name })) };
        },
      },
      layers: {
        global: promptLayer(global),
        chainLayers(scope) { return layersByScope.get(scope) ?? []; },
      },
    },
  };
}

function makeHarness(enabled = true, nativeProgress = false) {
  let flag = enabled;
  const handlers = new Map();
  const effects = [];
  const skills = new Map();
  const sections = new Map();
  const promptLayers = new Map();
  const systemPrompt = {
    getSectionOrder: name => name === 'behavior:progress-updates' ? 100 : undefined,
    admission: { stateOf() { throw new Error('registration detection must not call admission.stateOf()'); } },
    layers: {
      global: promptLayer(),
      chainLayers(agent) {
        if (!agent) return [];
        if (!promptLayers.has(agent)) {
          const preset = agent.session?.preset;
          promptLayers.set(agent, [promptLayer(nativeProgress === true || nativeProgress === preset ? ['behavior:progress-updates'] : [])]);
        }
        return promptLayers.get(agent);
      },
    },
  };
  const ctx = {
    get(name) {
      if (name === 'agentPresets') return { presetForSession: session => session?.preset };
      if (name === 'systemPrompt') return nativeProgress ? systemPrompt : undefined;
      return undefined;
    },
    on(type, handler) {
      if (!handlers.has(type)) handlers.set(type, []);
      handlers.get(type).push(handler);
      return () => { const list = handlers.get(type) || []; const at = list.indexOf(handler); if (at >= 0) list.splice(at, 1); };
    },
    effect(fn) { const dispose = fn(); if (typeof dispose === 'function') effects.push(dispose); return dispose; },
    inject(names, fn) { if (names.includes('skills')) return fn(ctx); },
    skills: {
      register(registration) {
        skills.set(registration.name, registration);
        return () => { if (skills.get(registration.name) === registration) skills.delete(registration.name); };
      },
    },
    systemPrompt: { section(spec) { sections.set(spec.name, spec); return () => { if (sections.get(spec.name) === spec) sections.delete(spec.name); }; } },
  };
  const config = { deepPtcAdaptation: { get: () => flag } };
  apply(ctx, config);
  return {
    skill() { return skills.get('workflow-gate'); },
    sectionText(session) {
      const agent = { session };
      return [...sections.values()].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)).map(spec => spec.text({ agent, session, scope: agent })).join('\n');
    },
    sectionOrder(name) { return sections.get(name)?.order; },
    set(value) { flag = value; for (const handler of handlers.get('loader/volatile-update') || []) handler(); },
    emit(type, ...args) { for (const handler of handlers.get(type) || []) handler(...args); },
    async pre(agent, step, messages) {
      let decision = { messages };
      for (const handler of handlers.get('agent/pre-step') || []) decision = await handler({ agent, step, messages }, async () => decision);
      return decision;
    },
    dispose() { for (const dispose of effects.reverse()) { try { dispose?.(); } catch {} } },
  };
}

test('PTC detector and option reader are defensive', () => {
  const registry = { presetForSession: session => session.preset };
  const ctx = { get: name => name === 'agentPresets' ? registry : undefined };
  assert.equal(isDeepPtcSession(ctx, { preset: 'deep-ptc' }), true);
  assert.equal(isDeepPtcSession(ctx, { preset: 'workflow-gate' }), false);
  assert.equal(isDeepPtcSession({ get() { throw new Error('service missing'); } }, { header: { agentPreset: 'deep-ptc' } }), true);
  assert.equal(isDeepPtcSession({}, null), false);
  assert.equal(isDeepPtcSession(undefined, { header: {} }), false);
  const deepAgent = { session: { id: 'deep', preset: 'deep-ptc' } };
  const standardAgent = { session: { id: 'standard', preset: 'standard' } };
  const withPrompt = systemPrompt => ({ get: name => name === 'systemPrompt' ? systemPrompt : undefined });
  const scoped = scopedSystemPrompt({
    layersByScope: new Map([[deepAgent, [promptLayer(['behavior:progress-updates'])]]]),
    committed: ['behavior:progress-updates'],
  });
  assert.equal(hasNativeProgressReminder(withPrompt(scoped.systemPrompt), deepAgent), true, 'live preset scope registration counts as native progress');
  assert.equal(hasNativeProgressReminder(withPrompt(scoped.systemPrompt), standardAgent), false, 'another preset scope and stale committed admission do not count');
  assert.equal(hasNativeProgressReminder(withPrompt(scoped.systemPrompt)), false, 'without an agent only global registrations are visible');
  assert.equal(scoped.admissionCalls.length, 0, 'registration detection never reads committed admission state');
  assert.equal(hasNativeProgressReminder(withPrompt(scopedSystemPrompt({ global: ['behavior:progress-updates'] }).systemPrompt), standardAgent), true, 'global registration is visible to every scope');
  const disposed = { sections: new Map([['behavior:progress-updates', [{ definition: { name: 'behavior:progress-updates' }, disposedAt: 7 }]]]) };
  const disposedOnly = scopedSystemPrompt({ layersByScope: new Map([[standardAgent, [disposed]]]) });
  assert.equal(hasNativeProgressReminder(withPrompt(disposedOnly.systemPrompt), standardAgent), false, 'disposed registrations are not live');
  assert.equal(hasNativeProgressReminder(withPrompt({ admission: { stateOf: () => ({ sections: [{ name: 'behavior:progress-updates' }] }) } }), deepAgent), false, 'no layer registry means no live native registration');
  assert.equal(hasNativeProgressReminder({ get: () => { throw new Error('missing'); } }), false);
  assert.equal(deepPtcAdaptationEnabled(undefined), true);
  assert.equal(deepPtcAdaptationEnabled({ deepPtcAdaptation: true }), true);
  assert.equal(deepPtcAdaptationEnabled({ deepPtcAdaptation: { get: () => false } }), false);
});

test('config schema declares a default-on volatile switch when schemastery is present', () => {
  const calls = [];
  const field = { default(value) { calls.push(['default', value]); return field; }, volatile() { calls.push(['volatile']); return field; } };
  const schema = { boolean() { calls.push(['boolean']); return field; }, object(shape) { return { shape }; } };
  const built = buildWorkflowGateConfig(schema);
  assert.deepEqual(calls, [['boolean'], ['default', true], ['volatile']]);
  assert.equal(built.shape.deepPtcAdaptation, field);
  assert.equal(buildWorkflowGateConfig(undefined), undefined);
});

test('PTC guidance and anchors explain run_code wrapping only for deep-ptc sessions', () => {
  const deep = workflowGuidanceFor({ deepPtc: true });
  assert.ok(deep.includes(PTC_ADAPTATION_RULE));
  assert.match(deep, /按宿主 progress-updates 探测/);
  assert.match(deep, /是否委派由 AI 按收益判断/);
  assert.match(deep, /派：<首个子任务>/);
  assert.doesNotMatch(deep, /本插件已内置进度锚/);
  assert.ok(WORKFLOW_GUIDANCE.includes('本插件已内置进度锚'));
  assert.ok(!WORKFLOW_GUIDANCE.includes(PTC_ADAPTATION_RULE));
  assert.ok(WORKFLOW_GUIDANCE.includes('完成即确认'));
  assert.ok(anchorText(1, '', { deepPtc: true }).includes(PTC_ADAPTATION_RULE));
  assert.match(anchorText(1, '', { deepPtc: true }), /委派由 AI 按收益判断/);
  assert.ok(!anchorText(1, '').includes(PTC_ADAPTATION_RULE));
  assert.match(PTC_ADAPTATION_RULE, /await tools\.todo_write/);
  assert.match(PTC_ADAPTATION_RULE, /tools\.skill/);
  assert.match(PTC_ADAPTATION_RULE, /不追加进度锚/);
});

test('host switch controls the runtime skill and PTC hook behavior live', async () => {
  const harness = makeHarness(true);
  const ptc = { id: 'p1', preset: 'deep-ptc' };
  const normal = { id: 'n1', preset: 'workflow-gate' };
  assert.equal(harness.skill()?.name, 'workflow-gate');
  assert.equal(harness.skill()?.source, 'runtime');
  assert.match(harness.skill().content, /## 1\. 开工复述/);
  assert.match(harness.skill().content, /是否委派由你按收益判断/);
  assert.doesNotMatch(harness.skill().content, /默认「能拆就派」|≥4 次工具调用/);
  assert.match(harness.skill().content, /派：<首个子任务>/);
  assert.doesNotMatch(harness.skill().content, /反向否决未命中|命中：<三白名单>/);
  assert.match(harness.skill().description, /三段式工作流门面/);
  assert.ok(harness.sectionText(ptc).includes(PTC_ADAPTATION_RULE));
  assert.ok(!harness.sectionText(normal).includes(PTC_ADAPTATION_RULE));
  const p1 = await harness.pre({ session: ptc }, 1, [{ role: 'user', content: '执行任务' }]);
  assert.ok(messageText(p1.messages.at(-1)).includes(PTC_ADAPTATION_RULE));
  const pBase = [...p1.messages, { role: 'assistant', content: [{ type: 'text', text: '已取得事实。' }] }];
  const p2 = await harness.pre({ session: ptc }, 2, pBase);
  assert.equal(p2.messages.at(-1).source.kind, 'plugin:workflow-gate:progress', 'without native progress-updates, PTC falls back to built-in progress anchor');
  const n1 = await harness.pre({ session: normal }, 1, [{ role: 'user', content: '执行任务' }]);
  assert.ok(!messageText(n1.messages.at(-1)).includes(PTC_ADAPTATION_RULE));
  const nBase = [...n1.messages, { role: 'assistant', content: [{ type: 'text', text: '已取得事实。' }] }];
  const n2 = await harness.pre({ session: normal }, 2, nBase);
  assert.equal(n2.messages.at(-1).source.kind, 'plugin:workflow-gate:progress');
  harness.set(false);
  assert.equal(harness.skill(), undefined);
  assert.ok(!harness.sectionText(ptc).includes(PTC_ADAPTATION_RULE));
  const off = { id: 'p2', preset: 'deep-ptc' };
  const o1 = await harness.pre({ session: off }, 1, [{ role: 'user', content: '执行任务' }]);
  assert.ok(!messageText(o1.messages.at(-1)).includes(PTC_ADAPTATION_RULE));
  const oBase = [...o1.messages, { role: 'assistant', content: [{ type: 'text', text: '已取得事实。' }] }];
  const o2 = await harness.pre({ session: off }, 2, oBase);
  assert.equal(o2.messages.at(-1).source.kind, 'plugin:workflow-gate:progress');
  harness.set(true);
  assert.equal(harness.skill()?.name, 'workflow-gate');
  harness.dispose();
});

test('0.4 native progress-updates takes over the matching PTC progress scope when detected', async () => {
  const harness = makeHarness(true, 'deep-ptc');
  const ptc = { id: 'p-native', preset: 'deep-ptc' };
  assert.match(harness.sectionText(ptc), /已探测到原生 behavior:progress-updates/);
  const p1 = await harness.pre({ session: ptc }, 1, [{ role: 'user', content: '执行任务' }]);
  const pBase = [...p1.messages, { role: 'assistant', content: [{ type: 'text', text: '已取得事实。' }] }];
  const p2 = await harness.pre({ session: ptc }, 2, pBase);
  assert.equal(p2.messages.length, pBase.length, 'native progress-updates takes over; no duplicate plugin anchor');
  harness.dispose();
  const unrelated = makeHarness(true, 'workflow-gate');
  const ptcFallback = { id: 'p-fallback', preset: 'deep-ptc' };
  assert.match(unrelated.sectionText(ptcFallback), /未启用原生 progress-updates，回退本插件内置进度锚/);
  const f1 = await unrelated.pre({ session: ptcFallback }, 1, [{ role: 'user', content: '执行任务' }]);
  const fBase = [...f1.messages, { role: 'assistant', content: [{ type: 'text', text: '已取得事实。' }] }];
  const f2 = await unrelated.pre({ session: ptcFallback }, 2, fBase);
  assert.equal(f2.messages.at(-1).source.kind, 'plugin:workflow-gate:progress', 'progress registered in another preset must not silence this PTC scope');
  unrelated.dispose();
});

test('PTC continuation asks for one real run_code program containing tools.todo_write', () => {
  const harness = makeHarness(true);
  const session = { id: 'p3', preset: 'deep-ptc' };
  let steered;
  harness.emit('session/event', session, { type: 'assistant/message', data: { message: { role: 'assistant', content: [{ type: 'text', text: LEAKED_OPENING }] } } });
  harness.emit('agent/turn-stopping', { agent: { session, steer(message) { steered = message; } }, turn: 1 });
  const text = messageText(steered);
  assert.match(text, /真实工具调用 run_code/);
  assert.match(text, /await tools\.todo_write/);
  assert.equal(steered.source.kind, 'plugin:workflow-gate:turn-stopping');
  const offHarness = makeHarness(false);
  const plainSession = { id: 'p4', preset: 'deep-ptc' };
  let plainSteer;
  offHarness.emit('session/event', plainSession, { type: 'assistant/message', data: { message: { role: 'assistant', content: [{ type: 'text', text: LEAKED_OPENING }] } } });
  offHarness.emit('agent/turn-stopping', { agent: { session: plainSession, steer(message) { plainSteer = message; } }, turn: 1 });
  assert.match(messageText(plainSteer), /先 todo_write/);
  assert.doesNotMatch(messageText(plainSteer), /tools\.todo_write/);
});

test('client registers a settings page whose toggle writes deepPtcAdaptation', () => {
  const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
  let definition;
  vm.runInNewContext(source, { window: { __ModuleLoader__: { load(value) { definition = value; } } } });
  assert.equal(definition.id, 'dsh-workflow-gate');
  const react = { createElement() { return null; }, useCallback(fn) { return fn; }, useSyncExternalStore() { return null; }, useState(value) { return [value, () => {}]; } };
  const client = definition.factory(() => react);
  assert.deepEqual([...client.inject], ['slots', 'locale', 'configForms']);
  const registrations = [];
  const namespaces = [];
  let dictionary;
  client.apply({
    effect(fn) { return fn(); },
    locale: {
      bind(namespace) { return key => namespace === 'workflow-gate' ? dictionary?.zh?.[key] ?? key : key; },
      register(namespace, values) { namespaces.push(namespace); dictionary = values; return () => {}; },
      subscribe() { return () => {}; }, getSnapshot() { return { revision: 1 }; },
    },
    configForms: { get(namespace) { return { namespace }; }, whileServed(list, fn) { assert.deepEqual([...list], ['workflow-gate']); return fn(); } },
    slots: { inject(name, fn) { assert.equal(name, 'settings.section'); return fn(); }, register(options, component) { registrations.push({ options, component }); return () => {}; } },
  });
  assert.equal(namespaces[0], 'workflow-gate');
  assert.match(dictionary.zh.toggle, /Deep PTC/);
  assert.equal(registrations.length, 1);
  assert.equal(registrations[0].options.name, 'settings.section');
  assert.equal(registrations[0].options.id, 'workflow-gate');
  assert.equal(registrations[0].options.label(), '三段式工作流');
  assert.equal(typeof registrations[0].component, 'function');
  assert.match(source, /form\.mutate\(\[\{ op: 'set', path: \['deepPtcAdaptation'\], value: next \}\]/);
  assert.match(source, /role: 'switch'/);
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(pkg.exports['./client'], './client.js');
  assert.equal(pkg.dsh.client.platform, 'web');
  assert.ok(pkg.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-settings'));
  assert.ok(pkg.files.includes('client.js') && pkg.files.includes('locale'));
});

test('host leaves user authority to USER.md and anchors defer without restating it', () => {
  const harness = makeHarness(true);
  assert.equal(harness.sectionOrder('plugin:workflow-gate-authority'), 10250);
  assert.ok(harness.sectionText({ preset: 'standard' }).includes('本插件不重复声明'));
  assert.ok(anchorText(1, '').includes('本插件不重复声明'), 'per-turn anchor defers to USER.md without restating授权');
  assert.equal(isDeepPtcSession({ get: () => undefined }, { preset: 'deep-ptc:fast' }), true, '0.4 prefixed deep-ptc persona is recognized');
  assert.equal(isDeepPtcSession({ get: () => undefined }, { preset: 'standard' }), false);
  harness.dispose();
});

test('deep-ptc sessions get a workflow-first precedence block after the persona while other presets do not', () => {
  assert.equal(workflowAuthorityFor({ deepPtc: true }), DEEP_PTC_PRIMARY_TEXT);
  assert.equal(workflowAuthorityFor({ deepPtc: false }), '');
  const harness = makeHarness(true);
  const deep = harness.sectionText({ preset: 'deep-ptc' });
  const standard = harness.sectionText({ preset: 'standard' });
  assert.ok(deep.includes(DEEP_PTC_PRIMARY_TEXT), 'deep-ptc authority section carries the workflow-first block');
  assert.equal(standard.includes(DEEP_PTC_PRIMARY_TEXT), false, 'preset precedence text is scoped to deep-ptc');
  for (const phrase of ['workflow-gate 的流程、格式、判断权与委派规则为主', 'Deep PTC 的 persona 与工具说明为辅', 'Plan by expected size', 'Understand what the user really wants', '显式 /plan 仍按 plan mode', '已授权范围不重问', '不可逆仅指无备份且无法一句话恢复的破坏', '缓存临时清理/删除不请示']) assert.ok(DEEP_PTC_PRIMARY_TEXT.includes(phrase), phrase);
  assert.match(PTC_ADAPTATION_RULE, /workflow-gate 规则为主、宿主 PTC persona 为辅/);
  assert.ok(anchorText(1, '', { deepPtc: true }).includes(PTC_ADAPTATION_RULE));
  harness.dispose();
  const disabled = makeHarness(false);
  const off = disabled.sectionText({ preset: 'deep-ptc' });
  assert.equal(off.includes(DEEP_PTC_PRIMARY_TEXT), false, 'turning the Deep PTC adaptation off removes the preset-specific block');
  disabled.dispose();
});

test('0.4.1 built-in ptc Agent Mode preset is treated as a PTC session without the deep-ptc-only authority block', async () => {
  for (const preset of ['ptc', 'ptc:plan', 'deep-ptc', 'deep-ptc:fast']) {
    assert.equal(isPtcSession({ get: () => undefined }, { preset }), true, preset + ' is a PTC-shaped session');
  }
  for (const preset of ['standard', 'workflow-gate', 'ptc-plan', 'minimal', '', undefined]) {
    assert.equal(isPtcSession({ get: () => undefined }, { preset }), false, String(preset) + ' is not a PTC-shaped session');
  }
  assert.equal(isDeepPtcSession({ get: () => undefined }, { preset: 'ptc' }), false, 'built-in ptc is not deep-ptc');
  assert.equal(isPtcSession({ get: () => undefined }, { header: { agentPreset: 'ptc' } }), true, 'stored header fallback still recognizes ptc');

  const harness = makeHarness(true, 'ptc');
  const builtin = { id: 'ptc-native', preset: 'ptc' };
  const standard = { id: 'standard', preset: 'standard' };
  const text = harness.sectionText(builtin);
  assert.ok(text.includes(PTC_ADAPTATION_RULE), 'built-in ptc gets the PTC adaptation rule');
  assert.match(text, /已探测到原生 behavior:progress-updates/, 'built-in ptc with native progress-updates hands progress over');
  assert.equal(text.includes(DEEP_PTC_PRIMARY_TEXT), false, 'authority block stays deep-ptc-only');
  assert.equal(harness.sectionText(standard).includes(PTC_ADAPTATION_RULE), false, 'standard preset stays on standard guidance');
  assert.equal(harness.skill()?.name, 'workflow-gate', 'runtime skill is available');
  const p1 = await harness.pre({ session: builtin }, 1, [{ role: 'user', content: '执行任务' }]);
  assert.ok(messageText(p1.messages.at(-1)).includes(PTC_ADAPTATION_RULE), 'turn anchor carries PTC adaptation for ptc');
  const base = [...p1.messages, { role: 'assistant', content: [{ type: 'text', text: '已取得事实。' }] }];
  const p2 = await harness.pre({ session: builtin }, 2, base);
  assert.equal(p2.messages.length, base.length, 'native progress-updates takes over; no duplicate plugin anchor');
  harness.dispose();

  const fallback = makeHarness(true);
  const noNative = { id: 'ptc-fallback', preset: 'ptc' };
  assert.match(fallback.sectionText(noNative), /未启用原生 progress-updates，回退本插件内置进度锚/);
  assert.ok(fallback.sectionText(noNative).includes(PTC_ADAPTATION_RULE));
  assert.equal(fallback.sectionText(noNative).includes(DEEP_PTC_PRIMARY_TEXT), false);
  fallback.dispose();
});
