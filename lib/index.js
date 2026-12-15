import { installTurnAnchor } from "./turn-anchor.js";
import { TODO_CONFIRM_RULE } from "./anchor-text.js";

export const name = "workflow-gate";
export const inject = ["systemPrompt"];

export const WORKFLOW_GUIDANCE = [
  "【workflow-gate】本会话启用三段式工作流门面；完整规则在 workflow-gate skill，请先按 G1 加载并遵循。",
  "",
  "规则摘要：",
  "1) 任务分档：整轮 0 工具调用、0 写 0 改可走轻量档（只给结论，答复仍以 # 起）；其余任务在第一个工具调用前必须发四件套（# 标题、> 横幅、---、开工表），并与 todo_write、首个工具调用同条消息。开工复述后必须发出真实 tool call，别把 run_code 程序或参数贴成正文代码块；正文 JSON 不算调用、不会执行。开工表固定五栏：做完的标志 / 最大假设 / 技能 / 取证 / 委派；新用户消息重判，漏发下一条注明「补发」。",
  "2) G1 技能：先查可用技能，命中先加载；无匹配写「无匹配技能」后直做。G3 取证：开工表「取证」写 A 免搜 / B 轻搜 / C 全搜与依据；外部事实先核来源并落一行事实卡；免搜留依据与日期。",
  "3) G4 委派：先反向否决六类不该拆；满足 ≥2 独立目标 / ≥2 处同类 / ≥6 次工具 / 多视角之一才派。委派格只写 `反向否决未命中` / `命中：<六类短名>` / `命中：<三白名单>`；写命中须括号带具体冲突或实测数字。命中即先派后做，验收看实际产物。",
  "4) 进度与自决：带工具调用的消息首行一句 ≤40 字事实→意义；没有新事实不写，禁「继续做 X」；阶段边界一行并更新 todo。本插件已内置进度锚（整合自 dsh-turn-anchor）：第 2 步起按锚点提示写一句，不复述锚点、不另起第二句；同时装其他进度提醒插件时请二选一。缺信息填占位符继续；偏好/不可逆/缺密钥/watchdog 重启之外自己拍板并写取舍。",
  "5) G5 验证与收尾：跑测试/检查并贴 exit code 与关键输出；回读实际文件/行号；失败项回到 in_progress 并在答复带原始报错；todo 清零。最终答复以 # 起，按标题 → > 横幅 → --- → 结论与改动（逐行 路径:行号 + exit code）→ 验证证据 → 边界/未验证 → 过程；缺口 [待补: …]，结尾不列下一步。宿主收尾会拦截不合规的最终答复并回注修正（最多 2 次）；有格式工具就先跑，否则按同一骨架自检。",
  "",
  "以上是摘要；详细模板、阈值与例外以 workflow-gate skill 为准。若用户明确要求简化过程，以用户要求优先。",
  "",
  TODO_CONFIRM_RULE,
].join("\n");

export function apply(ctx) {
  let disposeSection;
  const mount = () => {
    disposeSection?.();
    disposeSection = void 0;
    disposeSection = ctx.systemPrompt.section({
      name: "plugin:workflow-gate",
      order: 160,
      text: WORKFLOW_GUIDANCE,
    });
  };
  mount();
  installTurnAnchor(ctx);
  ctx.effect(() => () => {
    disposeSection?.();
    disposeSection = void 0;
  }, "workflow-gate: system prompt section");
}
