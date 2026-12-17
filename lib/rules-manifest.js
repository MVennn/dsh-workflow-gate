// 门禁编号与语义的唯一来源。两个注入面（提示摘要 / 每轮规则锚）只引用语义 key，
// 不各自硬编码 G1–G5 字面编号，避免「摘要有、锚点漏」这类编号漂移（2026-12-17 G2 事故）。
// 编号与门名改在这里改一次，输出由 plain/tagged 包装，字符等价由测试守护。
export const GATES = Object.freeze({
  SKILL: Object.freeze({ id: 'G1', label: '技能' }),
  OPENING: Object.freeze({ id: 'G2', label: '开工复述' }),
  EVIDENCE: Object.freeze({ id: 'G3', label: '取证' }),
  DELEGATE: Object.freeze({ id: 'G4', label: '委派' }),
  FINALIZE: Object.freeze({ id: 'G5', label: '收尾' }),
});

export const GATE_IDS = Object.freeze(Object.values(GATES).map((g) => g.id));

// G1 无独立章节，嵌在 SKILL §1 技能字段；这行内锚点供漂移检测核对。
export const SKILL_SKILL_FIELD = Object.freeze({ prefix: '技能（', gate: GATES.SKILL });

// SKILL 正本里五个门的章节标题锚点——这些标题里的编号是手写的，阶段三漂移检测据此核对。
// key = 门语义，value = SKILL 正本该门标题里必须出现的完整字符串（含编号）。
export const SKILL_GATE_HEADINGS = Object.freeze({
  OPENING: Object.freeze({ prefix: '## 1. 开工复述（', gate: GATES.OPENING }),
  EVIDENCE: Object.freeze({ prefix: '## 2. 取证门（', gate: GATES.EVIDENCE }),
  DELEGATE: Object.freeze({ prefix: '## 3. 委派门（', gate: GATES.DELEGATE }),
  FINALIZE: Object.freeze({ prefix: '## 5. 最终答复与验证门（', gate: GATES.FINALIZE }),
});

// 提示摘要用裸编号（G2），规则锚用方括号编号（[G2]）。
export const plain = (gate) => gate.id;
export const tagged = (gate) => '[' + gate.id + ']';
