// Ported and generalized from local dsh-turn-anchor 1.0.1 (2026-12-15).
// dsh-turn-anchor 1.0.1（2026-12-09：每步重投进度行锚；1.0.0 为锚点瘦身 + 轻任务豁免 + 窗口② 4 次预算）
// 2026-12-14：删 A0 只读豁免（与 A 档「0 工具调用」互斥导致 1-6 次区间无规则可用）、B2 改指执行层提醒、锚点与进度锚带真实静默计数。
// 目的：修「规则漂移」——静态指令只在内容变化时重投，之后只剩远距离历史。
// 1) 每轮第一个模型步前追加一条规则锚（轮次号自增），静态口径每轮从零生效；
// 2) 同轮 step >= 2（工具循环内）每步再补投一行进度锚。旧版只在 step === 1 投一次，
//    于是「开工复述」被锚住了、「工具后每条消息的进度行」没有任何最近位置的提示，
//    模型在复述发完即视本轮可见性义务已了，后续全部静默。
// 2026-12-15：收尾补 G5 格式门禁——turn-stopping 检查最终答复的标题/横幅/分隔线与收尾骨架，
//    不合规就 steer 回注修正并续轮（同一轮最多 2 次）；避免开工复述被锚住、最终答复却裸奔。
import { randomUUID } from 'node:crypto';
import { anchorText, progressText, delegationRecheckText, delegationRecheckDue, finalFormatIssues, finalRepairText, OPENING_TABLE_LITERAL } from './anchor-text.js';

export function createUserMessage(input) {
  return { id: randomUUID(), role: "user", ...input };
}

const SOURCE_KIND = 'plugin:workflow-gate:anchor';
const PROGRESS_KIND = 'plugin:workflow-gate:progress';
const FINAL_FORMAT_KIND = 'plugin:workflow-gate:final-format';
const OPENING_FORMAT_KIND = 'plugin:workflow-gate:opening-format';
const OPENING_REPAIR_TEMPLATE = '逐字照抄下方 7 行 Markdown 表并填值（不得压成单行、不得横排五列）：\n' + OPENING_TABLE_LITERAL;
const DELEGATION_RECHECK_KIND = 'plugin:workflow-gate:delegation-recheck';
const TURN_STOPPING_KIND = 'plugin:workflow-gate:turn-stopping';
const MAX_FINAL_REPAIRS = 2;
const MAX_OPENING_FORMAT_REPAIRS = 1;
const MAX_STATE_KEYS = 200;
const INTERNAL_NOTICE_KINDS = new Set([SOURCE_KIND, PROGRESS_KIND, FINAL_FORMAT_KIND, OPENING_FORMAT_KIND, DELEGATION_RECHECK_KIND, TURN_STOPPING_KIND]);

function isInternalNotice(message) {
  const kind = message && message.source && message.source.kind;
  return INTERNAL_NOTICE_KINDS.has(kind);
}

// Map 超过上限时只淘汰最早插入的一条，避免清表误伤其他活跃会话的去重状态。
function setBounded(map, key, value) {
  if (!map.has(key) && map.size >= MAX_STATE_KEYS) {
    const oldest = map.keys().next().value;
    map.delete(oldest);
  }
  map.set(key, value);
}

// 反向数本轮连续「有工具但没有正文」的 assistant 消息，让提示带真实计数，而不是每步复读同一句话。
function silentStreak(messages, stopAtUser) {
  let n = 0;
  let skippedUser = false;
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (!m) continue;
    if (isInternalNotice(m)) continue;
    if (m.role === 'tool' || m.role === 'toolResult') continue;
    if (m.role === 'assistant') {
      if (lastAssistantHasText([m])) break;
      n++;
      continue;
    }
    if (stopAtUser || skippedUser) break;
    skippedUser = true;
  }
  return n;
}

