import { GATES, tagged, plain } from './rules-manifest.js';

export const TODO_CONFIRM_RULE = '完成即确认：每完成一个 todo 小任务立刻 todo_write 把它标 completed、下一项置 in_progress；禁止攒到最后一次性确认。';
export const MEMORY_EVIDENCE_RULE = '记忆快照≠证据';
export const OPENING_TABLE_LITERAL = ['| 项 | 值 |', '| --- | --- |', '| 做完的标志 | … |', '| 最大假设 | … |', '| 技能 | … |', '| 取证 | … |', '| 委派 | … |'].join('\n');

export const PERSONA_PREFIX_HEAD = '按 workflow-gate 技能：开工复述锁模板 # 话题→> 横幅→独立 ---→两列五项竖排开工表，表后零正文；不自创字段、不写开场白，调工具。';

// 注入面字符预算上限的唯一来源，tests/prompt-budget.test.mjs 直接消费，避免上限手抄漂移。
export const PROMPT_BUDGETS = {
  guidanceStd: 1690, guidancePtc: 1960, persona: 365, planMode: 1750,
  anchorStd: 1330, anchorPtc: 1600, anchorPrev: 1370, progress: 150, progressSilent: 165,
  todo: 77, ptcRule: 260, repairLight: 170, repairFull: 385, skillRaw: 5900, skillBody: 5820,
  delegationRecheck: 170, delegationRecheckBrief: 135, authorityPtc: 560,
};

// 最终答复骨架的唯一顺序来源：紧凑摘要、finalFormatIssues 门禁与 SKILL 正本契约共用。
export const FINAL_SECTION_TITLES = ['结论与改动', '验证证据', '边界/未验证', '过程'];
export const FINAL_SKELETON_LITERAL = FINAL_SECTION_TITLES.join(' → ');
export const FULL_FINAL_SKELETON_HEAD = '骨架 # 标题 → > 横幅 → --- → ## ' + FINAL_SECTION_TITLES.join(' → 独立 --- → ## ');

// preset 与注入摘要共享同一份 compact 规则，避免三处各持一份措辞。
export const COMPACT_RULES = [
  OPENING_TABLE_LITERAL,
  '- 带工具调用的消息首行 ≤40 字事实→意义；无新事实不写。',
  '- ' + TODO_CONFIRM_RULE.replace(/^完成即确认：/, ''),
  '- 最终答复以 # 起，含 > 横幅及 --- 分隔的' + FINAL_SKELETON_LITERAL + '；不列「下一步」。',
  '- 取证档与委派判据/防重复分工见 workflow-gate 技能。',
].join('\n');

export const PERSONA_PREFIX = PERSONA_PREFIX_HEAD + '\n' + COMPACT_RULES;

export const PTC_ADAPTATION_RULE = 'PTC 适配（已启用；workflow-gate 规则为主、Deep PTC persona 为辅，冲突以 workflow-gate 与 USER.md 为准，显式 /plan 除外）：唯一直接工具 run_code（四件套后的首个真实 tool call 即它）；程序内先 await tools.todo_write(...)，再 tools.skill(...) / tools.*；别把 run_code 程序或参数贴成正文。0.4 按宿主 progress-updates 探测：有则不追加进度锚，无则回退。';

