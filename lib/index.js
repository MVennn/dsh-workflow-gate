import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { installTurnAnchor } from "./turn-anchor.js";
import { OPENING_TABLE_LITERAL, PTC_ADAPTATION_RULE, TODO_CONFIRM_RULE } from "./anchor-text.js";
import { GATES, GATE_IDS, plain } from "./rules-manifest.js";
import { Config, deepPtcAdaptationEnabled, isDeepPtcSession, isPtcSession } from "./ptc.js";

export { Config };
export { workflowGateStats } from "./turn-anchor.js";
export const name = "workflow-gate";
export const inject = ["systemPrompt"];

const GUIDANCE_DETAIL = [
  "规则摘要：",
  "1) " + plain(GATES.OPENING) + " 开工复述/分档：整轮 0 调用、0 写 0 改=轻量档（只给结论，# 起）；其余首调用前发四件套（标题、横幅、---、开工表），与 todo_write、首调用同条消息。开工复述槽位：标题写本轮话题（≤20 字，别把做法/结论搬上来），横幅写要办成什么（不是结果，禁时间/技能名/轮次流水）；复述锁模板：# 话题→> 横幅→空行→独立 ---→空行→两列五项竖排表（禁止横排五列、压成单行、表后零正文），不自创字段/章节、不写开场白，逐字照抄填值：\n" + OPENING_TABLE_LITERAL + "\n复述后必须真实 tool call；别把 run_code 程序或参数贴成正文代码块，正文 JSON 不算调用、不会执行。新消息重判，漏发下条注「补发」。",
  "2) " + plain(GATES.SKILL) + " 技能：先查清单，命中先加载；无匹配写「无匹配技能」后直做。" + plain(GATES.EVIDENCE) + " 取证：格写 A 免搜/B 轻搜/C 全搜+依据；外部事实先核来源并落一行事实卡，免搜留依据与日期。",
  "3) " + plain(GATES.DELEGATE) + " 委派：是否委派由 AI 按收益判断，不设默认或数量阈值：有真正独立可推进且可验收的分片（不等主线当前步）、可并行的成批只读取证、独立审查/多视角/跨轮调研确有价值时再派；小任务、强依赖不可拆、写域重叠或自己做更快就直做；先估净收益：预估并行省下的时间 > 写任务书＋主线验收成本才派。委派格仍只写 派：<首个子任务> 或 不派：<原因+对象>，当场定论（禁待定/先看主线再考虑，格式门禁拒；不派不封死中后段改派）；前 18 步每 6 步、之后每 30 步收委派复查锚（后段为短版）：出现可独立验收/可并行/值得审查且未派的分片就当步派（同条 todo_write 补派发/验收、立即发，把可拆的只读取证/独立审查分出去加速；一事一主、已派不重派），顺带复核开工表最大假设，不重发开工复述、不回改表，无则忽略；派前不动分片。细则见 skill §3：一事一主（同题/同写文件唯一 owner，撞域合并或串行，一分片只派一次）；任务书只给已知，不为此先检索；只读不改文件；主线不重做已派检索/验证，验收看实际产物；失败打回原 owner 附报错，确认失联/终止才接手，先读产物。",
];

const STANDARD_PROGRESS = "4) 进度/自决：带工具调用的消息首行 ≤40 字事实→意义；无新事实不写，禁「继续做 X」；阶段边界另起一行并更新 todo。本插件已内置进度锚：第 2 步起按锚点写一句，不复述、不写第二句；与其他进度提醒插件二选一。缺信息填占位符继续；判断权与口令遵循 USER.md 与用户技能正本，本插件不重复声明。";
const PTC_PROGRESS = "4) 进度/自决：带工具调用的消息首行 ≤40 字事实→意义；无新事实不写，禁「继续做 X」；阶段边界另起一行并更新 todo。原生进度提醒按宿主 progress-updates 探测：有则接管，否则回退内置锚；委派复查锚不受影响。缺信息填占位符继续；判断权与口令遵循 USER.md 与技能正本，本插件不重复声明。";
const GUIDANCE_TAIL = [
  "5) " + plain(GATES.FINALIZE) + " 收尾：验证并贴 exit code、关键输出；回读实际文件/行号；失败项回 in_progress 并附原始报错；todo 清零。最终答复 # 起，按 skill §5 骨架（轻提醒：标题写话题、别把结论搬上来（通常短于横幅），横幅写结论那一句话（别写成时间/技能名/轮次这类流水）；槽位见 skill §5；> 横幅；结论与改动/验证证据/边界/未验证/过程间用独立 ---，逐行 路径:行号 + exit code）；边界/未验证只写本轮结论还没被验证证据撑住的部分（全有证据写「无」）；缺口 [待补: …]，不列下一步。有格式工具先跑，否则自检；宿主拦截回注（最多 2 次）。交付前对账：做完的标志逐条比对原请求与验证证据，缺口标 [待补]，压缩后复核记忆指针。",
  "",
];

