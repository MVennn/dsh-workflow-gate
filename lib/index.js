import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { installTurnAnchor } from "./turn-anchor.js";
import { PTC_ADAPTATION_RULE, TODO_CONFIRM_RULE } from "./anchor-text.js";
import { Config, deepPtcAdaptationEnabled, isDeepPtcSession } from "./ptc.js";

export { Config };
export const name = "workflow-gate";
export const inject = ["systemPrompt"];

const GUIDANCE_HEAD = [
  "【workflow-gate】本会话启用三段式工作流门面；完整规则在 workflow-gate skill，请先按 G1 加载并遵循。",
  "",
  "规则摘要：",
  "1) 任务分档：整轮 0 工具调用、0 写 0 改可走轻量档（只给结论，答复仍以 # 起）；其余任务在第一个工具调用前必须发四件套（# 标题、> 横幅、---、开工表），并与 todo_write、首个工具调用同条消息。开工复述后必须发出真实 tool call，别把 run_code 程序或参数贴成正文代码块；正文 JSON 不算调用、不会执行。开工表固定五栏：做完的标志 / 最大假设 / 技能 / 取证 / 委派；新用户消息重判，漏发下一条注明「补发」。",
  "2) G1 技能：先查可用技能，命中先加载；无匹配写「无匹配技能」后直做。G3 取证：开工表「取证」写 A 免搜 / B 轻搜 / C 全搜与依据；外部事实先核来源并落一行事实卡；免搜留依据与日期。",
  "3) G4 委派：宿主有子代理工具就默认能拆就派；下列充分信号任一命中即可派：≥1 块可独立推进并单独验收且不等主线当前步骤（主线无其它并行工作也可派并等待，不要求子代理独立完成整单）、≥2 个独立目标/≥2 处同类、需独立审查/多视角/跨轮调研、预计主线 ≥4 次工具调用且有 ≥1 块可并行外包、成批只读取证（≥2 问题或≥3 文件等）。信号非门槛，未命中仍按默认能拆就派判断。只留单步即够/强依赖不可拆/写域重叠/宿主无子代理不派；不派要写原因与对象，不把「单代理已够强」等当整单理由。委派格只写 `派：<首个子任务>` 或 `不派：<原因+对象>`；写派则同条消息 todo_write（含派发/验收项）后立即发，派前不动该分片。先用分工表一事一主：同问题/同写文件唯一 owner，撞域合并或串行，一个分片只派一次；任务书五格给已掌握的路径行号死路与技能要求，未知写范围起点且不为此先检索，只读写域为只读不改文件。主线不重做已派检索/验证，验收抽查实际产物；失败打回原 owner 附原始报错，宿主确认失联/终止才接手且先读已交产物。",
];

const STANDARD_PROGRESS = "4) 进度与自决：带工具调用的消息首行一句 ≤40 字事实→意义；没有新事实不写，禁「继续做 X」；阶段边界一行并更新 todo。本插件已内置进度锚（整合自 dsh-turn-anchor）：第 2 步起按锚点提示写一句，不复述锚点、不另起第二句；同时装其他进度提醒插件时请二选一。缺信息填占位符继续；偏好/不可逆/缺密钥/watchdog 重启之外自己拍板并写取舍。";
const PTC_PROGRESS = "4) 进度与自决：带工具调用的消息首行一句 ≤40 字事实→意义；没有新事实不写，禁「继续做 X」；阶段边界一行并更新 todo。PTC 适配开启时，Deep PTC 自带的原生进度提醒接管进度锚，本插件不再追加自己的进度锚，避免双重提醒；你仍须按本条写进度句与更新 todo。缺信息填占位符继续；偏好/不可逆/缺密钥/watchdog 重启之外自己拍板并写取舍。";
const GUIDANCE_TAIL = [
  "5) G5 验证与收尾：跑测试/检查并贴 exit code 与关键输出；回读实际文件/行号；失败项回到 in_progress 并在答复带原始报错；todo 清零。最终答复以 # 起，按标题 → > 横幅 → --- → 结论与改动（逐行 路径:行号 + exit code）→ 验证证据 → 边界/未验证 → 过程；缺口 [待补: …]，结尾不列下一步。宿主收尾会拦截不合规的最终答复并回注修正（最多 2 次）；有格式工具就先跑，否则按同一骨架自检。",
  "",
];

export function workflowGuidanceFor({ deepPtc = false } = {}) {
  return [
    ...GUIDANCE_HEAD,
    deepPtc ? PTC_PROGRESS : STANDARD_PROGRESS,
    ...GUIDANCE_TAIL,
    ...(deepPtc ? [PTC_ADAPTATION_RULE, ""] : []),
    "以上是摘要；详细模板、阈值与例外以 workflow-gate skill 为准。若用户明确要求简化过程，以用户要求优先。",
    "",
    TODO_CONFIRM_RULE,
  ].join("\n");
}

export const WORKFLOW_GUIDANCE = workflowGuidanceFor();

const SKILL_URL = new URL("../skills/workflow-gate/SKILL.md", import.meta.url);
const WORKFLOW_SKILL = Object.freeze({
  name: "workflow-gate",
  description: "三段式工作流门面：开工复述、进度句、最终答复，含技能、取证、委派、验证与自决门；用于多步编码、调研、文档和自动化任务。",
  content: readFileSync(SKILL_URL, "utf8"),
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