export function anchorText(turn, prevNote, { deepPtc = false } = {}) {
  return [
    '[workflow-gate · 第 ' + turn + ' 轮规则锚] 每轮归零重投；非用户发言。',
    tagged(GATES.OPENING) + ' 分档：整轮 0 调用、0 写 0 改=轻量档（只给结论，# 起）；其余首调用同条消息带四件套（标题/横幅/---/开工表）与 todo_write；复述后必须发出真实 tool call，别把 run_code 贴成正文代码块，正文 JSON 不算调用、不会执行。开工复述槽位：标题写本轮话题（≤20 字，别把做法/结论搬上来，通常比横幅短），横幅写这一轮要办成什么（不是结果，禁时间/技能名/轮次流水）、空行、独立 ---、空行、两列五项竖排表、表含做完的标志行、表后零正文；复述锁模板，不自创字段/章节、不写开场白，照抄填值；',
    '开工表：横幅后独立 --- 后照抄下方模板并填值，不得压成单行、不得横排五列、表后零正文：\n' + OPENING_TABLE_LITERAL + '\n' + tagged(GATES.SKILL) + ' 技能命中先加载，无匹配写「无匹配技能」；' + tagged(GATES.EVIDENCE) + ' 取证 A 免搜/B 轻搜/C 全搜+依据。' + tagged(GATES.DELEGATE) + ' 委派由 AI 按收益判断：有真正独立可验收的分片、可并行成批只读取证，或独立审查/多视角/跨轮调研确有价值时再派；小任务、强依赖、写域重叠或自己做更快就直做，不设默认或数量阈值。委派格只写 派：<首个子任务> 或 不派：<原因+对象>，一事一主防重复；委派格当场给结论，禁「先看主线再考虑」等待定（格式门禁拒）。委派复查：前 18 步每 3 步、之后每 20 步收委派复查锚（后段为短版）；有独立可验收/可并行/值得审查且未派的分片就当步派（同条 todo_write 补派发/验收、立即发，把可拆的只读取证/独立审查分出去加速），不重发开工复述、不回改表，无则忽略。',
    '进度：带调用消息的首行 ≤40 字事实→意义；无新事实不写，禁「继续做 X」；阶段边界另起行更新 todo。',
    tagged(GATES.FINALIZE) + ' 收尾：最终答复 # 起；' + FULL_FINAL_SKELETON_HEAD + '（首段逐行 路径:行号 + exit code）；相邻二级区块之间都用独立 --- 行分隔；槽位：标题写话题、别把结论搬上来（通常短于横幅），横幅写结论那一句话（别写成时间/技能名/轮次这类流水）；结论与改动=交付物本身，验证证据=真跑过的命令/回读与输出，过程=主线怎么走到的（从简）；边界/未验证只写本轮结论还没被验证证据撑住的部分（全有证据写「无」）；缺口 [待补: …]，不列下一步。交付前对账：做完的标志逐条比对原请求与验证证据，缺口标 [待补]，压缩后复核记忆指针。',
    '新用户消息=新一轮，按需复述；漏发下条注「补发」；用户当轮指令优先。判断权与口令遵循 USER.md 与用户技能正本，本插件不重复声明。' + (deepPtc ? MEMORY_EVIDENCE_RULE : ''),
    TODO_CONFIRM_RULE,
    deepPtc ? PTC_ADAPTATION_RULE : '',
    prevNote,
  ].filter(Boolean).join('\n');
}

export function progressText(step, silent) {
  const tail = silent > 0 ? ' 已连续 ' + silent + ' 步无正文，别再省。' : '';
  return '[workflow-gate · 进度锚 · 第 ' + step + ' 步] 首行一句 ≤40 字事实→意义；无新事实不写。不复述锚点，不写第二句。' + tail + ' ' + TODO_CONFIRM_RULE;
}

export const DELEGATION_RECHECK_FIRST = 3;
export const DELEGATION_RECHECK_EVERY = 3;
// 前 18 步每 3 步发完整版，之后每 20 步（第 38、58、78… 步）只发短版：前期密集助拆任务，中后段低频兜底。
export const DELEGATION_RECHECK_DENSE_UNTIL = 18;
export const DELEGATION_RECHECK_SPARSE_EVERY = 20;

export function delegationRecheckDue(step) {
  if (!Number.isInteger(step) || step < DELEGATION_RECHECK_FIRST) return false;
  if (step <= DELEGATION_RECHECK_DENSE_UNTIL) return (step - DELEGATION_RECHECK_FIRST) % DELEGATION_RECHECK_EVERY === 0;
  return (step - DELEGATION_RECHECK_DENSE_UNTIL) % DELEGATION_RECHECK_SPARSE_EVERY === 0;
}

