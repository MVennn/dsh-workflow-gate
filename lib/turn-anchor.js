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
import { anchorText, progressText, delegationRecheckText, delegationRecheckDue } from './anchor-text.js';
import { delegationCellIssue, openingFormatIssues, openingRepairText, finalFormatIssues, finalRepairText } from './format-guards.js';
// 格式守卫的纯逻辑与一次性模板回注已抽到 ./format-guards.js；本模块只保留宿主事件与会话状态机。

export function createUserMessage(input) {
  return { id: randomUUID(), role: "user", ...input };
}

const SOURCE_KIND = 'plugin:workflow-gate:anchor';
const PROGRESS_KIND = 'plugin:workflow-gate:progress';
const FINAL_FORMAT_KIND = 'plugin:workflow-gate:final-format';
const OPENING_FORMAT_KIND = 'plugin:workflow-gate:opening-format';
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
const turns = new Map(); // key = session.id：宿主若每步换 session 包装对象，WeakMap 会每轮归零
const openingAudits = new Map(); // key = session.id → 当轮 {turn, issues, text, silent}，供审计去重读取
const delegationRechecks = new Map();
const delegationSeen = new Set(); // 见到委派工具调用（tool/call.data.name 或 PTC 子调用 name）
const delegationSkipUntil = new Map(); // key → 步数：委派后在静默窗内跳过复查锚（事件式降噪）
function isDelegationToolName(name) { return typeof name === 'string' && (name === 'task' || /(^|[._:-])subagent(_fork)?$/i.test(name)); }

// 中间态豁免：还有子代理/后台任务在跑时，turn-stopping 不能拿 G5 骨架逼模型把临时话写成最终答复。
// 信号来自 ctx.agents.list() 的 status==='running' 子代理（header.origin==='subagent'、parentSession 为本会话）与 ctx.jobs.list(session.id)；服务不可用就当没有信号。
function hasRunningWork(ctx, agent, session) {
  try {
    const jobs = ctx && ctx.jobs;
    if (jobs && typeof jobs.list === 'function') {
      const listed = jobs.list(session && session.id);
      const list = Array.isArray(listed) ? listed : ((listed && (listed.items || listed.jobs)) || []);
      if (list.some((job) => job && (job.status === 'running' || job.status === 'stopping'))) return true;
    }
    // ctx.subagents.capacityOf().running 把 idle resident 也计入，会长期误开豁免；只用真正 status==='running' 的子代理。
    const registry = ctx && ctx.agents;
    if (registry && typeof registry.list === 'function') {
      for (const other of registry.list() || []) {
        if (!other || other === agent || other.status !== 'running') continue;
        const header = other.session && other.session.header;
        if (header && header.origin === 'subagent' && header.parentSession === (session && session.id)) return true;
      }
    }
  } catch {}
  return false;
}
const toolsSinceAssistant = new Set();
const sessionStats = new Map();

// 会话累计只增不减；普通 Map 不参与 MAX_STATE_KEYS 淘汰，turn/end 只清本轮去重与修正预算，不清这里。
// turnCount：已分配的新轮锚数量；openingAuditCount / openingIssueCount：按 session/turn/文本去重后写入 openingAudits 的问题开工复述审计次数与 issues 条数合计；
// openingRepairCount / finalRepairCount：实际计入各轮预算并发出格式修正回注的次数。
function statsFor(key) {
  let stats = sessionStats.get(key);
  if (!stats) {
    stats = { turnCount: 0, openingAuditCount: 0, openingIssueCount: 0, openingRepairCount: 0, finalRepairCount: 0, delegationRecheckCount: 0, progressAnchorCount: 0 };
    sessionStats.set(key, stats);
  }
  return stats;
}

// 无参返回全部会话的拷贝；按会话查询只返回该会话的拷贝。每层冻结，内部累计对象永远不暴露。
export function workflowGateStats(sessionId) {
  if (arguments.length === 0) {
    return Object.freeze(Object.fromEntries(Array.from(sessionStats, ([key, stats]) => [String(key), Object.freeze({ ...stats })])));
  }
  const stats = sessionStats.get(sessionId);
  return stats ? Object.freeze({ ...stats }) : undefined;
}

function recordOpeningAudit(key, turn, issues, text, silent = false) {
  const stats = statsFor(key);
  stats.openingAuditCount += 1;
  stats.openingIssueCount += issues.length;
  setBounded(openingAudits, key, { turn, issues, text, silent });
}

