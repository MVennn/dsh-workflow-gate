import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { anchorText, progressText, TODO_CONFIRM_RULE, OPENING_TABLE_LITERAL, delegationRecheckText, delegationRecheckDue, DELEGATION_RECHECK_FIRST, DELEGATION_RECHECK_EVERY, DELEGATION_RECHECK_DENSE_UNTIL, DELEGATION_RECHECK_SPARSE_EVERY } from '../lib/anchor-text.js';
import { finalRepairText } from '../lib/format-guards.js';
import { WORKFLOW_GUIDANCE } from '../lib/index.js';
import { GATES, GATE_IDS, tagged, plain, SKILL_GATE_HEADINGS, SKILL_SKILL_FIELD } from '../lib/rules-manifest.js';

test('final-answer slots carry light definitions, not hard thresholds', () => {
  const skill = readFileSync(new URL('../skills/workflow-gate/SKILL.md', import.meta.url), 'utf8');
  const anchor = anchorText(1, '');
  const guidance = WORKFLOW_GUIDANCE;
  for (const text of [skill, anchor]) {
    for (const needle of ['别把结论搬上来', '别写成', '技能名', '真跑过', '从简']) assert.ok(text.includes(needle), 'missing slot hint: ' + needle);
  }
  assert.match(skill, /轻提醒（不设字数门槛/);
  assert.match(skill, /交付物本身/);
  assert.ok(skill.includes('轻任务 `## 结论` 同结论与改动'));
  assert.ok(guidance.includes('轻提醒：标题写话题'));
  const repair = finalRepairText(['横幅后须用独立 "---" 分隔'], 2, true);
  assert.ok(repair.includes('怎么走到的：关键步骤与决定，从简，不复述结论'));
});

test('opening restatement slots carry light definitions, not hard thresholds', () => {
  const skill = readFileSync(new URL('../skills/workflow-gate/SKILL.md', import.meta.url), 'utf8');
  const anchor = anchorText(1, '');
  const guidance = WORKFLOW_GUIDANCE;
  for (const text of [skill, anchor]) {
    for (const needle of ['别把做法/结论搬上来', '通常比横幅短', '这一轮要办成什么', '不是结果']) assert.ok(text.includes(needle), 'missing opening hint: ' + needle);
  }
  assert.ok(skill.includes('开工复述见 §1'));
  for (const text of [anchor, guidance]) {
    assert.ok(text.includes('开工复述槽位：标题写本轮话题'));
    assert.ok(text.includes('复述锁模板'), 'missing locked-template rule');
    assert.match(text, /≤20 字/);
    assert.match(text, /不自创字段\/章节/);
  }
  assert.ok(skill.includes('开工复述锁模板'));
});

