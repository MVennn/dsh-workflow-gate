import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { workflowGuidanceFor } from '../lib/index.js';
import { anchorText, progressText, finalRepairText, TODO_CONFIRM_RULE, PTC_ADAPTATION_RULE, delegationRecheckText, PROMPT_BUDGETS, PERSONA_PREFIX } from '../lib/anchor-text.js';
import { DEEP_PTC_PRIMARY_TEXT } from '../lib/index.js';

function yamlScalar(file, marker, stopPattern) {
  const lines = readFileSync(new URL(file, import.meta.url), 'utf8').split(/\r?\n/);
  const at = lines.findIndex((line) => marker.test(line));
  assert.ok(at >= 0 && at + 1 < lines.length, 'YAML block scalar marker must exist: ' + marker);
  const indent = (lines[at + 1].match(/^\s*/) || [''])[0].length;
  const out = [];
  for (let i = at + 1; i < lines.length; i++) {
    if (stopPattern && stopPattern.test(lines[i])) break;
    if (!lines[i].trim()) { out.push(''); continue; }
    if ((lines[i].match(/^\s*/) || [''])[0].length < indent) break;
    out.push(lines[i].slice(indent));
  }
  return out.join('\n');
}

test('injected prompt surfaces stay within the slimmed character budgets', () => {
  const skill = readFileSync(new URL('../skills/workflow-gate/SKILL.md', import.meta.url), 'utf8');
  const skillBody = skill.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '').trim();
  const prev = '上一轮 3 次工具调用却没有四件套复述；上一轮末 2 步无进度行，本轮别继承';
  const measured = {
    guidanceStd: workflowGuidanceFor({ deepPtc: false }).length,
    guidancePtc: workflowGuidanceFor({ deepPtc: true }).length,
    persona: yamlScalar('../cordis.patch.yml', /^\s+prefix: \|-/).length,
    planMode: yamlScalar('../cordis.patch.yml', /^\s+section: \|/, /^\s*- id: /).trim().length,
    authorityPtc: DEEP_PTC_PRIMARY_TEXT.length,
    anchorStd: anchorText(1, '').length,
    anchorPtc: anchorText(1, '', { deepPtc: true }).length,
    anchorPrev: anchorText(1, prev).length,
    progress: progressText(2, 0).length,
    progressSilent: progressText(4, 3).length,
    todo: TODO_CONFIRM_RULE.length,
    ptcRule: PTC_ADAPTATION_RULE.length,
    repairLight: finalRepairText(['首字符须是 "# " 一级标题'], 1, false).length,
    repairFull: finalRepairText(['横幅后须用独立 "---" 分隔'], 2, true).length,
    skillRaw: skill.length,
    skillBody: skillBody.length,
    delegationRecheck: delegationRecheckText(3).length,
    delegationRecheckBrief: delegationRecheckText(38).length,
  };
  // 2026-12-15 新增「边界/未验证」语义定义，SKILL body 4550→4800、raw 4650→4900，规则锚/guidance/完整修正随之小幅上调；
  // 2026-12-15 新增最终答复槽位轻定义（标题/横幅/结论与改动/验证证据/过程）：SKILL raw 4836→5119、body 4751→5034，
  // guidance 1295→1333 / 1466→1504，规则锚 801→880 / 973→1052、上一轮锚 840→919、完整修正 351→375，上限按实测上调（记于 CHANGELOG/DETAIL）。
  // 2026-12-15 新增开工复述槽位轻定义（标题/横幅，正本 SKILL §1）：SKILL raw 5119→5228、body 5034→5143，
  // guidance 1333→1402 / 1504→1573，规则锚 880→949 / 1052→1121、上一轮锚 919→988，上限按实测上调（记于 CHANGELOG/DETAIL）；完整修正未变。
  // 超出时先精炼文案，确属新口径再带理由上调并记入 CHANGELOG/DETAIL。
  // 2026-12-15 标题/横幅改为轻提醒（加「别写成时间·技能名·轮次这类流水」、举例）：SKILL raw 5228→5250、body 5143→5165，
  // guidance 1402→1433 / 1573→1604，规则锚 949→968 / 1121→1140、上一轮锚 988→1007；上限按实测上调（记于 CHANGELOG/DETAIL）；完整修正未变。
  // 2026-12-16 规则锚加入「判断权=USER.md + 口令即授权 + 自检≠请示」：规则锚 968→1061 / 1140→1233、上一轮锚 1007→1100，
  // 上限按实测上调为 1080/1255/1120（记于 CHANGELOG/DETAIL）；guidance 1446/1617 在原上限内，SKILL body 4956/raw 5041 未涨。
  // 2026-12-16 新增委派复查锚（第 3/6/9… 步、不重发开工复述）+ 委派格当场定论文案，SKILL §1/§3/§4 同步：
  // guidance 1546/1739、规则锚 1146/1318、上一轮锚 1185、SKILL body 5450/raw 5535，新增 delegationRecheck 178；上限按实测上调（记于 CHANGELOG/DETAIL）。
  // 2026-12-16 Deep PTC 预设主从（workflow-gate 为主、Deep PTC persona 为辅）：PTC 规则补 1 句后 guidancePtc 1739→1821、anchorPtc 1318→1400、ptcRule 171→253，
  // 上限按实测上调为 1830/1410/260（记于 CHANGELOG/DETAIL）；标准 guidance/锚、SKILL 与其他预算未变。
  // 2026-12-17 委派复查锚衰减（前 30 步每 3 步完整版，之后每 15 步短版）：guidance 1563/1838、规则锚 1163/1417、上一轮锚 1202、
  // SKILL raw 5586/body 5501，新增 delegationRecheckBrief 136（第 45 步短版）；上限按实测上调（记于 CHANGELOG/DETAIL）；delegationRecheck 178 未变。
  // 2026-12-18 新增「交付前对账（完成语义闭环）+ 压缩后记忆指针复核」于 SKILL §5 / GUIDANCE / 规则锚：SKILL raw 5593/body 5508（各 +7），guidance 1537/1812、锚 1148/1402/1187 均在上限内；上限按实测上调（记于 CHANGELOG/DETAIL）。
  // 2026-12-18 新增「不可逆判据」于 SKILL §4 自决条 + DEEP_PTC_PRIMARY_TEXT：SKILL raw 5653/body 5568（各 +60），guidance/锚四副本不动；上限按实测上调（记于 CHANGELOG/DETAIL）。
  // 2026-12-18 三项优化（复查锚瘦身+最大假设复核+可判定证据门禁）：复查锚净瘦身 178→166 / 短版 136→130，GUIDANCE 补最大假设复核句，SKILL raw 5627/body 5542（净减）；实测 guidanceStd 1549 / guidancePtc 1824 / anchorStd 1148 / anchorPtc 1402 / anchorPrev 1187，均在上限内、上限不动。
  // 2026-12-25 开工复述锁模板 + 委派拆分加速 + 复查锚衰减至前 18 步/每 20 步：
  // guidanceStd 1600 / guidancePtc 1867 / anchorStd 1284+ / anchorPtc 1552+ / anchorPrev 1323，
  // SKILL raw 5836 / body 5752，delegationRecheck 162 / brief 129（第 38 步）；上限按实测上调（记于 CHANGELOG/DETAIL）。
  // 2026-12-25 四项提示面注入五项字面模板（| 项 | 值 | / 做完的标志 / 最大假设 / 技能 / 取证 / 委派），persona 携带字面模板：
  // guidanceStd 1659 / guidancePtc 1926 / anchorStd 1314 / anchorPtc 1582 / anchorPrev 1353 / persona 348，上限按实测上调至 1660/1930/1320/1590/1360/350（记于 CHANGELOG/DETAIL）。
  // 2026-12-25 模板统一补分隔行 | --- | --- | 并显式禁止压成单行：guidanceStd 1689 / guidancePtc 1956 / anchorStd 1326 / anchorPtc 1594 / anchorPrev 1365 / persona 359，
  // 上限按实测上调至 1690/1960/1330/1600/1370/360（记于 CHANGELOG/DETAIL）。
  // 2026-12-26 注入文案精简（SKILL / planMode / GUIDANCE / 规则锚，规则语义不变）：实测 guidanceStd 1561 / guidancePtc 1828 / anchorStd 1295 / anchorPtc 1563 / anchorPrev 1334 / planMode 1444 / skillRaw 5580 / skillBody 5495；
  // 上述 8 个面上限按实测下调为 1561/1828/1295/1563/1334/1444/5580/5495（记于 CHANGELOG/DETAIL），其余预算未动。
  // 2026-12-17 注入面恢复 G1-G5 编号：GUIDANCE 条目1补 G2、规则锚五段加 [G1]..[G5]。
  // 实剥离 AUTHORITY_TEXT 后实测 guidanceStd 1494 / guidancePtc 1769、anchorStd 1105 / anchorPtc 1359 / anchorPrev 1144，均在上限内，上限不动（字符预算冻结）。
  assert.ok(Object.keys(measured).length === Object.keys(PROMPT_BUDGETS).length,
    'PROMPT_BUDGETS keys must cover every measured prompt surface');
  for (const [key, max] of Object.entries(PROMPT_BUDGETS)) {
    assert.ok(measured[key] > 0 && measured[key] <= max, key + ' prompt grew past budget: ' + measured[key] + ' > ' + max);
  }
  assert.ok(measured.skillBody < measured.skillRaw, 'runtime skill body should omit frontmatter');
  assert.equal(yamlScalar('../cordis.patch.yml', /^\s+prefix: \|-/), PERSONA_PREFIX,
    'cordis.patch.yml persona prefix must equal PERSONA_PREFIX');
});