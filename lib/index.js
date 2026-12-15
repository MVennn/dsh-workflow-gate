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
  "3) G4 委派：有子代理默认能拆就派（信号非门槛，未命中仍按默认能拆就派判断）：能独立推进、单独验收且不等主线当前步的块（无其它并行工作也可派并等待，不要求子代理独立完成整单）/≥2 独立目标或同类/需独立审查·多视角·跨轮调研/主线预计 ≥4 次工具调用且有块可并行外包/成批只读取证。不派限：单步即够/强依赖不可拆/写域重叠/宿主无子代理，写原因+对象。委派格只写 派：<首个子任务> 或 不派：<原因+对象>；写派即同条 todo_write（含派发/验收）后立即发，派前不动该分片。细则见 skill §3：一事一主（同题/同写文件唯一 owner，撞域合并或串行，一分片只派一次）；任务书只给已知，不为此先检索；只读不改文件；主线不重做已派检索/验证，验收看实际产物；失败打回原 owner 附报错，确认失联/终止才接手，先读产物。",
];

const STANDARD_PROGRESS = "4) 进度/自决：带工具调用的消息首行 ≤40 字事实→意义；无新事实不写，禁「继续做 X」；阶段边界另起一行并更新 todo。本插件已内置进度锚：第 2 步起按锚点写一句，不复述、不写第二句；与其他进度提醒插件二选一。缺信息填占位符继续；仅偏好/不可逆/缺密钥/watchdog 重启请示，其余自决并写取舍。";
const PTC_PROGRESS = "4) 进度/自决：带工具调用的消息首行 ≤40 字事实→意义；无新事实不写，禁「继续做 X」；阶段边界另起一行并更新 todo。PTC 适配开启时原生进度提醒接管进度锚，本插件不再追加；仍须写进度句并更新 todo。缺信息填占位符继续；仅偏好/不可逆/缺密钥/watchdog 重启请示，其余自决并写取舍。";
const GUIDANCE_TAIL = [
  "5) G5 收尾：验证并贴 exit code、关键输出；回读实际文件/行号；失败项回 in_progress 并附原始报错；todo 清零。最终答复 # 起，按 skill §5 骨架（轻提醒：标题写话题、别把结论搬上来（通常短于横幅），横幅写结论那一句话（别写成时间/技能名/轮次这类流水）；其余槽位见 skill §5；> 横幅；结论与改动/验证证据/边界/未验证/过程之间用独立 ---，逐行 路径:行号 + exit code）；边界/未验证只写本轮结论还没被验证证据撑住的部分（全有证据写「无」）；缺口 [待补: …]，不列下一步。有格式工具先跑，否则自检；宿主拦截并回注（最多 2 次）。",
  "",
];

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
  installTurnAnchor(ctx, {
    ptcAdaptationEnabled: adapted,
    isDeepPtcSession: (session) => isDeepPtcSession(ctx, session),
  });
  installAdaptedSkill(ctx, adapted);
  ctx.effect(() => () => {
    disposeSection?.();
    disposeSection = void 0;
  }, "workflow-gate: system prompt section");
}