function openingGap(messages) {
  let start = 0;
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (!m || m.role !== 'user') continue;
    if (isInternalNotice(m)) continue;
    start = i + 1;
    break;
  }
  let tools = 0;
  let opened = false;
  for (let i = start; i < messages.length; i++) {
    const m = messages[i];
    if (!m) continue;
    if (m.role === 'tool' || m.role === 'toolResult') { tools++; continue; }
    if (m.role === 'assistant' && looksLikeOpening(textOfMessage(m))) opened = true;
  }
  return { tools, opened };
}

function prevTurnNote(messages) {
  const n = silentStreak(messages, false);
  const gap = openingGap(messages);
  const parts = [];
  if (gap.tools >= 3 && !gap.opened) parts.push('上一轮 ' + gap.tools + ' 次工具调用却没有四件套复述');
  if (n > 0) parts.push('上一轮末 ' + n + ' 步无进度行');
  return parts.length ? parts.join('；') + '，本轮别继承' : '上一轮无遗漏';
}

const CONTINUE_TEXT = '开工复述已收到（系统自动续轮）：上一条只有正文，没有可执行的工具调用；正文里的命令 JSON 不算调用，也不会执行。现在直接发起真实工具调用（先 todo_write 再执行任务）：不要把 run_code 贴成正文，不重发复述，不补过程叙述。';
const PTC_CONTINUE_TEXT = '开工复述已收到（系统自动续轮）：上一条只有正文，没有可执行的工具调用；正文里的命令 JSON 不算调用，也不会执行。现在直接发起真实工具调用 run_code：同一程序中先 await tools.todo_write(...)，再执行任务；程序放进 tool call 参数，不要把 run_code 贴成正文，不重发复述，不补过程叙述。';
const lastAssistantText = new Map();
const steeredTurns = new Map();
const finalRepairCounts = new Map();
const openingRepairCounts = new Map();
const toolTurns = new Map();
const pendingOpeningRepairs = new Map();
const openingAudits = new Map();
const delegationRechecks = new Map();
const toolsSinceAssistant = new Set();
function sessionKey(session) {
  if (!session) return undefined;
  return session.id !== undefined && session.id !== null ? session.id : session;
}

function textOfMessage(message) {
  try {
    if (message && typeof message.content === 'string') return message.content;
    const blocks = message && Array.isArray(message.content) ? message.content : [];
    return blocks.filter((b) => b && b.type === 'text' && typeof b.text === 'string').map((b) => b.text).join('\n');
  } catch { return ''; }
}

