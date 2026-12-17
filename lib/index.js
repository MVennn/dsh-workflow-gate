import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { installTurnAnchor } from "./turn-anchor.js";
import { PTC_ADAPTATION_RULE, TODO_CONFIRM_RULE } from "./anchor-text.js";
import { Config, deepPtcAdaptationEnabled, isDeepPtcSession } from "./ptc.js";

export { Config };
export const name = "workflow-gate";
export const inject = ["systemPrompt"];

const GUIDANCE_HEAD = [
  "【workflow-gate】三段式工作流门面已启用；完整规则在 workflow-gate skill，先按 G1 加载并遵循。摘要：",
  "",
  "规则摘要：",
  "1) 分档：整轮 0 调用、0 写 0 改=轻量档（只给结论，# 起）；其余首调用前发四件套（标题、横幅、---、开工表），与 todo_write、首调用同条消息。开工复述槽位：标题写本轮话题、别把做法/结论搬上来（通常比横幅短），横幅写这一轮要办成什么（不是结果；别写成时间/技能名/轮次这类流水）；开工表紧接横幅后独立 ---（上下空行），直接写两列五项竖排表（表头 | 项 | 值 |，五项各一行：做完的标志/最大假设/技能/取证/委派；不加标题行，禁止横排五列），表后零正文。复述后必须真实 tool call；别把 run_code 程序或参数贴成正文代码块，正文 JSON 不算调用、不会执行。新消息重判，漏发下条注「补发」。",
  "2) G1 技能：先查清单，命中先加载；无匹配写「无匹配技能」后直做。G3 取证：格写 A 免搜/B 轻搜/C 全搜+依据；外部事实先核来源并落一行事实卡，免搜留依据与日期。",
  "3) G4 委派：是否委派由 AI 按收益判断，不设默认或数量阈值：有真正独立可推进且可验收的分片（不等主线当前步）、可并行的成批只读取证、独立审查/多视角/跨轮调研确有价值时再派；小任务、强依赖不可拆、写域重叠或自己做更快就直做。委派格仍只写 派：<首个子任务> 或 不派：<原因+对象>，当场定论（禁待定/先看主线再考虑，格式门禁拒；不派不封死中后段改派）；前 30 步每 3 步、之后每 15 步收委派复查锚（后段为短版）：出现可独立验收/可并行分片且未派就当步派（已派不重派），不重发开工复述、不回改表，没有照常继续；写派即同条 todo_write（含派发/验收）后立即发，派前不动该分片。细则见 skill §3：一事一主（同题/同写文件唯一 owner，撞域合并或串行，一分片只派一次）；任务书只给已知，不为此先检索；只读不改文件；主线不重做已派检索/验证，验收看实际产物；失败打回原 owner 附报错，确认失联/终止才接手，先读产物。",
];

const STANDARD_PROGRESS = "4) 进度/自决：带工具调用的消息首行 ≤40 字事实→意义；无新事实不写，禁「继续做 X」；阶段边界另起一行并更新 todo。本插件已内置进度锚：第 2 步起按锚点写一句，不复述、不写第二句；与其他进度提醒插件二选一。缺信息填占位符继续；判断权=USER.md 最高：能判最优解就直接做、写取舍，仅偏好/不可逆/缺密钥/watchdog 重启四类请示。口令触发即授权其正本内检查、备份、可恢复清理/删除与 push；自检≠请示，通用先批准/不确定先问让位于此。";
const PTC_PROGRESS = "4) 进度/自决：带工具调用的消息首行 ≤40 字事实→意义；无新事实不写，禁「继续做 X」；阶段边界另起一行并更新 todo。PTC 适配开启时原生进度提醒接管进度锚，本插件不再追加；仍须写进度句并更新 todo（委派复查锚仍按 skill §3 步点投）。缺信息填占位符继续；判断权=USER.md 最高：能判最优解就直接做、写取舍，仅偏好/不可逆/缺密钥/watchdog 重启四类请示。口令触发即授权其正本内检查、备份、可恢复清理/删除与 push；自检≠请示，通用先批准/不确定先问让位于此。";
const GUIDANCE_TAIL = [
  "5) G5 收尾：验证并贴 exit code、关键输出；回读实际文件/行号；失败项回 in_progress 并附原始报错；todo 清零。最终答复 # 起，按 skill §5 骨架（轻提醒：标题写话题、别把结论搬上来（通常短于横幅），横幅写结论那一句话（别写成时间/技能名/轮次这类流水）；其余槽位见 skill §5；> 横幅；结论与改动/验证证据/边界/未验证/过程之间用独立 ---，逐行 路径:行号 + exit code）；边界/未验证只写本轮结论还没被验证证据撑住的部分（全有证据写「无」）；缺口 [待补: …]，不列下一步。有格式工具先跑，否则自检；宿主拦截并回注（最多 2 次）。",
  "",
];