export function delegationRecheckText(step) {
  if (step > DELEGATION_RECHECK_DENSE_UNTIL) {
    return '[workflow-gate · 委派复查锚 · 第 ' + step + ' 步] 有独立可验收/可并行/值得审查且未派的分片？有→当步派（同条 todo_write 补派发/验收，已派不重派），顺带复核最大假设；无→忽略本锚照常继续，不硬凑。开工复述与开工表不重发、不回改。';
  }
  return '[workflow-gate · 委派复查锚 · 第 ' + step + ' 步] 按现已拿到的事实回看委派：有真正独立可验收、可并行或值得独立审查且未派的分片吗？有→当步就派（同条 todo_write 补派发/验收项、列分工；一事一主，已派不重派），顺带复核开工表最大假设；无→照常继续，不硬凑、不用回本锚。开工复述与开工表不重发、不回改。';
}

const FULL_FINAL_SKELETON = [
  '# 标题',
  '',
  '> 一句话横幅',
  '',
  '---',
  '',
  '## ' + FINAL_SECTION_TITLES[0],
  '...（逐行 路径:行号 + exit code；无改动写「无」）',
  '',
  '---',
  '',
  '## ' + FINAL_SECTION_TITLES[1],
  '...（命令、exit code、关键输出、测试通过/失败数）',
  '',
  '---',
  '',
  '## ' + FINAL_SECTION_TITLES[2],
  '...（只写本轮结论还没被验证证据撑住的部分：没验证的点 + 原因 + 会影响什么；全有证据写「无」）',
  '',
  '---',
  '',
  '## ' + FINAL_SECTION_TITLES[3],
  '...（怎么走到的：关键步骤与决定，从简，不复述结论）',
  '缺口标 [待补: …]，结尾不列下一步。',
].join('\n');

const LIGHT_FINAL_SKELETON = [
  '# 标题',
  '',
  '> 一句话横幅',
  '',
  '---',
  '',
  '## 结论',
  '...',
].join('\n');

