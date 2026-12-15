export const name = "workflow-gate";
export const inject = ["systemPrompt"];

export const WORKFLOW_GUIDANCE = [
  "三段式工作流门面已启用（dsh-workflow-gate）。",
  "1. 本轮会调用工具时，第一条消息先发四件套：# 标题 / > 横幅 / --- / ## 开工表。表格固定五行：做完的标志 / 最大假设 / 技能 / 取证 / 委派。整轮零工具的轻任务直接作答，不发表格。",
  "2. 取证行写 A 免搜 / B 轻搜 / C 全搜 + 一行依据；委派行写 `反向否决未命中` / `命中：<六类短名>` / `命中：<三白名单>`，命中必须在同格括号里写具体冲突点或实测数字。阈值：≥2 独立目标 / ≥2 处同类 / ≥6 次工具 / 多视角；只读取证清单达标直接派 1 路只读取证（视为满足污染情景，不再判六类）。",
  "3. 每条带工具调用的消息首行写不超过 40 字的进度（刚拿到的事实 → 它意味着什么）；没有新事实不写。",
  "4. 最终答复首字符 #，含 > 横幅、--- 分隔的章节与验证证据，结尾不列「下一步」；任何输出不带 HTML 注释。",
  "细则、模板与示例见 workflow-gate 技能。",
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
  ctx.effect(() => () => {
    disposeSection?.();
    disposeSection = void 0;
  }, "workflow-gate: system prompt section");
}