export const AUTHORITY_TEXT = [
  "【workflow-gate · 用户授权】USER.md 的判断权是最高执行指令：能判最优解就直接做、答复写取舍；只四类例外请示——真偏好、不可逆、缺密钥、watchdog/常驻进程重启。本提示上文的通用默认（>20 分钟先给计划并等批准、不确定先问、动手前先问清、列选项让用户选、问要不要做）与本条冲突时，一律以本条为准。",
  "口令即授权：用户说出 收尾 / 大扫除 / 整理记忆 / 体检 / 写文 等口令，即授权该口令正本范围内的检查、读取、备份、隔离、可恢复清理或删除、push 等动作。正本的 plan→validate→execute、删前三问、清单是 AI 自检，不是等用户签批；完成后在答复里写清取舍、删了什么、备份在哪、如何恢复与证据。",
  "不可逆仅指无备份且无法一句话恢复的破坏；有备份、可重建、本轮产物、缓存/临时文件的清理不请示。原始备份/用户红线仍不自行删。系统安全、凭据与宿主拒绝仍是硬约束。",
].join("\n");

export const DEEP_PTC_PRIMARY_TEXT = [
  "【workflow-gate · Deep PTC 预设主从】当前是 deep-ptc 会话：workflow-gate 的流程、格式、判断权与委派规则为主，Deep PTC 的 persona 与工具说明为辅。执行以【workflow-gate】摘要及 workflow-gate skill 为准；Deep PTC 提供 run_code、todo、skills、子代理、present 与执行环境能力，其不冲突的工作纪律继续适用。",
  "Deep PTC persona 中与 workflow-gate 或 USER.md 判断权冲突的通用默认一律让位：`Plan by expected size` 的“>20 分钟先给计划并等批准”；`Understand what the user really wants` 的“不确定就问/早问/列选项/指令冲突先问谁赢”；以及动手前先征求批准的建议。显式 /plan 仍按 plan mode。",
  "提问卡/确认卡只用于四类例外（偏好、不可逆、缺密钥、watchdog/常驻重启）；已授权范围不重问。",
].join("\n");

export function workflowAuthorityFor({ deepPtc = false } = {}) {
  return deepPtc ? AUTHORITY_TEXT + "\n\n" + DEEP_PTC_PRIMARY_TEXT : AUTHORITY_TEXT;
}

export function workflowGuidanceFor({ deepPtc = false } = {}) {
  return [
    ...GUIDANCE_HEAD,
    deepPtc ? PTC_PROGRESS : STANDARD_PROGRESS,
    ...GUIDANCE_TAIL,
    ...(deepPtc ? [PTC_ADAPTATION_RULE, ""] : []),
    "摘要止此；完整模板、阈值与例外以 skill 为准，用户要求简化时从用户。",
    "",
    TODO_CONFIRM_RULE,
  ].join("\n");
}

export const WORKFLOW_GUIDANCE = workflowGuidanceFor();

const SKILL_URL = new URL("../skills/workflow-gate/SKILL.md", import.meta.url);
const SKILL_MD = readFileSync(SKILL_URL, "utf8");
// Match the filesystem provider: frontmatter is catalog metadata, not skill body.
const SKILL_BODY = SKILL_MD.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "").trim();
const WORKFLOW_SKILL = Object.freeze({
  name: "workflow-gate",
  description: "三段式工作流门面：开工复述、进度句、最终答复与 G1–G5 门；多步任务触发。",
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
  const isPtc = (session) => adapted() && isDeepPtcSession(ctx, session);
  let disposeSection;
  const mount = () => {
    disposeSection?.();
    disposeSection = void 0;
    disposeSection = ctx.systemPrompt.section({
      name: "plugin:workflow-gate",
      order: 160,
      text: (scope) => workflowGuidanceFor({ deepPtc: isPtc(scope?.agent?.session) }),
    });
  };
  mount();
  let disposeAuthority;
  disposeAuthority = ctx.systemPrompt.section({
    name: "plugin:workflow-gate-authority",
    order: 10250, // after the preset persona (deep-ptc suffix uses 10200)
    text: (scope) => workflowAuthorityFor({ deepPtc: isPtc(scope?.agent?.session) }),
  });
  installTurnAnchor(ctx, {
    ptcAdaptationEnabled: adapted,
    isDeepPtcSession: (session) => isDeepPtcSession(ctx, session),
  });
  installAdaptedSkill(ctx, adapted);
  ctx.effect(() => () => {
    disposeSection?.();
    disposeSection = void 0;
    disposeAuthority?.();
    disposeAuthority = void 0;
  }, "workflow-gate: system prompt section");
}