// 只校验可见模板：标题、横幅、分隔线、结论正文；工具任务再校验 G5 收尾骨架的标题、顺序、区块间独立分隔线，
// 以及「验证证据」是否含可机读标记（命令 / exit code / 测试数 / 路径:行号）。只判证据形状，不判真伪。
export function finalFormatIssues(text, { requireSections = false } = {}) {
  if (typeof text !== 'string' || text.length === 0) return ['缺少最终答复正文'];
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  if (!/^#[ \t]+\S/.test(lines[0] || '')) return ['首字符须是 "# " 一级标题'];
  let i = 1;
  while (i < lines.length && !lines[i].trim()) i++;
  if (!/^>[ \t]*\S/.test(lines[i] || '')) return ['一级标题后须接 "> " 横幅'];
  i++;
  while (i < lines.length && /^>/.test(lines[i])) i++;
  while (i < lines.length && !lines[i].trim()) i++;
  if ((lines[i] || '').trim() !== '---') return ['横幅后须用独立 "---" 分隔'];
  i++;
  while (i < lines.length && !lines[i].trim()) i++;
  const body = lines.slice(i).join('\n').trim();
  if (!body) return ['"---" 后缺少结论正文'];
  if (!requireSections) return [];

  const sectionPatterns = [/结论与改动|结论\b/, /(?<!未)验证/, /边界|未验证|局限|限制/, /过程/];
  const sections = FINAL_SECTION_TITLES.map((title, idx) => [title, sectionPatterns[idx]]);
  const bodyLines = body.split('\n');
  const headings = [];
  let fence = null;
  for (let idx = 0; idx < bodyLines.length; idx += 1) {
    const line = bodyLines[idx];
    const fenceMatch = /^ {0,3}(\x60{3,}|~{3,})(.*)$/.exec(line);
    if (fence) {
      if (fenceMatch && fenceMatch[1][0] === fence[0] && fenceMatch[1].length >= fence.length && !fenceMatch[2].trim()) fence = null;
      continue;
    }
    if (fenceMatch && !(fenceMatch[1][0] === '\x60' && fenceMatch[2].includes('\x60'))) {
      fence = fenceMatch[1];
      continue;
    }
    const match = /^ {0,3}##[ \t]+(.+?)\s*$/.exec(line);
    if (match) headings.push({ idx, text: match[1] });
  }
  let cursor = 0;
  const matched = [];
  for (const [label, pattern] of sections) {
    let found = -1;
    for (let h = cursor; h < headings.length; h++) {
      if (pattern.test(headings[h].text)) {
        found = h;
        break;
      }
    }
    if (found < 0) {
      return ['收尾骨架缺少或错序：' + label + '（顺序：' + FINAL_SKELETON_LITERAL + '）'];
    }
    matched.push({ label, heading: headings[found] });
    cursor = found + 1;
  }
  let prevHeading = null;
  for (const { label, heading } of matched) {
    if (heading === prevHeading) continue;
    if (prevHeading !== null) {
      let k = heading.idx - 1;
      while (k >= 0 && !bodyLines[k].trim()) k--;
      const separated = k >= 1 && bodyLines[k].trim() === '---' && heading.idx - k >= 2 && !bodyLines[k - 1].trim();
      if (!separated) {
        return ['区块「' + label + '」前须用独立 "---" 分隔'];
      }
    }
    prevHeading = heading;
  }
  const evidenceIdx = matched.findIndex((m) => m.label === '验证证据');
  if (evidenceIdx >= 0) {
    const start = matched[evidenceIdx].heading.idx + 1;
    const end = evidenceIdx + 1 < matched.length ? matched[evidenceIdx + 1].heading.idx : bodyLines.length;
    const evidence = bodyLines.slice(start, end).join('\n');
    // 只认带数字 / 命令结构 / 路径行号的硬标记；裸「通过/失败/全绿」与「node 这个词」不算可判定证据。
    const decidable = [
      /exit\s*(?:code)?\s*[:：=]?\s*-?\d+/i,
      /(?:node|npm|pnpm|npx|pwsh|git|python|pytest|dotnet|cargo|make)\s+(?:[\w.\/\\-]+[\/\\][\w.\/\\-]+|-[a-zA-Z]|\b(?:status|diff|log|commit|push|add|checkout|show|branch|install|run|test|build|ci|check|start|stop|clean)\b)/i,
      /\b\d+\s*(?:tests?|cases?|pass(?:ed)?|fail(?:ed)?|通过|失败)/i,
      /\b\d+\s*\/\s*\d+\b/,
      /(?<![\w:])(?:[a-zA-Z]:[\/\\]|[a-zA-Z0-9_.\/\\-]+\/)[\w.\/\\-]+:\d+(?![\d:])/,
    ].some((re) => re.test(evidence));
    if (!decidable) return ['验证证据缺少可判定标记（命令 / exit code / 测试数 或 路径:行号）'];
  }
  return [];
}

export function finalRepairText(issues, attempt, requireSections = false) {
  const why = Array.isArray(issues) && issues.length ? issues.join('；') : '未按 ' + plain(GATES.FINALIZE) + ' 模板输出';
  return [
    '[workflow-gate · 收尾格式门禁 · 第 ' + attempt + ' 次修正] 最终答复未按 ' + plain(GATES.FINALIZE) + ' 模板输出：' + why + '。',
    '已拦下本次收尾；不要重做已完成工作，不改动已验证的事实与 exit code。基于已有结果直接重发完整最终答复，只输出正文、不解释本提示：',
    requireSections ? FULL_FINAL_SKELETON : LIGHT_FINAL_SKELETON,
  ].join('\n');
}