// 用户判断权与口令授权由宿主 USER.md 与用户技能正本承载；插件不再注入个人授权声明（2026-12-17 剥离）。

export const DEEP_PTC_PRIMARY_TEXT = [
  "【workflow-gate · Deep PTC 预设主从】当前是 deep-ptc 会话：workflow-gate 的流程、格式、判断权与委派规则为主，Deep PTC 的 persona 与工具说明为辅。执行以【workflow-gate】摘要及 workflow-gate skill 为准；Deep PTC 提供 run_code、todo、skills、子代理、present 与执行环境能力，其不冲突的工作纪律继续适用。",
  "Deep PTC persona 中与 workflow-gate 或 USER.md 判断权冲突的通用默认一律让位：`Plan by expected size` 的“>20 分钟先给计划并等批准”；`Understand what the user really wants` 的“不确定就问/早问/列选项/指令冲突先问谁赢”；以及动手前先征求批准的建议。显式 /plan 仍按 plan mode。",
  "提问卡/确认卡只用于四类例外（偏好、不可逆、缺密钥、watchdog/常驻重启）；已授权范围不重问。",
  "不可逆仅指无备份且无法一句话恢复的破坏；有备份、可重建、本轮产物、缓存临时清理/删除不请示。原始备份与用户红线不自行删；系统安全、凭据与宿主拒绝是硬约束。",
].join("\n");

export function workflowAuthorityFor({ deepPtc = false } = {}) {
  return deepPtc ? DEEP_PTC_PRIMARY_TEXT : '';
}

function buildWorkflowGuidance({ deepPtc = false } = {}) {
  return [
    ...GUIDANCE_DETAIL,
    (deepPtc ? PTC_PROGRESS : STANDARD_PROGRESS) + "\n" + TODO_CONFIRM_RULE,
    ...GUIDANCE_TAIL,
    ...(deepPtc ? [PTC_ADAPTATION_RULE, ""] : []),
    "摘要止此；完整模板、阈值与例外以 skill 为准，用户要求简化时从用户。",
  ].join("\n");
}

// The guidance only has two fixed variants; build them once instead of joining the same
// prompt lines on every systemPrompt section read. Host-progress text is still appended
// only for Deep PTC sessions, from constants built below (same bytes as before).
const GUIDANCE_STANDARD = buildWorkflowGuidance();
const GUIDANCE_PTC = buildWorkflowGuidance({ deepPtc: true });

export function workflowGuidanceFor({ deepPtc = false } = {}) {
  return deepPtc ? GUIDANCE_PTC : GUIDANCE_STANDARD;
}

export const WORKFLOW_GUIDANCE = GUIDANCE_STANDARD;

// DSH 0.4.0-rc.1 的 systemPrompt.section 按 ctx 的 scope 归属（global 或 preset/agent 链），
// admission.stateOf(session) 只看已提交投影、需要 session，且 assembly 前还不存在；
// 因此直接读 layers 中当前 agent 可见的活跃注册，text 回调内同步可调用且不会递归 assemble。
// 传 agent 本体（不是 agent.scope 包装；后者不是 scope key，会漏掉 preset 层）。
const NATIVE_PROGRESS_SECTION = 'behavior:progress-updates';

function layerHasLiveProgressSection(layer) {
  const registrations = layer?.sections?.get?.(NATIVE_PROGRESS_SECTION);
  return Array.isArray(registrations)
    && registrations.some(registration => registration && typeof registration === 'object' && registration.disposedAt === undefined);
}

export function hasNativeProgressReminder(ctx, agent) {
  try {
    const systemPrompt = typeof ctx?.get === 'function' ? ctx.get('systemPrompt') : undefined;
    const layers = systemPrompt?.layers;
    if (!layers || typeof layers.chainLayers !== 'function') return false;
    const visible = [layers.global, ...layers.chainLayers(agent)];
    return visible.some(layerHasLiveProgressSection);
  } catch { return false; }
}