test('rule anchor explains gates for the turn', () => {
  const s = anchorText(3, '上一轮无遗漏');
  assert.match(s, /第 3 轮/);
  assert.match(s, /开工表/);
  assert.doesNotMatch(s, /## 开工表/);
  assert.match(s, /两列五项竖排表/);
  assert.match(s, /不得横排五列/);
  assert.doesNotMatch(s, /五栏/);
  assert.match(s, /相邻二级区块之间都用独立 --- 行分隔/);
  assert.match(s, /独立 --- → ## 验证证据/);
  assert.match(s, /≤40/);
  assert.match(s, /上一轮无遗漏/);
  assert.doesNotMatch(s, /YG/i);
});

test('G1-G5 gate labels are traceable in both injected surfaces', () => {
  const anchor = anchorText(1, '');
  const guidance = WORKFLOW_GUIDANCE;
  for (const [text, label] of [[anchor, 'anchor'], [guidance, 'guidance']]) {
    for (const gate of GATE_IDS) {
      assert.ok(text.includes(gate), label + ' missing gate label: ' + gate);
    }
  }
  assert.match(guidance, /G2 开工复述/);
  assert.match(anchor, /\[G2\] 分档/);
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
  assert.ok(!progressText(2, 0).includes(TODO_CONFIRM_RULE));
  assert.ok(!progressText(4, 3).includes(TODO_CONFIRM_RULE));
  assert.ok(WORKFLOW_GUIDANCE.includes(TODO_CONFIRM_RULE));
});

test('the rulebook and preset keep the finish-and-confirm contract', () => {
  const skill = readFileSync(new URL('../skills/workflow-gate/SKILL.md', import.meta.url), 'utf8');
  assert.match(skill, /完成即确认/);
  assert.match(skill, /立刻 `todo_write` 把它标 `completed`/);
  assert.match(skill, /禁止把多个已完成项攒到收尾一次性确认/);

  assert.doesNotMatch(skill, /^## 开工表$/m);
  assert.match(skill, /---\n\n\| 项 \| 值 \|/);
  assert.match(skill, /相邻的二级区块之间都单独放一行/);
  assert.match(skill, /每个区段标题前须有独立一行/);
  assert.match(skill, /两列五项竖排表/);
  assert.match(skill, /禁止把五项摊成横向五列/);
  assert.doesNotMatch(skill, /五栏/);

  const patch = readFileSync(new URL('../cordis.patch.yml', import.meta.url), 'utf8');
  assert.match(patch, /- 每完成一个 todo 小任务立刻 todo_write 把它标 completed/);
  const block = patch.slice(patch.indexOf('- id: tool-todo'));
  const config = block.slice(0, block.indexOf('- id:', 10));
  assert.match(config, /allowParallelInProgress: true/);
  assert.match(config, /reminder:\n\s+enabled: true/);
  assert.match(config, /intervalSteps: 4/);
});

test('G4 delegation is judged by benefit while one-owner and retry constraints remain', () => {
  const skill = readFileSync(new URL('../skills/workflow-gate/SKILL.md', import.meta.url), 'utf8');
  const anchor = anchorText(1, '');
  assert.match(skill, /是否委派由你按收益判断/);
  assert.match(skill, /不设默认或数量阈值/);
  assert.match(skill, /不设封闭的原因清单/);
  assert.match(skill, /不派：<原因\+对象>/);
  assert.match(skill, /一事一主/);
  assert.match(skill, /宿主确认失败、终止或明确不可继续/);
  assert.match(skill, /不得为写任务书先检索该分片/);
  assert.match(skill, /PTC 会话里它指同一个 run_code 程序中 `await tools\.todo_write\(\.\.\.\)` 后紧接 `tools\.subagent\(\.\.\.\)`/);
  assert.match(anchor, /委派由 AI 按收益判断/);
  assert.match(anchor, /不设默认或数量阈值/);
  assert.match(anchor, /派：<首个子任务>/);
  assert.match(anchor, /不派：<原因\+对象>/);
  assert.match(WORKFLOW_GUIDANCE, /是否委派由 AI 按收益判断/);
  assert.match(WORKFLOW_GUIDANCE, /不设默认或数量阈值/);
  assert.match(WORKFLOW_GUIDANCE, /一事一主/);
  assert.match(WORKFLOW_GUIDANCE, /派：<首个子任务>/);
  const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');
  const readme = read('../README.md');
  const detail = read('../docs/DETAIL.md');
  const cordis = read('../cordis.patch.yml');
  assert.match(readme, /委派由 AI 按收益判断/);
  assert.match(detail, /由 AI 按收益判断/);
  assert.match(cordis, /委派判据\/防重复分工/);
  for (const text of [skill, anchor, WORKFLOW_GUIDANCE, readme, detail]) {
    assert.doesNotMatch(text, /默认「?能拆就派」?|默认能拆就派|充分信号.*门槛|≥4 次工具调用|≥10 次读|≥2 个独立目标|≥1 块可独立/);
  }
  for (const text of [skill, anchor, WORKFLOW_GUIDANCE, readme, detail, cordis]) {
    assert.doesNotMatch(text, /反向否决未命中|命中：<六类短名>|命中：<三白名单>|先反向否决|三白名单/);
    assert.doesNotMatch(text, /≥6 次工具/);
  }
});

test('boundary section means only what this round evidence does not cover', () => {
  const skill = readFileSync(new URL('../skills/workflow-gate/SKILL.md', import.meta.url), 'utf8');
  const anchor = anchorText(1, '');
  for (const text of [skill, anchor, WORKFLOW_GUIDANCE]) {
    assert.match(text, /还没被[^\n]{0,8}验证证据[^\n]{0,4}撑住/);
    assert.match(text, /全有证据写\s*[「`]无[」`]/);
  }
  assert.match(skill, /只答一件事：本轮「结论与改动」里哪些话还没被本轮「验证证据」撑住/);
  assert.match(skill, /没验证的点 \+ 原因 \+ 会影响什么/);
  assert.match(skill, /只收四类/);
  assert.match(skill, /做了但只读了代码\/文档没执行/);
  assert.match(skill, /只测了部分路径\/分支\/平台\/样本/);
  assert.match(skill, /环境或权限不允许实测/);
  assert.match(skill, /沿用旧证据本轮没重跑/);
  assert.match(skill, /不写泛泛的项目局限、后续建议、可选优化、不敢动\/没顺手做的事/);
  assert.match(skill, /本轮没做但该做的事（归 `\[待补: …\]`）/);
  for (const text of [anchor, WORKFLOW_GUIDANCE]) assert.match(text, /只写本轮结论还没被验证证据撑住的部分/);
  const repair = finalRepairText(['横幅后须用独立 "---" 分隔'], 2, true);
  assert.match(repair, /只写本轮结论还没被验证证据撑住的部分：没验证的点 \+ 原因 \+ 会影响什么；全有证据写「无」/);
});

test('delegation recheck decays after 18 steps and never asks to resend the opening restatement', () => {
  assert.equal(DELEGATION_RECHECK_FIRST, 3);
  assert.equal(DELEGATION_RECHECK_EVERY, 6);
  assert.equal(DELEGATION_RECHECK_DENSE_UNTIL, 18);
  assert.equal(DELEGATION_RECHECK_SPARSE_EVERY, 30);
  const due = [];
  for (let step = 1; step <= 100; step++) if (delegationRecheckDue(step)) due.push(step);
  assert.deepEqual(due, [3, 9, 15, 48, 78]);
  for (const step of [4, 6, 12, 18, 19, 21, 24, 30, 37, 42, 47, 49, 57, 79, 89, 98, 109, 171]) assert.equal(delegationRecheckDue(step), false, 'step ' + step + ' is outside the decayed schedule');
  for (const step of [108, 138, 168, 198]) assert.equal(delegationRecheckDue(step), true, 'step ' + step + ' stays on the 30-step tail');
  assert.equal(delegationRecheckDue(0), false);
  assert.equal(delegationRecheckDue(2.5), false);
  const text = delegationRecheckText(3);
  assert.match(text, /委派复查锚 · 第 3 步/);
  assert.match(text, /当步就派/);
  assert.match(text, /已派不重派/);
  assert.match(text, /不硬凑/);
  assert.match(text, /开工复述与开工表不重发/);
  assert.equal(delegationRecheckText(18), delegationRecheckText(3).replace('第 3 步', '第 18 步'), 'step 18 is still the full reminder');
  const brief = delegationRecheckText(48);
  assert.match(brief, /委派复查锚 · 第 48 步/);
  assert.match(brief, /当步派/);
  assert.match(brief, /已派不重派/);
  assert.match(brief, /不硬凑/);
  assert.ok(brief.length < text.length, 'the tail reminder is shorter than the full one');
  assert.doesNotMatch(brief, /按现已拿到的事实回看/);
  for (const surface of [anchorText(1, ''), WORKFLOW_GUIDANCE]) {
    assert.match(surface, /前 18 步每 6 步、之后每 30 步/);
    assert.match(surface, /后段为短版/);
    assert.match(surface, /不重发开工复述/);
    assert.match(surface, /委派格.*当场给结论|当场定论/);
  }
  const skill = readFileSync(new URL('../skills/workflow-gate/SKILL.md', import.meta.url), 'utf8');
  assert.match(skill, /当场定论，不许挂起/);
  assert.match(skill, /委派复查锚不受此限制/);
  assert.match(skill, /前 18 步每 6 步、之后每 30 步/);
  assert.match(skill, /后段只用短版/);
  assert.match(skill, /复查不重发开工复述、不改写开工表/);
});

test('pre-final reconciliation and compressed pointer recheck are required on every surface', () => {
  const skill = readFileSync(new URL('../skills/workflow-gate/SKILL.md', import.meta.url), 'utf8');
  for (const [text, label] of [[skill, 'skill'], [anchorText(1, ''), 'anchor'], [WORKFLOW_GUIDANCE, 'guidance']]) {
    assert.ok(text.includes('交付前对账'), label + ' missing pre-final reconciliation');
    assert.ok(text.includes('做完的标志'), label + ' missing done-criteria tie-in');
  }
  assert.match(skill, /完成语义闭环/);
  assert.match(skill, /用户本轮原话逐条比对验证证据/);
  assert.match(skill, /有缺口就补做或标/);
  assert.match(skill, /触发压缩后/);
  assert.match(skill, /记忆指针复核/);
  assert.match(skill, /grep 确认所指文件\/行号/);
  for (const text of [anchorText(1, ''), WORKFLOW_GUIDANCE]) assert.match(text, /压缩后复核记忆指针/);
});

// ── 四副本收敛：规则要点清单驱动的一致性安全网 ─────────────────────────
// 每条规则要点是机器可读正本；四个注入面（skill 正本 / 提示摘要 / 每轮规则锚 / persona）
// 各自措辞与长度不同，但必须都能被清单里的 needle 命中。改规则时改清单 + 各面，本测试兜底防漂移。
// persona 预算极小（365/365）且只负责少数要点，值为 null 表示该条不约束 persona。
const RULES_INVARIANTS = [
  { id: 'G1-G5 编号可追溯', surfaces: {
    skill: GATE_IDS,
    anchor: GATE_IDS.map((id) => '[' + id + ']'),
    guidance: [GATE_IDS[0], plain(GATES.OPENING) + ' 开工复述', GATE_IDS[2], GATE_IDS[3], GATE_IDS[4]], persona: null,
  } },
  { id: '开工两列五项竖排表', surfaces: {
    skill: ['两列五项竖排表', '开工复述锁模板'], anchor: ['两列五项竖排表', '复述锁模板'],
    guidance: ['两列五项竖排表', '复述锁模板'], persona: ['开工复述锁模板', '两列五项竖排开工表'],
  } },
  { id: '进度首行 40 字以内', surfaces: {
    skill: ['40 字'], anchor: ['40 字'], guidance: ['40 字'], persona: ['40 字'],
  } },
  { id: 'todo 完成即确认', surfaces: {
    skill: ['完成即确认'], anchor: ['完成即确认'],
    guidance: ['完成即确认'], persona: ['每完成一个 todo 小任务立刻 todo_write'],
  } },
  { id: '最终答复标题起 + 横幅 + 独立分隔', surfaces: {
    skill: ['最终答复首字符', '横幅'], anchor: ['最终答复 # 起', '横幅'],
    guidance: ['最终答复 # 起', '横幅'], persona: ['最终答复以 # 起', '横幅'],
  } },
  { id: '委派按收益判断', surfaces: {
    skill: ['按收益判断'], anchor: ['按收益判断'],
    guidance: ['按收益判断'], persona: ['委派判据'],
  } },
  { id: '取证 A/B/C 三档', surfaces: {
    skill: ['A 免搜', 'B 轻搜', 'C 全搜'], anchor: ['A 免搜/B 轻搜/C 全搜'],
    guidance: ['A 免搜/B 轻搜/C 全搜'], persona: null,
  } },
  { id: '交付前对账与压缩指针复核', surfaces: {
    skill: ['交付前对账', '做完的标志', '记忆指针'], anchor: ['交付前对账'],
    guidance: ['交付前对账'], persona: null,
  } },
];

test('rules-invariants: every core rule is present on every injected surface', () => {
  const surfaces = {
    skill: readFileSync(new URL('../skills/workflow-gate/SKILL.md', import.meta.url), 'utf8'),
    anchor: anchorText(1, ''),
    guidance: WORKFLOW_GUIDANCE,
    persona: readFileSync(new URL('../cordis.patch.yml', import.meta.url), 'utf8'),
  };
  for (const rule of RULES_INVARIANTS) {
    for (const [name, needles] of Object.entries(rule.surfaces)) {
      if (needles === null) continue;
      for (const needle of needles) {
        assert.ok(surfaces[name].includes(needle), rule.id + ' missing on ' + name + ': ' + needle);
      }
    }
  }
  // 双向：清单须真的覆盖 persona，且每个面至少被一条规则约束，防止清单空转。
  assert.ok(RULES_INVARIANTS.some(r => r.surfaces.persona !== null), 'persona must be covered');
  for (const name of Object.keys(surfaces)) {
    assert.ok(RULES_INVARIANTS.some(r => r.surfaces[name] !== null), name + ' has no invariant');
  }
});

test('opening table literal is identical across all injected surfaces', () => {
  const expectedFields = ['| 项 | 值 |', '| 做完的标志 |', '| 最大假设 |', '| 技能 |', '| 取证 |', '| 委派 |'];
  assert.equal(OPENING_TABLE_LITERAL, ['| 项 | 值 |', '| --- | --- |', ...expectedFields.slice(1).map((f) => f + ' … |')].join('\n'));
  assert.equal(OPENING_TABLE_LITERAL.split('\n').length, 7, 'opening table must be 7 physical lines');
  const surfaces = {
    anchor: anchorText(1, ''),
    guidance: WORKFLOW_GUIDANCE,
  };
  for (const [name, text] of Object.entries(surfaces)) {
    assert.ok(text.includes(OPENING_TABLE_LITERAL), name + ' missing literal opening table: ' + OPENING_TABLE_LITERAL);
  }
  const persona = readFileSync(new URL('../cordis.patch.yml', import.meta.url), 'utf8');
  const personaLines = persona.split(/\r?\n/).map((l) => l.replace(/^\s{16}/, ''));
  assert.ok(personaLines.join('\n').includes(OPENING_TABLE_LITERAL), 'persona missing multiline literal opening table');
  const skill = readFileSync(new URL('../skills/workflow-gate/SKILL.md', import.meta.url), 'utf8');

  for (const field of expectedFields) {
    assert.ok(skill.includes(field), 'skill template missing field: ' + field);
  }
});

// ── 阶段三·编号漂移检测 ─────────────────────────────────────────────────
// SKILL 正本的五个门标题与技能字段编号是手写的。这里从 manifest 的编号(GATES)组装
// 期望字符串并断言逐字命中：manifest 改了编号却忘改 SKILL 时，此测试立即失败。
test('gate IDs stay in sync between manifest and SKILL headings', () => {
  const skill = readFileSync(new URL('../skills/workflow-gate/SKILL.md', import.meta.url), 'utf8');
  for (const heading of Object.values(SKILL_GATE_HEADINGS)) {
    const expected = heading.prefix + plain(heading.gate) + '）';
    assert.ok(skill.includes(expected), 'SKILL missing gate heading: ' + expected);
  }
  const skillField = SKILL_SKILL_FIELD.prefix + plain(SKILL_SKILL_FIELD.gate) + '）';
  assert.ok(skill.includes(skillField), 'SKILL missing skill field: ' + skillField);
  // 反向：manifest 编号集合须与 GATE_IDS 完全一致，防止标题映射漏门或错号。
  const mapped = Object.values(SKILL_GATE_HEADINGS).map((h) => plain(h.gate)).concat(plain(SKILL_SKILL_FIELD.gate));
  assert.deepEqual([...mapped].sort(), [...GATE_IDS].sort());
});
