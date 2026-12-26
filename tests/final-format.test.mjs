import { test } from 'node:test';
import assert from 'node:assert/strict';
import { finalFormatIssues, finalRepairText, openingFormatIssues } from '../lib/format-guards.js';
import { applyTurnStopGuard, installTurnAnchor } from '../lib/turn-anchor.js';

const LIGHT_FINAL = [
  '# 答案是 2',
  '',
  '> 1 + 1 = 2',
  '',
  '---',
  '',
  '## 结论',
  '',
  '答案是 **2**。',
].join('\n');

const FULL_FINAL = [
  '# 修复最终答复格式门禁',
  '',
  '> 不合规的最终答复会在收尾被拦下并自动修正。',
  '',
  '---',
  '',
  '## 结论与改动',
  '',
  '- 在 `lib/turn-anchor.js:121` 补最终答复格式门禁，并回读验证结果。',
  '',
  '---',
  '',
  '## 验证证据',
  '',
  '- `node tools/ci/check.mjs`：exit 0，测试全部通过。',
  '',
  '---',
  '',
  '## 边界/未验证',
  '',
  '- 当前宿主进程尚未重载。',
  '',
  '---',
  '',
  '## 过程',
  '',
  '- 定位缺口 → 补门禁与测试 → 跑仓库检查。',
].join('\n');

const OPENING = [
  '# 排查最终回复',
  '',
  '> 先把格式门禁补上并验证。',
  '',
  '---',
  '',
  '| 项 | 值 |',
  '| --- | --- |',
  '| 做完的标志 | 修复门禁并通过检查 |',
  '| 最大假设 | 收尾没有格式校验 |',
  '| 技能 | workflow-gate |',
  '| 取证 | A 免搜 |',
  '| 委派 | 派：先复核委派规则与相关测试 |',
].join('\n');

test('finalFormatIssues accepts light and full G5 replies, including CRLF', () => {
  assert.deepEqual(finalFormatIssues(LIGHT_FINAL), []);
  assert.deepEqual(finalFormatIssues(FULL_FINAL), []);
  assert.deepEqual(finalFormatIssues(FULL_FINAL.replaceAll('\n', '\r\n'), { requireSections: true }), []);
});

test('openingFormatIssues reuses normalized lines without changing CRLF results', () => {
  const crlf = OPENING.replaceAll('\n', '\r\n');
  assert.deepEqual(openingFormatIssues(OPENING), []);
  assert.deepEqual(openingFormatIssues(crlf), []);
  const broken = OPENING.replace('> 先把格式门禁补上并验证。\n', '');
  const brokenCrlf = broken.replaceAll('\n', '\r\n');
  assert.deepEqual(openingFormatIssues(crlf), openingFormatIssues(OPENING));
  assert.deepEqual(openingFormatIssues(brokenCrlf), openingFormatIssues(broken));
  assert.ok(openingFormatIssues(broken).length > 0);
});

test('finalFormatIssues rejects missing title, banner, rule, or conclusion body', () => {
  assert.deepEqual(finalFormatIssues('已完成。'), ['首字符须是 "# " 一级标题']);
  assert.deepEqual(finalFormatIssues('  # 标题\n\n> 横幅\n\n---\n\n正文'), [], 'leading blank before the title is tolerated');
  assert.deepEqual(finalFormatIssues('\uFEFF# 标题\n\n> 横幅\n\n---\n\n正文'), [], 'a BOM before the title is tolerated');
  assert.match(finalFormatIssues('## 结论\n\n> 横幅\n\n---\n\n正文')[0], /首字符/);
  assert.match(finalFormatIssues('# 标题\n\n---\n\n正文')[0], /横幅/);
  assert.match(finalFormatIssues('# 标题\n\n> 横幅\n\n## 结论\n正文')[0], /---/);
  assert.match(finalFormatIssues('# 标题\n\n> 横幅\n\n---\n\n   ')[0], /结论正文/);
});

