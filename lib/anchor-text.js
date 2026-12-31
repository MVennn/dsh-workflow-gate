import { GATES, tagged } from './rules-manifest.js';

export const TODO_CONFIRM_RULE = '完成即确认：每完成一个 todo 小任务立刻 todo_write 把它标 completed、下一项置 in_progress；禁止攒到最后一次性确认。';
export const MEMORY_EVIDENCE_RULE = '记忆快照≠证据';
export const OPENING_TABLE_LITERAL = ['| 项 | 值 |', '| --- | --- |', '| 做完的标志 | … |', '| 最大假设 | … |', '| 技能 | … |', '| 取证 | … |', '| 委派 | … |'].join('\n');

export const PERSONA_PREFIX_HEAD = '按 workflow-gate 技能：开工复述锁模板 # 话题→> 横幅→独立 ---→两列五项竖排开工表，表后零正文；不自创字段、不写开场白，调工具。';

// 注入面字符预算上限的唯一来源，tests/prompt-budget.test.mjs 直接消费，避免上限手抄漂移。
// 2026-12-26：SKILL G4 增「净收益委派门槛」一句（预估并行省时 > 写任务书＋验收成本），skillRaw 5580→5614、skillBody 5495→5529（+34）。
// 2026-12-31：SKILL 增 PTC 会话口径（deep-ptc 或 0.4.1 默认 Agent Mode 的 ptc 预设 + deep-ptc 授权块说明 + 进度接管），skillRaw 5614→5711、skillBody 5529→5626（+97）。
// guidancePtcFallback / guidancePtcNative 是 PTC systemPrompt 实际注入长度：guidancePtc + hostProgressNotice（native=false / true）。
export const PROMPT_BUDGETS = {
  guidanceStd: 1593, guidancePtc: 1860, persona: 395, planMode: 1444,
  guidancePtcFallback: 1901, guidancePtcNative: 1915,
  anchorStd: 1327, anchorPtc: 1595, anchorPrev: 1366, progress: 65, progressSilent: 81,
  todo: 77, ptcRule: 260, repairLight: 170, repairFull: 385, skillRaw: 5711, skillBody: 5626,
  delegationRecheck: 170, delegationRecheckBrief: 135, authorityPtc: 560,
};

// 最终答复骨架的唯一顺序来源：format-guards 门禁、COMPACT_RULES 摘要与 anchorText 收尾规则共用。
export const FINAL_SECTION_TITLES = ['结论与改动', '验证证据', '边界/未验证', '过程'];
export const FINAL_SKELETON_LITERAL = FINAL_SECTION_TITLES.join(' → ');
export const FULL_FINAL_SKELETON_HEAD = '骨架 # 标题 → > 横幅 → --- → ## ' + FINAL_SECTION_TITLES.join(' → 独立 --- → ## ');

// preset 与注入摘要共享同一份 compact 规则，避免三处各持一份措辞。
export const COMPACT_RULES = [
  OPENING_TABLE_LITERAL,
  '- 带工具调用的消息首行 ≤40 字事实→意义；无新事实不写。',
  '- ' + TODO_CONFIRM_RULE.replace(/^完成即确认：/, ''),
  '- 最终答复以 # 起，含 > 横幅及 --- 分隔的' + FINAL_SKELETON_LITERAL + '；不列「下一步」。',
  '- 委派先估净收益：并行省时 > 写任务书＋验收成本才派。',
  '- 取证档与委派判据/防重复分工见 workflow-gate 技能。',
].join('\n');

export const PERSONA_PREFIX = PERSONA_PREFIX_HEAD + '\n' + COMPACT_RULES;

export const PTC_ADAPTATION_RULE = 'PTC 适配（已启用；workflow-gate 规则为主、宿主 PTC persona 为辅，冲突以 workflow-gate 与 USER.md 为准，显式 /plan 除外）：唯一直接工具 run_code（四件套后的首个真实 tool call 即它）；程序内先 await tools.todo_write(...)，再 tools.skill(...) / tools.*；别把 run_code 程序或参数贴成正文。0.4 按宿主 progress-updates 探测：有则不追加进度锚，无则回退。';