const HOST_PROGRESS_NOTICE_NATIVE = '宿主进度提醒：已探测到原生 behavior:progress-updates，接管进度锚；本插件不重复追加。';
const HOST_PROGRESS_NOTICE_FALLBACK = '宿主进度提醒：未启用原生 progress-updates，回退本插件内置进度锚。';
const GUIDANCE_PTC_NATIVE = GUIDANCE_PTC + HOST_PROGRESS_NOTICE_NATIVE;
const GUIDANCE_PTC_FALLBACK = GUIDANCE_PTC + HOST_PROGRESS_NOTICE_FALLBACK;

export function hostProgressNotice(ctx, native = false) {
  return native ? HOST_PROGRESS_NOTICE_NATIVE : HOST_PROGRESS_NOTICE_FALLBACK;
}

const SKILL_URL = new URL("../skills/workflow-gate/SKILL.md", import.meta.url);
const SKILL_MD = readFileSync(SKILL_URL, "utf8");
// Match the filesystem provider: frontmatter is catalog metadata, not skill body.
const SKILL_BODY = SKILL_MD.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "").trim();
const WORKFLOW_SKILL = Object.freeze({
  name: "workflow-gate",
  description: "三段式工作流门面：开工复述、进度句、最终答复与 " + GATE_IDS[0] + "–" + GATE_IDS[GATE_IDS.length - 1] + " 门；多步任务触发。",
  content: SKILL_BODY,
  source: "runtime",
  path: fileURLToPath(SKILL_URL),
  resourceBase: { kind: "directory", path: fileURLToPath(new URL("../skills/workflow-gate/", import.meta.url)) },
});

// The host skill registry is global: gate the runtime registration on the PTC switch so
// sessions outside Deep PTC do not inherit an extra catalog entry. The workflow-gate
// preset keeps its own scoped filesystem provider, which shadows this copy by layer.
export function installAdaptedSkill(ctx, enabled) {
  if (typeof ctx.inject !== "function") return;
  ctx.inject(["skills"], (child) => {
    let dispose;
    const sync = () => {
      let on = false;
      try { on = enabled() === true; } catch {}
      try {
        if (on && !dispose) dispose = child.skills.register(WORKFLOW_SKILL) ?? (() => {});
        else if (!on && dispose) { const stop = dispose; dispose = undefined; stop(); }
      } catch {}
    };
    sync();
    const off = typeof ctx.on === "function" ? ctx.on("loader/volatile-update", sync) : undefined;
    child.effect(() => () => {
      if (typeof off === "function") off();
      const stop = dispose;
      dispose = undefined;
      if (typeof stop === "function") stop();
    }, "workflow-gate: runtime skill");
  });
}

export function apply(ctx, config) {
  const adapted = () => deepPtcAdaptationEnabled(config);
  const isPtc = (session) => adapted() && isPtcSession(ctx, session);
  const isDeepPtc = (session) => adapted() && isDeepPtcSession(ctx, session);
  const nativeProgress = (agent) => hasNativeProgressReminder(ctx, agent);
  const guidanceFor = (deepPtc, agent) => !deepPtc
    ? GUIDANCE_STANDARD
    : (nativeProgress(agent) ? GUIDANCE_PTC_NATIVE : GUIDANCE_PTC_FALLBACK);
  let disposeSection;
  const mount = () => {
    disposeSection?.();
    disposeSection = void 0;
    disposeSection = ctx.systemPrompt.section({
      name: "plugin:workflow-gate",
      order: 160,
      text: (context) => {
        const agent = context?.agent ?? (context?.scope?.session ? context.scope : undefined);
        return guidanceFor(isPtc(agent?.session), agent);
      },
    });
  };
  mount();
  let disposeAuthority;
  disposeAuthority = ctx.systemPrompt.section({
    name: "plugin:workflow-gate-authority",
    order: 10250, // after the preset persona (deep-ptc suffix uses 10200)
    text: (scope) => workflowAuthorityFor({ deepPtc: isDeepPtc(scope?.agent?.session) }),
  });
  installTurnAnchor(ctx, {
    ptcAdaptationEnabled: adapted,
    isDeepPtcSession: (session) => isPtcSession(ctx, session),
    hasNativeProgress: nativeProgress,
  });
  installAdaptedSkill(ctx, adapted);
  ctx.effect(() => () => {
    disposeSection?.();
    disposeSection = void 0;
    disposeAuthority?.();
    disposeAuthority = void 0;
  }, "workflow-gate: system prompt section");
}