test('finalFormatIssues requires G5 sections in order for tool turns', () => {
  assert.deepEqual(finalFormatIssues(FULL_FINAL, { requireSections: true }), []);
  const noProcess = FULL_FINAL.replace('## 过程', '## 备注');
  assert.match(finalFormatIssues(noProcess, { requireSections: true })[0], /过程/);

  const outOfOrder = [
    '# 标题', '', '> 横幅', '', '---', '',
    '## 结论与改动', '无', '',
    '---', '',
    '## 边界/未验证', '无', '',
    '---', '',
    '## 验证证据', 'exit 0', '',
    '---', '',
    '## 过程', '无',
  ].join('\n');
  assert.match(finalFormatIssues(outOfOrder, { requireSections: true })[0], /收尾骨架缺少或错序/);

  const splitSections = [
    '# 标题', '', '> 横幅', '', '---', '',
    '## 结论', '无', '',
    '---', '',
    '## 改动', 'lib/a.js:1', '',
    '---', '',
    '## 验证证据', 'exit 0', '',
    '---', '',
    '## 边界/未验证', '无', '',
    '---', '',
    '## 过程', '无',
  ].join('\n');
  assert.match(finalFormatIssues(splitSections, { requireSections: true })[0], /收尾骨架缺少或错序：结论与改动/);
  const onlyUnverified = FULL_FINAL.replace('## 验证证据', '## 备注');
  assert.match(finalFormatIssues(onlyUnverified, { requireSections: true })[0], /验证证据/);
});

test('finalFormatIssues requires an independent --- before every later section', () => {
  const noDividerBeforeEvidence = FULL_FINAL.replace('\n---\n\n## 验证证据', '\n## 验证证据');
  assert.deepEqual(finalFormatIssues(noDividerBeforeEvidence, { requireSections: true }), ['区块「验证证据」前须用独立 "---" 分隔']);
  const noDividerBeforeBoundary = FULL_FINAL.replace('\n---\n\n## 边界/未验证', '\n## 边界/未验证');
  assert.deepEqual(finalFormatIssues(noDividerBeforeBoundary, { requireSections: true }), ['区块「边界/未验证」前须用独立 "---" 分隔']);
  const noDividerBeforeProcess = FULL_FINAL.replace('\n---\n\n## 过程', '\n## 过程');
  assert.deepEqual(finalFormatIssues(noDividerBeforeProcess, { requireSections: true }), ['区块「过程」前须用独立 "---" 分隔']);
  const inlineMarker = FULL_FINAL.replace('\n---\n\n## 验证证据', '\n文字 ---\n\n## 验证证据');
  assert.deepEqual(finalFormatIssues(inlineMarker, { requireSections: true }), ['区块「验证证据」前须用独立 "---" 分隔']);
  const noBlankBeforeDivider = FULL_FINAL.replace('\n\n---\n\n## 验证证据', '\n---\n\n## 验证证据');
  assert.deepEqual(finalFormatIssues(noBlankBeforeDivider, { requireSections: true }), [], 'no blank line before the divider is tolerated');
  const noBlankAfterDivider = FULL_FINAL.replace('\n\n---\n\n## 验证证据', '\n\n---\n## 验证证据');
  assert.deepEqual(finalFormatIssues(noBlankAfterDivider, { requireSections: true }), [], 'no blank line after the divider is tolerated');

  assert.deepEqual(finalFormatIssues(FULL_FINAL, { requireSections: true }), []);
});

test('finalFormatIssues requires a decidable evidence marker in the verification section', () => {
  const hollow = FULL_FINAL.replace('- `node tools/ci/check.mjs`：exit 0，测试全部通过。', '- 已验证，问题都处理好了。');
  assert.match(finalFormatIssues(hollow, { requireSections: true })[0], /可判定标记/);
  assert.deepEqual(finalFormatIssues(FULL_FINAL, { requireSections: true }), []);
  const pathOnly = FULL_FINAL.replace('- `node tools/ci/check.mjs`：exit 0，测试全部通过。', '- 回读 lib/a.js:42。');
  assert.deepEqual(finalFormatIssues(pathOnly, { requireSections: true }), []);
});

test('finalFormatIssues rejects hollow markers that merely mention pass/fail or a bare tool name', () => {
  const hollowVariants = [
    '全部通过，没问题。',
    '测试失败，已修复。',
    '全绿，没毛病。',
    '配置生效。node 这个词。',
    '验证通过。',
    '完成于 13:30，没问题。',
    '开始 9:00 结束。',
    '13:30:00',
    'node is installed',
    'make sure everything works',
    'git and npm both used',
    'pytest concepts are clear',
  ];
  for (const evidence of hollowVariants) {
    const reply = FULL_FINAL.replace('- `node tools/ci/check.mjs`：exit 0，测试全部通过。', '- ' + evidence);
    assert.match(finalFormatIssues(reply, { requireSections: true })[0], /可判定标记/, '应拦下空话：' + evidence);
  }
});

