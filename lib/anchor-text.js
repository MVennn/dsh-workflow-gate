export const TODO_CONFIRM_RULE = '完成即确认：每完成一个 todo 小任务，立刻 todo_write 把它标 completed、下一项置 in_progress，禁止攒到最后一次性确认。';

export const PTC_ADAPTATION_RULE = 'PTC 适配（已启用）：本会话唯一的直接工具入口是 run_code；四件套后的首个真实 tool call 就是它。进入程序后先 await tools.todo_write(...)，再用 tools.skill(...) / tools.* 完成任务；不要把 run_code 程序或参数贴成正文。Deep PTC 原生进度提醒接管进度锚，本插件不再追加进度锚；消息进度句与最终格式仍须遵守。';

export function anchorText(turn, prevNote, { deepPtc = false } = {}) {
  return [
    '[workflow-gate · 本回合规则锚 · 第 ' + turn + ' 轮] 每轮从零生效；这是规则锚点，不是用户发言。',
    '任务分档：整轮 0 次工具调用、0 写 0 改可走轻量档（只给结论，答复仍以 # 起）；其余任务在第一个工具调用前发四件套：标题、横幅、---、## 开工表（表含做完的标志行），并与 todo_write、首个工具调用同条消息；开工复述后必须发出真实 tool call，别把 run_code 贴成正文代码块，正文 JSON 不算调用、不会执行。',
    '开工表固定五栏：做完的标志 / 最大假设 / 技能 / 取证 / 委派；技能命中先加载（无匹配写「无匹配技能」），取证写 A 免搜 / B 轻搜 / C 全搜与依据。委派默认能拆就派：至少 1 块可独立推进并单独验收且不等主线当前步骤（无其它并行工作也可派并等待，不要求独立完成整单）；成批只读取证/≥2 独立目标/≥4 次且其中 ≥1 块可并行外包/多视角任一即可派。信号非门槛，未命中仍按默认能拆就派判断。委派格只写 派：<首个子任务> 或 不派：<原因+对象>，一事一主防重复。',
    '进度：带工具调用的消息首行写一句 ≤40 字：刚拿到的事实，和它意味着什么；没有新事实不写，禁止「继续做 X」。阶段边界另起一行并更新 todo。',
    '收尾：最终答复首字符 #；骨架为标题 → > 横幅 → --- → 结论与改动（路径:行号 + exit code）→ 验证证据 → 边界/未验证 → 过程；缺口标 [待补: …]，结尾不列下一步。宿主会在收尾检查此骨架，不合规会拦截并回注修正。',
    '新用户消息是新的一轮，按需重新发复述；漏发下一条注明「补发」。用户当轮明确指令优先。',
    TODO_CONFIRM_RULE,
    deepPtc ? PTC_ADAPTATION_RULE : '',
    prevNote,
  ].filter(Boolean).join("\n");
}

export function progressText(step, silent) {
  const tail = silent > 0 ? ' 本轮已连续 ' + silent + ' 步没有正文，别再省。' : '';
  return '[workflow-gate · 进度锚 · 第 ' + step + ' 步] 本条回复第一行先写一句话（≤40 字）：刚拿到的事实和它意味着什么；没有新事实就不写。不复述锚点，不写第二句。' + tail + ' ' + TODO_CONFIRM_RULE;
}

const FULL_FINAL_SKELETON = [
  '# 标题',
  '',
  '> 一句话横幅',
  '',
  '---',
  '',
  '## 结论与改动',
  '...（逐行 路径:行号 + exit code；无改动写「无」）',
  '',
  '## 验证证据',
  '...（命令、exit code、关键输出、测试通过/失败数）',
  '',
  '## 边界/未验证',
  '...',
  '',
  '## 过程',
  '...',
  '缺口标 [待补: …]，结尾不列下一步。',
].join('\n');

const LIGHT_FINAL_SKELETON = [
  '# 标题',
  '',
  '> 一句话横幅',
  '',
  '---',
  '',
  '## 结论',
  '...',
].join('\n');

// 只校验可见模板：标题、横幅、分隔线、结论正文；工具任务再校验 G5 收尾骨架的关键词与顺序。
// 不判断证据真假或语义正确性，那些仍由测试、回读与答复内容负责。
export function finalFormatIssues(text, { requireSections = false } = {}) {
  if (typeof text !== 'string' || text.length === 0) return ['缺少最终答复正文'];
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  if (!/^#[ \t]+\S/.test(lines[0] || '')) return ['首字符须是 "# " 一级标题'];
  let i = 1;
  while (i < lines.length && !lines[i].trim()) i++;
  if (!/^>[ \t]*\S/.test(lines[i] || '')) return ['一级标题后须接 "> " 横幅'];
  i++;
  while (i < lines.length && /^>/.test(lines[i])) i++;
  while (i < lines.length && !lines[i].trim()) i++;
  if ((lines[i] || '').trim() !== '---') return ['横幅后须用独立 "---" 分隔'];
  i++;
  while (i < lines.length && !lines[i].trim()) i++;
  const body = lines.slice(i).join('\n').trim();
  if (!body) return ['"---" 后缺少结论正文'];
  if (!requireSections) return [];

  const sections = [
    ['结论', /结论/],
    ['改动', /改动|修改|变更/],
    ['验证证据', /(?<!未)验证/],
    ['边界/未验证', /边界|未验证|局限|限制/],
    ['过程', /过程/],
  ];
  let offset = 0;
  for (const [label, pattern] of sections) {
    const match = pattern.exec(body.slice(offset));
    if (!match) {
      return ['收尾骨架缺少或错序：' + label + '（顺序：结论 → 改动 → 验证证据 → 边界/未验证 → 过程）'];
    }
    offset += match.index + match[0].length;
  }
  return [];
}

export function finalRepairText(issues, attempt, requireSections = false) {
  const why = Array.isArray(issues) && issues.length ? issues.join('；') : '未按 G5 模板输出';
  return [
    '[workflow-gate · 收尾格式门禁 · 第 ' + attempt + ' 次修正] 最终答复未按 G5 模板输出：' + why + '。',
    '系统已拦下这次收尾。不要重做已完成工作，不要改动已验证的事实与 exit code；基于已有结果直接重发完整最终答复，只输出答复正文，不要解释本提示：',
    requireSections ? FULL_FINAL_SKELETON : LIGHT_FINAL_SKELETON,
  ].join('\n');
}
