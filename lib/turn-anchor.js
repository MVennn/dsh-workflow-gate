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
import { anchorText, progressText, finalFormatIssues, finalRepairText } from './anchor-text.js';

export function createUserMessage(input) {
  return { id: randomUUID(), role: "user", ...input };
}

const SOURCE_KIND = 'plugin:workflow-gate:anchor';
const PROGRESS_KIND = 'plugin:workflow-gate:progress';
const FINAL_FORMAT_KIND = 'plugin:workflow-gate:final-format';
const MAX_FINAL_REPAIRS = 2;

function isInternalNotice(message) {
  const kind = message && message.source && message.source.kind;
  return kind === SOURCE_KIND || kind === PROGRESS_KIND || kind === FINAL_FORMAT_KIND;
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

const CONTINUE_TEXT = '开工复述已收到（系统自动续轮）。上一条只有正文，没有可执行的工具调用；正文里的命令 JSON 不算调用，也不会被执行。现在直接发起真实工具调用：先 todo_write，再执行任务；不要重发复述，不要把 run_code 贴成正文，也不要在进度句之外补过程叙述。';
const PTC_CONTINUE_TEXT = '开工复述已收到（系统自动续轮）。上一条只有正文，没有可执行的工具调用；正文里的命令 JSON 不算调用，也不会被执行。现在直接发起真实工具调用 run_code：在同一个程序中先 await tools.todo_write(...)，再执行任务。把程序放在 tool call 参数里，不要贴正文，不要重发复述，也不要在进度句之外补过程叙述。';
const lastAssistantText = new WeakMap();
const steeredTurns = new WeakMap();
const finalRepairCounts = new WeakMap();
const toolTurns = new WeakMap();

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

// 修正消息发出后，下一步不要再投进度锚，免得模型把进度句顶到最终答复标题前。
function isFinalRepairPending(messages) {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (!m || m.role !== 'user') continue;
    if (m.source && (m.source.kind === SOURCE_KIND || m.source.kind === PROGRESS_KIND)) continue;
    return Boolean(m.source && m.source.kind === FINAL_FORMAT_KIND);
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

// 把新消息插在本轮已有消息之后：找 decision.messages 里最后一条属于 base 的项，插在其后。
function insertAfterBase(decision, base, message) {
  let at = -1;
  for (let i = decision.messages.length - 1; i >= 0; i -= 1) {
    if (base.includes(decision.messages[i])) { at = i; break; }
  }
  if (at < 0) return decision;
  return { ...decision, messages: decision.messages.toSpliced(at + 1, 0, message) };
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
        if (event.type === 'tool/call') {
          lastAssistantText.delete(session);
          const turn = event.data && event.data.turn;
          if (typeof turn === 'number') {
            let used = toolTurns.get(session);
            if (!used) { used = new Set(); toolTurns.set(session, used); }
            used.add(turn);
          }
          return;
        }
        if (event.type !== 'assistant/message') return;
        const text = textOfMessage(event.data && event.data.message);
        if (text) lastAssistantText.set(session, text);
      } catch {}
    });
    ctx.on('agent/turn-stopping', (payload) => {
      try {
        const agent = payload && payload.agent;
        const session = agent && agent.session;
        if (!session || typeof agent.steer !== 'function') return;
        const text = lastAssistantText.get(session) || '';
        if (!text) return;
        const turn = payload && payload.turn;
        if (looksLikeOpening(text)) {
          let done = steeredTurns.get(session);
          if (!done) { done = new Set(); steeredTurns.set(session, done); }
          if (done.has(turn)) return;
          done.add(turn);
          lastAssistantText.delete(session);
          agent.steer(createUserMessage({
            content: [{ type: 'text', text: isPtc(session) ? PTC_CONTINUE_TEXT : CONTINUE_TEXT }],
            source: { kind: 'plugin:workflow-gate:turn-stopping', form: 'notice', summary: '复述后自动续轮', turn },
          }));
          return;
        }

        const usedTools = toolTurns.get(session);
        const requireSections = Boolean(usedTools && usedTools.has(turn));
        const issues = finalFormatIssues(text, { requireSections });
        if (issues.length === 0) return;
        let counts = finalRepairCounts.get(session);
        if (!counts) { counts = new Map(); finalRepairCounts.set(session, counts); }
        const attempts = counts.get(turn) || 0;
        if (attempts >= MAX_FINAL_REPAIRS) return;
        counts.set(turn, attempts + 1);
        lastAssistantText.delete(session);
        agent.steer(createUserMessage({
          content: [{ type: 'text', text: finalRepairText(issues, attempts + 1, requireSections) }],
          source: { kind: FINAL_FORMAT_KIND, form: 'notice', summary: '最终答复格式修正', turn },
        }));
      } catch {}
    });
    ctx.on('session/event', (session, event) => {
      try {
        if (!event || event.type !== 'turn/end') return;
        toolTurns.delete(session);
        finalRepairCounts.delete(session);
        const reason = event.data && event.data.reason;
        const kind = reason && reason.kind;
        if (kind !== 'completed') return;
        const text = lastAssistantText.get(session) || '';
        if (!looksLikeOpening(text)) return;
        const turn = event.data && event.data.turn;
        let done = steeredTurns.get(session);
        if (!done) { done = new Set(); steeredTurns.set(session, done); }
        if (done.has(turn)) return;
        done.add(turn);
        lastAssistantText.delete(session);
        const agents = ctx.get && ctx.get('agents');
        const agent = agents && session && typeof agents.get === 'function' ? agents.get(session.id) : undefined;
        if (!agent) return;
        const message = createUserMessage({
          content: [{ type: 'text', text: isPtc(session) ? PTC_CONTINUE_TEXT : CONTINUE_TEXT }],
          source: { kind: 'plugin:workflow-gate:turn-stopping', form: 'notice', summary: '复述后自动续轮', turn },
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
    const decision = await next();
    try {
      const agent = payload && payload.agent;
      const sess = agent && agent.session;
      const key = sess ? (sess.id || String(sess)) : undefined;
      const base = payload && Array.isArray(payload.messages) ? payload.messages : [];
      const step = payload && typeof payload.step === 'number' ? payload.step : 0;
      if (!agent || !agent.session || !step) return decision;
      if (!decision || !Array.isArray(decision.messages)) return decision;

      if (step === 1) {
        // 同一轮重试/pre-step 复入：尾部已经是锚点就不再插，轮次也不涨。
        const tail = decision.messages.at(-1);
        if (tail && tail.source && tail.source.kind === SOURCE_KIND) return decision;
        const turn = (turns.get(key) || 0) + 1;
        if (turns.size > 200) turns.clear();
        turns.set(key, turn);
        const message = createUserMessage({
          content: [{ type: 'text', text: anchorText(turn, prevTurnNote(decision.messages), { deepPtc: isPtc(sess) }) }],
          source: { kind: SOURCE_KIND, form: 'notice', summary: '每轮重锚', turn },
        });
        return insertAfterBase(decision, base, message);
      }

      // Deep PTC owns the progress reminder when the adaptation is on. Do not add a second anchor stream.
      if (step > 1 && isPtc(sess)) return decision;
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
