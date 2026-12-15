import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { anchorText, progressText, finalRepairText, TODO_CONFIRM_RULE } from '../lib/anchor-text.js';
import { WORKFLOW_GUIDANCE } from '../lib/index.js';

test('final-answer slots carry light definitions, not hard thresholds', () => {
  const skill = readFileSync(new URL('../skills/workflow-gate/SKILL.md', import.meta.url), 'utf8');
  const anchor = anchorText(1, '');
  const guidance = WORKFLOW_GUIDANCE;
  for (const text of [skill, anchor]) {
    for (const needle of ['话题标签', '不写结论', '一句话主结论', '真跑过', '从简']) assert.ok(text.includes(needle), 'missing slot hint: ' + needle);
  }
  assert.match(skill, /给方向，不设字数门槛/);
  assert.match(skill, /交付物本身/);
  assert.ok(skill.includes('轻任务 `## 结论` 同结论与改动'));
  assert.ok(guidance.includes('标题写话题不写结论'));
  const repair = finalRepairText(['横幅后须用独立 "---" 分隔'], 2, true);
  assert.ok(repair.includes('怎么走到的：关键步骤与决定，从简，不复述结论'));
});

test('opening restatement slots carry light definitions, not hard thresholds', () => {
  const skill = readFileSync(new URL('../skills/workflow-gate/SKILL.md', import.meta.url), 'utf8');
  const anchor = anchorText(1, '');
  const guidance = WORKFLOW_GUIDANCE;
  for (const text of [skill, anchor]) {
    for (const needle of ['本轮话题标签', '不写做法/结论', '本轮要办成什么', '不是已发生的结果']) assert.ok(text.includes(needle), 'missing opening hint: ' + needle);
  }
  assert.ok(skill.includes('开工复述见 §1'));
  assert.ok(anchor.includes('开工复述槽位：标题=本轮话题标签'));
  assert.ok(guidance.includes('开工复述槽位：标题=本轮话题标签'));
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

test('G4 delegation gate defaults to splitting with one owner and bounded retries', () => {
  const skill = readFileSync(new URL('../skills/workflow-gate/SKILL.md', import.meta.url), 'utf8');
  const anchor = anchorText(1, '');
  assert.match(skill, /默认「能拆就派」/);
  assert.match(skill, /充分信号而非门槛/);
  assert.match(skill, /≥4 次工具调用/);
  assert.match(skill, /不派：<原因\+对象>/);
  assert.match(skill, /一事一主/);
  assert.match(skill, /宿主确认失败、终止或明确不可继续/);
  assert.match(skill, /主线无其它并行工作时也可派并等待，不要求子代理独立完成整单/);
  assert.match(skill, /未命中时仍按上一句判断/);
  assert.match(skill, /不得为写任务书先检索该分片/);
  assert.match(skill, /PTC 会话里它指同一个 run_code 程序中 `await tools\.todo_write\(\.\.\.\)` 后紧接 `tools\.subagent\(\.\.\.\)`/);
  assert.match(anchor, /委派默认能拆就派/);
  assert.match(anchor, /派：<首个子任务>/);
  assert.match(anchor, /不派：<原因\+对象>/);
  assert.match(anchor, /无其它并行工作也可派并等待，不要求独立完成整单/);
  assert.match(anchor, /≥4 次且其中 ≥1 块可并行外包/);
  assert.match(anchor, /信号非门槛，未命中仍按默认能拆就派判断/);
  assert.match(WORKFLOW_GUIDANCE, /默认能拆就派/);
  assert.match(WORKFLOW_GUIDANCE, /≥4 次工具调用/);
  assert.match(WORKFLOW_GUIDANCE, /一事一主/);
  assert.match(WORKFLOW_GUIDANCE, /派：<首个子任务>/);
  assert.match(WORKFLOW_GUIDANCE, /无其它并行工作也可派并等待，不要求子代理独立完成整单/);
  assert.match(WORKFLOW_GUIDANCE, /信号非门槛，未命中仍按默认能拆就派判断/);
  const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');
  const readme = read('../README.md');
  const detail = read('../docs/DETAIL.md');
  const cordis = read('../cordis.patch.yml');
  assert.match(readme, /委派门默认「能拆就派」/);
  assert.match(detail, /默认「能拆就派」/);
  assert.match(cordis, /委派判据\/防重复分工/);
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