function buildAnchorBody(deepPtc) {
  return [
    tagged(GATES.OPENING) + ' 分档：整轮 0 调用、0 写 0 改=轻量档（只给结论，# 起）；其余首调用同条消息带四件套（标题/横幅/---/开工表）与 todo_write；复述后必须发出真实 tool call，别把 run_code 贴成正文代码块，正文 JSON 不算调用、不会执行。开工复述槽位：标题写本轮话题（≤20 字，别把做法/结论搬上来，通常比横幅短），横幅写这一轮要办成什么（不是结果，禁时间/技能名/轮次流水）；两列五项竖排表、表含做完的标志行；复述锁模板，不自创字段/章节、不写开场白，照抄填值；',
    '开工表：横幅后独立 --- 后照抄下方模板并填值，不得压成单行、不得横排五列、表后零正文：\n' + OPENING_TABLE_LITERAL + '\n' + tagged(GATES.SKILL) + ' 技能命中先加载，无匹配写「无匹配技能」；' + tagged(GATES.EVIDENCE) + ' 取证 A 免搜/B 轻搜/C 全搜+依据。' + tagged(GATES.DELEGATE) + ' 委派由 AI 按收益判断：有真正独立可验收的分片、可并行成批只读取证，或独立审查/多视角/跨轮调研确有价值时再派；小任务、强依赖、写域重叠或自己做更快就直做；先估净收益：预估并行省下的时间 > 写任务书＋主线验收成本才派；不设默认或数量阈值。委派格只写 派：<首个子任务> 或 不派：<原因+对象>，一事一主防重复；委派格当场给结论，禁「先看主线再考虑」等待定（格式门禁拒）。委派复查：前 18 步每 6 步、之后每 30 步收委派复查锚（后段为短版）；有独立可验收/可并行/值得审查且未派的分片就当步派（同条 todo_write 补派发/验收、立即发，把可拆的只读取证/独立审查分出去加速），不重发开工复述、不回改表，无则忽略。',
    '进度：带调用消息的首行 ≤40 字事实→意义；无新事实不写，禁「继续做 X」；阶段边界另起行更新 todo。',
    tagged(GATES.FINALIZE) + ' 收尾：最终答复 # 起；' + FULL_FINAL_SKELETON_HEAD + '（首段逐行 路径:行号 + exit code）；相邻二级区块之间都用独立 --- 行分隔；槽位：标题写话题、别把结论搬上来（通常短于横幅），横幅写结论那一句话（别写成时间/技能名/轮次这类流水）；验证证据=真跑过的命令/输出，过程=主线怎么走到的（从简）；边界/未验证只写本轮结论还没被验证证据撑住的部分（全有证据写「无」）；缺口 [待补: …]，不列下一步。交付前对账：做完的标志逐条比对原请求与验证证据，缺口标 [待补]，压缩后复核记忆指针。',
    '新用户消息=新一轮，按需复述；漏发下条注「补发」；用户当轮指令优先。判断权与口令遵循 USER.md 与用户技能正本，本插件不重复声明。' + (deepPtc ? MEMORY_EVIDENCE_RULE : ''),
    TODO_CONFIRM_RULE,
    deepPtc ? PTC_ADAPTATION_RULE : '',
  ].filter(Boolean).join('\n');
}

// 两步式正文中除轮次头与 prevNote 外均为静态文本；按模式预构建一次，
// 运行时只拼动态头尾，输出字节与原逐行 filter/join 完全一致。
const ANCHOR_BODY_STD = buildAnchorBody(false);
const ANCHOR_BODY_PTC = buildAnchorBody(true);

export function anchorText(turn, prevNote, { deepPtc = false } = {}) {
  const head = '[workflow-gate · 第 ' + turn + ' 轮规则锚] 每轮归零重投；非用户发言。';
  const body = deepPtc ? ANCHOR_BODY_PTC : ANCHOR_BODY_STD;
  return prevNote ? head + '\n' + body + '\n' + prevNote : head + '\n' + body;
}

export function progressText(step, silent) {
  const tail = silent > 0 ? ' 已连续 ' + silent + ' 步无正文，别再省。' : '';
  return '[workflow-gate · 进度锚 · 第 ' + step + ' 步] 首行一句 ≤40 字事实→意义；无新事实不写。不复述锚点，不写第二句。' + tail;
}

export const DELEGATION_RECHECK_FIRST = 3;
export const DELEGATION_RECHECK_EVERY = 6;
// 前 18 步每 6 步（第 3、9、15 步）发完整版，之后每 30 步（第 48、78、108… 步）只发短版：前期密集助拆任务，中后段低频兜底。
export const DELEGATION_RECHECK_DENSE_UNTIL = 18;
export const DELEGATION_RECHECK_SPARSE_EVERY = 30;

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