function logSessionStats(ctx, key) {
  try {
    let logger = ctx.logger;
    if (typeof logger?.info !== 'function' && typeof ctx.get === 'function') logger = ctx.get('logger');
    const snapshot = workflowGateStats(key);
    if (snapshot) logger?.info?.('[workflow-gate] stats', JSON.stringify(snapshot));
  } catch {}
}
function sessionKey(session) {
  if (!session) return undefined;
  return session.id !== undefined && session.id !== null ? session.id : session;
}

function hasSteeredTurn(done, turnKey) {
  return Boolean(done && (done.has(turnKey) || done.has(String(turnKey))));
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

// 模板字段、顺序与一次回注字面量统一由 ./format-guards.js 从 anchor-text 单一来源派生；
// 保持既有导出签名与行为逐字不变。
export { delegationCellIssue, openingFormatIssues, openingRepairText, finalFormatIssues, finalRepairText } from './format-guards.js';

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
        if (event.type === 'tool/ptc-dispatch-start') {
          const subName = event.data && event.data.name;
          if (isDelegationToolName(subName)) delegationSeen.add(key);
          return;
        }
        if (event.type === 'tool/call') {
          lastAssistantText.delete(key);
          toolsSinceAssistant.add(key);
          const callName = event.data && event.data.name;
          if (isDelegationToolName(callName)) delegationSeen.add(key);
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
            if (issues.length) pendingOpeningRepairs.set(key, { issues, text });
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
        if (hasRunningWork(ctx, agent, session)) return;
        const turn = payload && payload.turn;
        const turnKey = typeof turn === 'number' ? turn : String(turns.get(key) || 'missing');
        if (looksLikeOpening(text)) {
          let done = steeredTurns.get(key);
          if (!done) { done = new Set(); steeredTurns.set(key, done); }
          if (hasSteeredTurn(done, turnKey)) return;
          const openingIssues = openingFormatIssues(text);
          const priorAudit = openingAudits.get(key);
          const sameAudit = Boolean(priorAudit && priorAudit.text === text && String(priorAudit.turn) === String(turnKey));
          const silentlyAudited = Boolean(sameAudit && priorAudit.silent);
          if (openingIssues.length && !sameAudit) {
            recordOpeningAudit(key, turnKey, openingIssues, text, false);
          }
          if (openingIssues.length && !silentlyAudited) {
            const repairAttempts = openingRepairCounts.get(key) || 0;
            if (repairAttempts < MAX_OPENING_FORMAT_REPAIRS) {
              agent.steer(createUserMessage({
                content: [{ type: 'text', text: openingRepairText(openingIssues, repairAttempts + 1) }],
                source: { kind: OPENING_FORMAT_KIND, form: 'notice', summary: '开工表格式修正', turn: turnKey },
              }));
              openingRepairCounts.set(key, repairAttempts + 1);
              statsFor(key).openingRepairCount += 1;
            }
          }
          agent.steer(createUserMessage({
            content: [{ type: 'text', text: isPtc(session) ? PTC_CONTINUE_TEXT : CONTINUE_TEXT }],
            source: { kind: TURN_STOPPING_KIND, form: 'notice', summary: '复述后自动续轮', turn: turnKey },
          }));
          lastAssistantText.delete(key);
          pendingOpeningRepairs.delete(key);
          done.add(turnKey);
          return;
        }

        const usedTools = toolTurns.get(key);
        const requireSections = Boolean(usedTools && (usedTools.has(turn) || usedTools.has(turnKey)));
        const issues = finalFormatIssues(text, { requireSections });
        if (issues.length === 0) return;
        let counts = finalRepairCounts.get(key);
        const attempts = counts ? (counts.get(turnKey) || 0) : 0;
        if (attempts >= MAX_FINAL_REPAIRS) return;
        agent.steer(createUserMessage({
          content: [{ type: 'text', text: finalRepairText(issues, attempts + 1, requireSections) }],
          source: { kind: FINAL_FORMAT_KIND, form: 'notice', summary: '最终答复格式修正', turn: turnKey },
        }));
        if (!counts) { counts = new Map(); finalRepairCounts.set(key, counts); }
        counts.set(turnKey, attempts + 1);
        statsFor(key).finalRepairCount += 1;
        lastAssistantText.delete(key);
      } catch {}
    });
    ctx.on('session/event', (session, event) => {
      try {
        if (!event || event.type !== 'turn/end') return;
        const key = sessionKey(session);
        if (key === undefined) return;
        const data = event.data || {};
        const reason = data.reason;
        const kind = reason && reason.kind;
        const turn = data.turn;
        const turnKey = typeof turn === 'number' ? turn : String(turns.get(key) || 'missing');
        const priorSteered = steeredTurns.get(key);
        const wasSteered = hasSteeredTurn(priorSteered, turnKey);
        lastAssistantText.delete(key);
        toolTurns.delete(key);
        toolsSinceAssistant.delete(key);
        steeredTurns.delete(key);
        finalRepairCounts.delete(key);
        openingRepairCounts.delete(key);
        pendingOpeningRepairs.delete(key);
        openingAudits.delete(key);
        delegationRechecks.delete(key);
        delegationSeen.delete(key);
        delegationSkipUntil.delete(key);
        turns.delete(key);
        if (sessionStats.has(key)) logSessionStats(ctx, key);
        if (kind !== 'completed') return;
        const text = textOfMessage(data.message);
        if (!looksLikeOpening(text)) return;
        if (wasSteered) return;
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
      const pending = step > 1 ? pendingOpeningRepairs.get(pendingKey) : undefined;
      if (pending) {
        pendingOpeningRepairs.delete(pendingKey);
        const pendingTurn = payload && payload.turn;
        const pendingTurnKey = typeof pendingTurn === 'number' ? pendingTurn : String(turns.get(pendingKey) || 'missing');
        const priorAudit = openingAudits.get(pendingKey);
        const sameAudit = Boolean(priorAudit && priorAudit.text === pending.text && String(priorAudit.turn) === String(pendingTurnKey));
        if (!sameAudit) {
          // 后台静默记录（与 turn-stopping 按 session/turn/文本去重），不投可见修正回注；避免模型重发整段开工表。
          recordOpeningAudit(pendingKey, pendingTurnKey, pending.issues, pending.text, true);
        }
      }

      if (step === 1) {
        // 同一轮重试/pre-step 复入：尾部已经是锚点就不再插，轮次也不涨。
        const tail = decision.messages.at(-1);
        if (tail && tail.source && tail.source.kind === SOURCE_KIND) return decision;
        const turn = (turns.get(key) || 0) + 1;
        setBounded(turns, key, turn);
        statsFor(key).turnCount += 1;
        const message = createUserMessage({
          content: [{ type: 'text', text: anchorText(turn, prevTurnNote(decision.messages), { deepPtc: isPtc(sess) }) }],
          source: { kind: SOURCE_KIND, form: 'notice', summary: '每轮重锚', turn },
        });
        return insertAfterBase(decision, base, message);
      }

      // 同一份消息数组只扫描一次待修正状态；插入委派锚会换新数组，下一次调用自然重算。
      let repairPendingCache = null;
      const hasFinalRepairPending = () => {
        if (!repairPendingCache || repairPendingCache.messages !== decision.messages) {
          repairPendingCache = { messages: decision.messages, value: isFinalRepairPending(decision.messages) };
        }
        return repairPendingCache.value;
      };

      // 委派复查锚（前 18 步每 6 步完整版，之后每 30 步短版）：独立于开工复述与进度锚，PTC 下也投；只问委派，不要求重发开工表。
      if (delegationRecheckDue(step) && !hasFinalRepairPending()) {
        let skip = false;
        if (delegationSeen.has(key)) { delegationSeen.delete(key); delegationSkipUntil.set(key, step + 15); skip = true; }
        if (!skip && step < (delegationSkipUntil.get(key) || 0)) skip = true;
        const stamp = key + ':' + step;
        if (!skip && delegationRechecks.get(key) !== stamp) {
          setBounded(delegationRechecks, key, stamp);
          statsFor(key).delegationRecheckCount += 1;
          const notice = createUserMessage({
            content: [{ type: 'text', text: delegationRecheckText(step) }],
            source: { kind: DELEGATION_RECHECK_KIND, form: 'notice', summary: '委派复查锚', step },
          });
          decision = insertAfterBase(decision, base, notice);
        }
      }

      // 0.4.0-rc.1 原生 progress-updates 挂在 preset/agent scope：按当前 agent 的可见层探测；未启用仍回退内置锚，避免双投或全静默。
      if (step > 1 && isPtc(sess) && options.hasNativeProgress?.(agent)) return decision;
      if (step > 1 && hasFinalRepairPending()) return decision;

      // step 2：复述之后的第一条工具消息，最易漏的一步，无条件补投一行进度锚（实测 65 字/轮；带连续静默提示时 81 字）；
      // step >= 3：只在「上一条 assistant 消息确实没写正文」时补投——违规兜底，合规轮零成本。
      if (step > 2 && lastAssistantHasText(decision.messages)) return decision;
      const tail2 = decision.messages.at(-1);
      if (tail2 && tail2.source && (tail2.source.kind === PROGRESS_KIND || tail2.source.kind === SOURCE_KIND)) return decision;
      statsFor(key).progressAnchorCount += 1;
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