test('finalFormatIssues accepts hard markers: exit code, count, path:line, command with argument', () => {
  const hardVariants = [
    'node tools/ci/check.mjs：exit 0。',
    'exit code: 0',
    '回读 lib/a.js:42。',
    '55 pass / 0 fail',
    '55 tests, 0 failures',
    'git commit → exit 0。',
    'npm run build 成功。',
    'git status 干净。',
    'git diff 无输出。',
    'git log -1 确认。',
    'npm install 成功。',
    'pwsh tools/x.ps1 通过。',
    'make test 全过。',
    'python -m pytest 通过。',
    'dotnet build 成功。',
  ];
  for (const evidence of hardVariants) {
    const reply = FULL_FINAL.replace('- `node tools/ci/check.mjs`：exit 0，测试全部通过。', '- ' + evidence);
    assert.deepEqual(finalFormatIssues(reply, { requireSections: true }), [], '应放行硬证据：' + evidence);
  }
});

test('finalFormatIssues ignores headings inside fenced code blocks', () => {
  const fencedExample = [
    '# 标题', '', '> 横幅', '', '---', '',
    '## 结论与改动', '示例：', '\x60\x60\x60markdown',
    '## 验证证据', '', '---', '', '## 边界/未验证', '', '---', '', '## 过程', '\x60\x60\x60', '',
    '---', '',
    '## 验证证据', 'exit 0', '',
    '---', '',
    '## 边界/未验证', '无', '',
    '---', '',
    '## 过程', '无',
  ].join('\n');
  assert.deepEqual(finalFormatIssues(fencedExample, { requireSections: true }), []);

  const fencedDecoy = [
    '# 标题', '', '> 横幅', '', '---', '',
    '## 结论与改动', '示例：', '\x60\x60\x60markdown', '---', '', '## 验证证据', '', '---', '', '## 边界/未验证', '', '---', '', '## 过程', '\x60\x60\x60', '',
    '仍缺分隔线',
    '## 验证证据', 'exit 0', '',
    '---', '',
    '## 边界/未验证', '无', '',
    '---', '',
    '## 过程', '无',
  ].join('\n');
  assert.deepEqual(finalFormatIssues(fencedDecoy, { requireSections: true }), ['区块「验证证据」前须用独立 "---" 分隔']);
});