function looksLikeOpening(text) {
  if (typeof text !== 'string' || text.length === 0) return false;
  const t = text.trimStart();
  if (!t.startsWith('#')) return false;
  if (!/\n\s*>\s/.test(t.slice(0, 400))) return false;
  if (/##\s*(验证证据|改了什么|过程)/.test(t)) return false;
  if (/\|\s*(做完的标志|完成定义|任务)\s*\|/.test(t)) return true;
  // 模型偶尔把模板行换成近似表格；同时带技能/取证/委派三行也认作开工复述
  return /\|\s*技能\s*\|/.test(t) && /\|\s*取证\s*\|/.test(t) && /\|\s*委派\s*\|/.test(t);
}

const OPENING_FIELDS = ['做完的标志', '最大假设', '技能', '取证', '委派'];
// 开工复述只锁模板形状：标题/横幅/五项值不做语义裁判，但拒绝把开工表替换成自定义章节或换成「背景/方案/步骤」等自创字段。
const OPENING_HEADING = /^#[ \t]+\S/;
const OPENING_BANNER = /^>[ \t]*\S/;
const OPENING_FIELD_ALIASES = ['做完的标志', '完成定义', '任务', '最大假设', '技能', '取证', '委派'];
const OPENING_CUSTOM_LABEL = /^(背景|目标|方案|步骤|计划|范围|现状|问题|措施|风险|验收标准|实现思路|执行步骤|注意事项|说明)$/;
const DELEGATION_DEFERRAL = /(待定|未定|待观察|待评估|待判断|待确认|稍后|回头|以后再说|再考虑|再评估|再决定|再看|先看|看情况|视情况|TBD)|(先|再|多|等).{0,6}(看|观察|了解|调研|研究).{0,12}(再|之后|后).{0,6}(考虑|决定|评估|定|说)/i;

// 开工表的「委派」格只接受当场二选一：派：<首个子任务> 或 不派：<原因+对象>。
// 待定/先看主线再考虑会让「已填格」冒充「已判断」，中后段的委派复查锚不认这种结清。
export function delegationCellIssue(value) {
  const raw = String(value == null ? '' : value).trim().replace(/^`+|`+$/g, '').trim();
  if (!raw) return '';
  const match = /^(派|不派)\s*[：:]\s*(.*)$/.exec(raw);
  if (!match) return '委派格只写 派：<首个子任务> 或 不派：<原因+对象>，不能写「先看主线再考虑」这类待定值';
  const rest = match[2].trim();
  if (!rest) return '委派格的值须在 派/不派 冒号后写子任务或原因+对象，不能只写标签';
  if (DELEGATION_DEFERRAL.test(rest)) return '委派格须当场给结论：不能写待定/先看主线再考虑；派写 派：<首个子任务>，不派写 不派：<原因+对象>；中后段改由委派复查锚接住';
  return '';
}

function tableCells(line) {
  const t = line.trim();
  if (t.length < 2 || !t.startsWith('|') || !t.endsWith('|')) return null;
  const cells = [];
  let cell = '';
  const end = t.length - 1;
  for (let i = 1; i < end; i += 1) {
    const ch = t[i];
    if (ch === '\\' && i + 1 < end) {
      const next = t[i + 1];
      if (next === '|') { cell += '|'; i += 1; continue; }
      if (next === '\\') { cell += '\\\\'; i += 1; continue; }
    }
    if (ch === '|') { cells.push(cell.trim()); cell = ''; }
    else cell += ch;
  }
  cells.push(cell.trim());
  return cells;
}

function dataRowsOf(block) {
  return (block.rows || []).map(tableCells).filter((cells) => cells && cells.length === 2).slice(2);
}

// 只认模板的竖排：紧接横幅后的独立 ---（上下空行），两列（项/值）、固定表头与分隔行、五项按序各占一行、值非空。
export function openingFormatIssues(text) {
  const lines = String(text).replace(/\r\n?/g, '\n').split('\n');
  const issuesTitle = [];
  const blocks = [];
  let block = null;
  for (let i = 0; i < lines.length; i += 1) {
    if (tableCells(lines[i])) {
      if (!block) block = { start: i, rows: [] };
      block.rows.push(lines[i]);
    } else if (block) { blocks.push(block); block = null; }
  }
  if (block) blocks.push(block);
  const headerLine = lines[0] || '';
  const bannerLine = lines.findIndex((line) => OPENING_BANNER.test(line.trim()));
  if (!OPENING_HEADING.test(headerLine.trim())) issuesTitle.push('开工复述首行须是「# 本轮话题」，标题前不写状态句或开场白');
  if (bannerLine < 1) issuesTitle.push('标题后须接一行「> 一句话横幅」');
  const found = blocks.find((item) => item.rows.some((row) => /^\|\s*(做完的标志|完成定义|任务)\s*\|/.test(row)));
  if (!found) return [...issuesTitle, '找不到开工表：横幅后独立一行 --- 下直接写两列五项竖排表'];
  const issues = [...issuesTitle];
  if (/^ {0,3}#{2,6}[ \t]/.test(text.replace(/\r\n?/g, '\n').split('\n').slice(0, found.start).join('\n'))) {
    issues.push('开工复述只照抄模板：不得自创二级标题或章节（# 标题 → > 横幅 → --- → 两列五项表）');
  }
  const customLabels = found.rows.map(tableCells).filter((cells) => cells && cells.length === 2).map((cells) => cells[0]).filter((label) => OPENING_CUSTOM_LABEL.test(label));
  if (customLabels.length) issues.push('开工表不得自创字段（' + customLabels.join('、') + '）：五项固定为做完的标志/最大假设/技能/取证/委派');
  if (/^ {0,3}#{2,6}[ \t]+[^\n]*开工表[^\n]*$/m.test(text)) {
    issues.push('开工表上方不要写「开工表」标题行：--- 后直接列表格');
  }
  const at = found.start;
  const afterDivider = at >= 3 && !lines[at - 1].trim() && lines[at - 2].trim() === '---' && !lines[at - 3].trim();
  if (!afterDivider) {
    issues.push('开工表须紧接在横幅后的独立一行 --- 之下（上下各留空行），中间不能夹标题或说明文字');
  } else if (at < 4 || !/^>[ \t]+\S/.test(lines[at - 4].trim())) {
    issues.push('横幅与独立一行 --- 之间不能夹标题或说明文字');
  }
  const rows = found.rows.map(tableCells);
  if (rows.some((cells) => cells.length !== 2)) {
    issues.push('开工表必须两列竖排：每行「项｜值」两列，五项各占一行；不得横排五列');
    return issues;
  }
  const header = rows[0] || [];
  const separator = rows[1] || [];
  const hasHeader = header[0] === '项' && header[1] === '值';
  const hasSeparator = separator.length === 2 && separator.every((cell) => /^:?-{3,}:?$/.test(cell));
  if (!hasHeader || !hasSeparator) {
    issues.push('开工表须以表头 | 项 | 值 | 接 | --- | --- | 开头');
    return issues;
  }
  const data = rows.slice(2);
  const labels = data.map((cells) => cells[0]);
  const exactOrder = labels.length === OPENING_FIELDS.length && labels.every((label, i) => label === OPENING_FIELDS[i]);
  if (!exactOrder) issues.push('五项须按顺序各占一行：做完的标志 / 最大假设 / 技能 / 取证 / 委派');
  else if (data.some((cells) => !cells[1])) issues.push('开工表五项的值不能为空');
  else {
    const delegation = data.find((cells) => cells[0] === '委派');
    const issue = delegation ? delegationCellIssue(delegation[1]) : '';
    if (issue) issues.push(issue);
  }
  const lastRow = found.start + found.rows.length - 1;
  const trailing = lines.slice(lastRow + 1).map((line) => line.trim()).filter(Boolean);
  if (trailing.some((line) => !/^---$/.test(line) && !/^```/.test(line) && !/^\{"code"/.test(line))) {
    issues.push('表后零正文：开工表结束后不得写正文或说明文字');
  }
  return issues;
}

// 复述格式错了但已随工具调用发出时，不要求重发整段复述；只把唯一的模板字面量近位回注，
// 防止模型把「竖排/横排」当文字游戏继续压缩成单行。
export function openingRepairText(issues, attempt) {
  const why = Array.isArray(issues) && issues.length ? issues.join('；') : '开工表未按模板输出';
  return [
    '[workflow-gate · 开工表格式修正 · 第 ' + attempt + ' 次] 已拦下本次开工表排布：' + why + '。',
    '不要重发整段开工复述，不要重做已完成工具调用；把开工表逐字照抄成下面 7 行并填值，表后零正文：',
    OPENING_REPAIR_TEMPLATE,
  ].join('\n');
}

function openingSteerMessage(text, isPtc, turn) {
  return createUserMessage({
    content: [{ type: 'text', text: isPtc ? PTC_CONTINUE_TEXT : CONTINUE_TEXT }],
    source: { kind: TURN_STOPPING_KIND, form: 'notice', summary: '复述后自动续轮', turn },
  });
}

// 修正消息本身占掉紧邻的下一步；assistant 已回应后即失效，不能整轮静默进度锚。
function isFinalRepairPending(messages) {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (!m) continue;
    if (m.role === 'assistant') return false;
    if (m.role !== 'user') continue;
    if (m.source && (m.source.kind === SOURCE_KIND || m.source.kind === PROGRESS_KIND)) continue;
    return Boolean(m.source && (m.source.kind === FINAL_FORMAT_KIND || m.source.kind === OPENING_FORMAT_KIND));
  }
  return false;
}

function lastAssistantHasText(messages) {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const m = messages[i];
    if (!m || m.role !== 'assistant') continue;
    return textOfMessage(m).trim().length > 0;
  }
  return true; // 找不到 assistant 消息时不乱投，交给宿主自带 progress reminder
}

// 把新消息插在本步新领取的消息之后（通常即在 runtime context 之前）。
// 关键：DSH 的 agent/pre-step payload.messages 是本步 inbox.claim 到的新消息，不是整段会话历史；
// 工具续轮（step≥2）时它通常为空数组。旧实现按 `base.includes(...)` 找位置，base 为空就永远找不到、
// 直接 return decision，导致 step≥2 的进度锚、开工修正回注与委派复查锚全部静默消失。
// 现在：优先按引用/ id/内容找 base 对应项插在其后；一个都找不到（尤其 base 为空）时插到最前。
function insertAfterBase(decision, base, message) {
  const messages = decision.messages;
  let at = -1;
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (base.includes(messages[i])) { at = i; break; }
  }
  if (at < 0 && base.length) {
    const lastBase = base[base.length - 1];
    const baseJson = JSON.stringify(lastBase);
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      const m = messages[i];
      if (!m) continue;
      if (lastBase.id != null && m.id === lastBase.id) { at = i; break; }
      if (m.role === lastBase.role && JSON.stringify(m) === baseJson) { at = i; break; }
    }
    if (at < 0) at = Math.min(base.length, messages.length) - 1;
  }
  if (at + 1 > messages.length) at = messages.length - 1;
  return { ...decision, messages: messages.toSpliced(at + 1, 0, message) };
}

export function applyTurnStopGuard(ctx, options = {}) {
  const isPtc = (session) => {
    try { return Boolean(options.ptcAdaptationEnabled?.() && options.isDeepPtcSession?.(session)); }
    catch { return false; }
  };
  try {
    ctx.on('session/event', (session, event) => {
      try {
        if (!event) return;
        const key = sessionKey(session);
        if (key === undefined) return;
        if (event.type === 'tool/call') {
          lastAssistantText.delete(key);
          toolsSinceAssistant.add(key);
          const turn = event.data && event.data.turn;
          if (typeof turn === 'number') {
            let used = toolTurns.get(key);
            if (!used) { used = new Set(); toolTurns.set(key, used); }
            used.add(turn);
          }
          return;
        }
        if (event.type !== 'assistant/message') return;
        const text = textOfMessage(event.data && event.data.message);
        const afterToolCall = toolsSinceAssistant.has(key);
        toolsSinceAssistant.delete(key);
        if (afterToolCall) pendingOpeningRepairs.delete(key);
        if (text) {
          lastAssistantText.set(key, text);
          if (!afterToolCall && looksLikeOpening(text)) {
            const issues = openingFormatIssues(text);
            if (issues.length) pendingOpeningRepairs.set(key, issues);
            else pendingOpeningRepairs.delete(key);
          } else if (!afterToolCall) pendingOpeningRepairs.delete(key);
        }
      } catch {}
    });
    ctx.on('agent/turn-stopping', (payload) => {
      try {
        const agent = payload && payload.agent;
        const session = agent && agent.session;
        if (!session || typeof agent.steer !== 'function') return;
        const key = sessionKey(session);
        if (key === undefined) return;
        const text = lastAssistantText.get(key) || textOfMessage(payload && payload.message);
        if (!text) return;
        const turn = payload && payload.turn;
        const turnKey = typeof turn === 'number' ? turn : String(turns.get(key) || 'missing');
        if (looksLikeOpening(text)) {
          let done = steeredTurns.get(key);
          if (!done) { done = new Set(); steeredTurns.set(key, done); }
          if (done.has(turnKey)) return;
          done.add(turnKey);
          lastAssistantText.delete(key);
          pendingOpeningRepairs.delete(key);
          const openingIssues = openingFormatIssues(text);
          if (openingIssues.length) {
            setBounded(openingAudits, key, { turn: turnKey, issues: openingIssues });
            const repairAttempts = openingRepairCounts.get(key) || 0;
            if (repairAttempts < MAX_OPENING_FORMAT_REPAIRS) {
              openingRepairCounts.set(key, repairAttempts + 1);
              agent.steer(createUserMessage({
                content: [{ type: 'text', text: openingRepairText(openingIssues, repairAttempts + 1) }],
                source: { kind: OPENING_FORMAT_KIND, form: 'notice', summary: '开工表格式修正', turn: turnKey },
              }));
            }
          }
          agent.steer(createUserMessage({
            content: [{ type: 'text', text: isPtc(session) ? PTC_CONTINUE_TEXT : CONTINUE_TEXT }],
            source: { kind: TURN_STOPPING_KIND, form: 'notice', summary: '复述后自动续轮', turn: turnKey },
          }));
          return;
        }

        const usedTools = toolTurns.get(key);
        const requireSections = Boolean(usedTools && (usedTools.has(turn) || usedTools.has(turnKey)));
        const issues = finalFormatIssues(text, { requireSections });
        if (issues.length === 0) return;
        let counts = finalRepairCounts.get(key);
        if (!counts) { counts = new Map(); finalRepairCounts.set(key, counts); }
        const attempts = counts.get(turnKey) || 0;
        if (attempts >= MAX_FINAL_REPAIRS) return;
        counts.set(turnKey, attempts + 1);
        lastAssistantText.delete(key);
        agent.steer(createUserMessage({
          content: [{ type: 'text', text: finalRepairText(issues, attempts + 1, requireSections) }],
          source: { kind: FINAL_FORMAT_KIND, form: 'notice', summary: '最终答复格式修正', turn: turnKey },
        }));
      } catch {}
    });
    ctx.on('session/event', (session, event) => {
      try {
        if (!event || event.type !== 'turn/end') return;
        const key = sessionKey(session);
        if (key === undefined) return;
        lastAssistantText.delete(key);
        toolTurns.delete(key);
        toolsSinceAssistant.delete(key);
        steeredTurns.delete(key);
        finalRepairCounts.delete(key);
        openingRepairCounts.delete(key);
        pendingOpeningRepairs.delete(key);
        openingAudits.delete(key);
        delegationRechecks.delete(key);
        turns.delete(key);
        const reason = event.data && event.data.reason;
        const kind = reason && reason.kind;
        if (kind !== 'completed') return;
        const text = lastAssistantText.get(key) || textOfMessage(event.data && event.data.message);
        if (!looksLikeOpening(text)) return;
        const turn = event.data && event.data.turn;
        const turnKey = typeof turn === 'number' ? turn : String(turns.get(key) || 'missing');
        let done = steeredTurns.get(key);
        if (!done) { done = new Set(); steeredTurns.set(key, done); }
        if (done.has(turnKey)) return;
        done.add(turnKey);
        lastAssistantText.delete(key);
        const agents = ctx.get && ctx.get('agents');
        const agent = agents && session && typeof agents.get === 'function' ? agents.get(session.id) : undefined;
        if (!agent) return;
        const message = createUserMessage({
          content: [{ type: 'text', text: isPtc(session) ? PTC_CONTINUE_TEXT : CONTINUE_TEXT }],
          source: { kind: TURN_STOPPING_KIND, form: 'notice', summary: '复述后自动续轮', turn: turnKey },
        });
        if (typeof agent.followup === 'function') agent.followup(message);
        else if (typeof agent.steer === 'function') agent.steer(message);
      } catch {}
    });
  } catch {}
}

export function installTurnAnchor(ctx, options = {}) {
  const isPtc = (session) => {
    try { return Boolean(options.ptcAdaptationEnabled?.() && options.isDeepPtcSession?.(session)); }
    catch { return false; }
  };
  applyTurnStopGuard(ctx, options);
  const turns = new Map(); // key = session.id：宿主若每步换 session 包装对象，WeakMap 会每轮归零
  ctx.on('agent/pre-step', async (payload, next) => {
    let decision = await next();
    try {
      const agent = payload && payload.agent;
      const sess = agent && agent.session;
      const key = sessionKey(sess);
      const base = payload && Array.isArray(payload.messages) ? payload.messages : [];
      const step = payload && typeof payload.step === 'number' ? payload.step : 0;
      if (!agent || !agent.session || !step) return decision;
      if (!decision || !Array.isArray(decision.messages)) return decision;

      const pendingKey = sessionKey(sess);
      const pendingIssues = step > 1 ? pendingOpeningRepairs.get(pendingKey) : undefined;
      if (pendingIssues) {
        pendingOpeningRepairs.delete(pendingKey);
        // 后台静默记录，不向会话投可见修正回注；避免模型重发整段开工表。
        setBounded(openingAudits, pendingKey, { turn: payload && payload.turn, issues: pendingIssues });
      }

      if (step === 1) {
        // 同一轮重试/pre-step 复入：尾部已经是锚点就不再插，轮次也不涨。
        const tail = decision.messages.at(-1);
        if (tail && tail.source && tail.source.kind === SOURCE_KIND) return decision;
        const turn = (turns.get(key) || 0) + 1;
        setBounded(turns, key, turn);
        const message = createUserMessage({
          content: [{ type: 'text', text: anchorText(turn, prevTurnNote(decision.messages), { deepPtc: isPtc(sess) }) }],
          source: { kind: SOURCE_KIND, form: 'notice', summary: '每轮重锚', turn },
        });
        return insertAfterBase(decision, base, message);
      }

      // 委派复查锚（前 18 步每 3 步完整版，之后每 20 步短版）：独立于开工复述与进度锚，PTC 下也投；只问委派，不要求重发开工表。
      if (delegationRecheckDue(step) && !isFinalRepairPending(decision.messages)) {
        const stamp = key + ':' + step;
        if (delegationRechecks.get(key) !== stamp) {
          setBounded(delegationRechecks, key, stamp);
          const notice = createUserMessage({
            content: [{ type: 'text', text: delegationRecheckText(step) }],
            source: { kind: DELEGATION_RECHECK_KIND, form: 'notice', summary: '委派复查锚', step },
          });
          decision = insertAfterBase(decision, base, notice);
        }
      }

      // 0.4 宿主启用原生 progress-updates 时由它接管进度锚；未启用仍回退内置锚，避免双投或全静默。
      if (step > 1 && isPtc(sess) && options.hasNativeProgress?.()) return decision;
      if (step > 1 && isFinalRepairPending(decision.messages)) return decision;

      // step 2：复述之后的第一条工具消息，最易漏的一步，无条件补投一行进度锚（~70 字/轮）；
      // step >= 3：只在「上一条 assistant 消息确实没写正文」时补投——违规兜底，合规轮零成本。
      if (step > 2 && lastAssistantHasText(decision.messages)) return decision;
      const tail2 = decision.messages.at(-1);
      if (tail2 && tail2.source && (tail2.source.kind === PROGRESS_KIND || tail2.source.kind === SOURCE_KIND)) return decision;
      const message = createUserMessage({
        content: [{ type: 'text', text: progressText(step, silentStreak(decision.messages, true)) }],
        source: { kind: PROGRESS_KIND, form: 'notice', summary: '进度行锚点', step },
      });
      return insertAfterBase(decision, base, message);
    } catch {
      return decision;
    }
  });
}