test('finalRepairText carries the missing issue and a copyable skeleton', () => {
  const full = finalRepairText(['横幅后须用独立 "---" 分隔'], 2, true);
  assert.match(full, /第 2 次修正/);
  assert.match(full, /横幅后须用独立/);
  assert.match(full, /## 验证证据/);
  assert.match(full, /---\n\n## 验证证据/);
  assert.match(full, /不要重做已完成工作/);
  const light = finalRepairText(['首字符须是 "# " 一级标题'], 1, false);
  assert.match(light, /## 结论/);
  assert.doesNotMatch(light, /## 验证证据/);
});

function setupGuard() {
  const handlers = new Map();
  const ctx = {
    on(name, fn) {
      const list = handlers.get(name) || [];
      list.push(fn);
      handlers.set(name, list);
    },
  };
  applyTurnStopGuard(ctx);
  return {
    handlers,
    event(session, event) {
      for (const fn of handlers.get('session/event') || []) fn(session, event);
    },
    stopping(agent, turn) {
      for (const fn of handlers.get('agent/turn-stopping') || []) fn({ agent, turn });
    },
  };
}

function setupSession() {
  const session = { id: 's-final-format' };
  const steers = [];
  return { session, steers, agent: { session, steer(message) { steers.push(message); } } };
}

const assistant = (text) => ({
  type: 'assistant/message',
  data: { message: { role: 'assistant', content: [{ type: 'text', text }] } },
});

const toolCall = (turn) => ({
  type: 'tool/call',
  data: { turn, step: 1, callId: 'call-1', name: 'read', arguments: '{}' },
});

test('turn-stopping repairs a bare final reply and accepts the corrected answer', () => {
  const { event, stopping } = setupGuard();
  const { session, agent, steers } = setupSession();

  event(session, assistant('已完成，改好了。'));
  stopping(agent, 1);
  assert.equal(steers.length, 1);
  assert.equal(steers[0].role, 'user');
  assert.equal(steers[0].source.kind, 'plugin:workflow-gate:final-format');
  assert.match(steers[0].content[0].text, /收尾格式门禁 · 第 1 次修正/);
  assert.match(steers[0].content[0].text, /首字符/);
  assert.match(steers[0].content[0].text, /## 结论/);

  event(session, assistant(LIGHT_FINAL));
  stopping(agent, 1);
  assert.equal(steers.length, 1);
});

test('tool turns require the full G5 skeleton, and valid full replies pass', () => {
  const { event, stopping } = setupGuard();
  const { session, agent, steers } = setupSession();

  event(session, toolCall(8));
  event(session, assistant(LIGHT_FINAL));
  stopping(agent, 8);
  assert.equal(steers.length, 1);
  assert.match(steers[0].content[0].text, /收尾骨架缺少或错序：结论与改动/);
  assert.match(steers[0].content[0].text, /## 验证证据/);

  event(session, assistant(FULL_FINAL));
  stopping(agent, 8);
  assert.equal(steers.length, 1);
});

test('turn-stopping steers a final reply missing a section divider and accepts the fix', () => {
  const { event, stopping } = setupGuard();
  const { session, agent, steers } = setupSession();

  const missingDivider = FULL_FINAL.replace('\n---\n\n## 验证证据', '\n## 验证证据');
  event(session, toolCall(12));
  event(session, assistant(missingDivider));
  stopping(agent, 12);
  assert.equal(steers.length, 1);
  assert.equal(steers[0].source.kind, 'plugin:workflow-gate:final-format');
  assert.match(steers[0].content[0].text, /区块「验证证据」前须用独立 "---" 分隔/);

  event(session, assistant(FULL_FINAL));
  stopping(agent, 12);
  assert.equal(steers.length, 1);
});

test('final repair is capped at two steers per turn', () => {
  const { event, stopping } = setupGuard();
  const { session, agent, steers } = setupSession();

  event(session, toolCall(9));
  event(session, assistant('第一版仍缺格式'));
  stopping(agent, 9);
  event(session, assistant('第二版仍缺格式'));
  stopping(agent, 9);
  event(session, assistant('第三版仍缺格式'));
  stopping(agent, 9);

  assert.equal(steers.length, 2);
  assert.match(steers[0].content[0].text, /第 1 次修正/);
  assert.match(steers[1].content[0].text, /第 2 次修正/);
});

test('opening restatement still uses its own auto-continue guard', () => {
  const { event, stopping } = setupGuard();
  const { session, agent, steers } = setupSession();

  event(session, assistant(OPENING));
  stopping(agent, 10);
  assert.equal(steers.length, 1);
  assert.equal(steers[0].source.kind, 'plugin:workflow-gate:turn-stopping');
  assert.match(steers[0].content[0].text, /开工复述已收到/);
});

test('pending final repair suppresses the next progress anchor', async () => {
  const handlers = new Map();
  const ctx = {
    on(name, fn) {
      const list = handlers.get(name) || [];
      list.push(fn);
      handlers.set(name, list);
    },
  };
  installTurnAnchor(ctx);
  const { session, agent, steers } = setupSession();
  const emit = (type, payload) => { for (const fn of handlers.get(type) || []) fn(payload); };
  const emitSessionEvent = (event) => {
    for (const fn of handlers.get('session/event') || []) fn(session, event);
  };
  const preStep = handlers.get('agent/pre-step')[0];
  const original = { id: 'u-1', role: 'user', content: [{ type: 'text', text: '直接回答即可' }], source: { kind: 'user' } };

  emitSessionEvent(assistant('未按模板的答复'));
  emit('agent/turn-stopping', { agent, turn: 11 });
  assert.equal(steers.length, 1);

  const messages = [original, steers[0]];
  const decision = { messages };
  const payload = { agent, messages: [original], step: 2, turn: 11 };
  const repaired = await preStep(payload, async () => decision);
  assert.equal(repaired, decision);
  assert.ok(!repaired.messages.some((m) => m.source && m.source.kind === 'plugin:workflow-gate:progress'));

  const normal = await preStep(
    { agent, messages: [original], step: 2, turn: 12 },
    async () => ({ messages: [original] }),
  );
  assert.equal(normal.messages.at(-1).source.kind, 'plugin:workflow-gate:progress');
});
