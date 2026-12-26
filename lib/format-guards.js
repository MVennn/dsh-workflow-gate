// 格式守卫纯逻辑与一次性模板回注的单一实现：
// - 开工复述（G2）与最终答复（G5）只判可见结构，不判语义真伪；
// - 模板字面量与骨架顺序统一由 ./anchor-text.js 的单一来源派生；
// - lib/turn-anchor.js 仅薄包装导出与消费宿主事件。
import { OPENING_TABLE_LITERAL, FINAL_SECTION_TITLES, FINAL_SKELETON_LITERAL } from './anchor-text.js';
import { GATES, plain } from './rules-manifest.js';

export const OPENING_FIELDS = OPENING_TABLE_LITERAL.split('\n').slice(2).map((line) => line.split('|')[1].trim());
const OPENING_HEADING = /^#[ \t]+\S/;
const OPENING_BANNER = /^>[ \t]*\S/;
const OPENING_CUSTOM_LABEL = /^(背景|目标|方案|步骤|计划|范围|现状|问题|措施|风险|验收标准|实现思路|执行步骤|注意事项|说明)$/;
const DELEGATION_DEFERRAL = /(待定|未定|待观察|待评估|待判断|待确认|稍后|回头|以后再说|再考虑|再评估|再决定|再看|先看|看情况|视情况|TBD)|(先|再|多|等).{0,6}(看|观察|了解|调研|研究).{0,12}(再|之后|后).{0,6}(考虑|决定|评估|定|说)/i;
const OPENING_REPAIR_TEMPLATE = '逐字照抄下方 7 行 Markdown 表并填值（不得压成单行、不得横排五列）：\n' + OPENING_TABLE_LITERAL;

// 最终骨架顺序与可判定证据标记的单一来源。
const EVIDENCE_DECIDABLE = [
  /exit\s*(?:code)?\s*[:：=]?\s*-?\d+/i,
  /(?:node|npm|pnpm|npx|pwsh|git|python|pytest|dotnet|cargo|make)\s+(?:[\w.\/\\-]+[\/\\][\w.\/\\-]+|-[a-zA-Z]|\b(?:status|diff|log|commit|push|add|checkout|show|branch|install|run|test|build|ci|check|start|stop|clean)\b)/i,
  /\b\d+\s*(?:tests?|cases?|pass(?:ed)?|fail(?:ed)?|通过|失败)/i,
  /\b\d+\s*\/\s*\d+\b/,
  /(?<![\w:])(?:[a-zA-Z]:[\/\\]|[a-zA-Z0-9_.\/\\-]+\/)[\w.\/\\-]+:\d+(?![\d:])/,
];
const HEADING_RE = /^ {0,3}##[ \t]+(.+?)\s*$/;
const FENCE_RE = /^ {0,3}(\x60{3,}|~{3,})(.*)$/;
const SECTION_PATTERNS = [/结论与改动|结论\b/, /(?<!未)验证/, /边界|未验证|局限|限制/, /过程/];
const FINAL_SECTIONS = FINAL_SECTION_TITLES.map((title, idx) => [title, SECTION_PATTERNS[idx]]);
const FULL_FINAL_SKELETON = [
  '# 标题',
  '',
  '> 一句话横幅',
  '',
  '---',
  '',
  '## ' + FINAL_SECTION_TITLES[0],
  '...（逐行 路径:行号 + exit code；无改动写「无」）',
  '',
  '---',
  '',
  '## ' + FINAL_SECTION_TITLES[1],
  '...（命令、exit code、关键输出、测试通过/失败数）',
  '',
  '---',
  '',
  '## ' + FINAL_SECTION_TITLES[2],
  '...（只写本轮结论还没被验证证据撑住的部分：没验证的点 + 原因 + 会影响什么；全有证据写「无」）',
  '',
  '---',
  '',
  '## ' + FINAL_SECTION_TITLES[3],
  '...（怎么走到的：关键步骤与决定，从简，不复述结论）',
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

// 开工表的「委派」格只接受当场二选一：派：<首个子任务> 或 不派：<原因+对象>。
// 待定/先看主线再考虑会让「已填格」冒充「已判断」，中后段的委派复查锚不认这种结清。
export function delegationCellIssue(value) {
  const raw = String(value == null ? '' : value).trim().replace(/^`+|`+$/g, '').trim();
  if (!raw) return '';
  const match = /^(派|不派)\s*[：:]\s*(.*)$/.exec(raw);
  if (!match) return '委派格只写 派：<首个子任务> 或 不派：<原因+对象>，不能写「先看主线再考虑」这类待定值';
  const rest = match[2].trim();
  if (!rest) return '委派格的值须在 派/不派 冒号后写子任务或原因+对象，不能只写标签';
  if (DELEGATION_DEFERRAL.test(rest)) return '委派格须当场给结论：不能写待定/先看主线再考虑；派写 派：<首个子任务>，不派写 不派：<原因+对象>；中后段改由委派复查锚接住';
  return '';
}

function tableCells(line) {
  const t = line.trim();
  if (t.length < 2 || !t.startsWith('|') || !t.endsWith('|')) return null;
  const cells = [];
  let cell = '';
  const end = t.length - 1;
  for (let i = 1; i < end; i += 1) {
    const ch = t[i];
    if (ch === '\\' && i + 1 < end) {
      const next = t[i + 1];
      if (next === '|') { cell += '|'; i += 1; continue; }
      if (next === '\\') { cell += '\\\\'; i += 1; continue; }
    }
    if (ch === '|') { cells.push(cell.trim()); cell = ''; }
    else cell += ch;
  }
  cells.push(cell.trim());
  return cells;
}

function dataRowsOf(block) {
  return (block.rows || []).map(tableCells).filter((cells) => cells && cells.length === 2).slice(2);
}

// 只认模板的竖排：紧接横幅后的独立 ---（上下空行），两列（项/值）、固定表头与分隔行、五项按序各占一行、值非空。
export function openingFormatIssues(text) {
  const lines = String(text).replace(/\r\n?/g, '\n').split('\n');
  const issuesTitle = [];
  const blocks = [];
  let block = null;
  for (let i = 0; i < lines.length; i += 1) {
    if (tableCells(lines[i])) {
      if (!block) block = { start: i, rows: [] };
      block.rows.push(lines[i]);
    } else if (block) { blocks.push(block); block = null; }
  }
  if (block) blocks.push(block);
  const headerLine = lines[0] || '';
  const bannerLine = lines.findIndex((line) => OPENING_BANNER.test(line.trim()));
  if (!OPENING_HEADING.test(headerLine.trim())) issuesTitle.push('开工复述首行须是「# 本轮话题」，标题前不写状态句或开场白');
  if (bannerLine < 1) issuesTitle.push('标题后须接一行「> 一句话横幅」');
  const found = blocks.find((item) => item.rows.some((row) => /^\|\s*(做完的标志|完成定义|任务)\s*\|/.test(row)));
  if (!found) return [...issuesTitle, '找不到开工表：横幅后独立一行 --- 下直接写两列五项竖排表'];
  const issues = [...issuesTitle];
  if (/^ {0,3}#{2,6}[ \t]/.test(text.replace(/\r\n?/g, '\n').split('\n').slice(0, found.start).join('\n'))) {
    issues.push('开工复述只照抄模板：不得自创二级标题或章节（# 标题 → > 横幅 → --- → 两列五项表）');
  }
  const customLabels = found.rows.map(tableCells).filter((cells) => cells && cells.length === 2).map((cells) => cells[0]).filter((label) => OPENING_CUSTOM_LABEL.test(label));
  if (customLabels.length) issues.push('开工表不得自创字段（' + customLabels.join('、') + '）：五项固定为做完的标志/最大假设/技能/取证/委派');
  if (/^ {0,3}#{2,6}[ \t]+[^\n]*开工表[^\n]*$/m.test(text)) {
    issues.push('开工表上方不要写「开工表」标题行：--- 后直接列表格');
  }
  const at = found.start;
  const afterDivider = at >= 3 && !lines[at - 1].trim() && lines[at - 2].trim() === '---' && !lines[at - 3].trim();
  if (!afterDivider) {
    issues.push('开工表须紧接在横幅后的独立一行 --- 之下（上下各留空行），中间不能夹标题或说明文字');
  } else if (at < 4 || !/^>[ \t]+\S/.test(lines[at - 4].trim())) {
    issues.push('横幅与独立一行 --- 之间不能夹标题或说明文字');
  }
  const rows = found.rows.map(tableCells);
  if (rows.some((cells) => cells.length !== 2)) {
    issues.push('开工表必须两列竖排：每行「项｜值」两列，五项各占一行；不得横排五列');
    return issues;
  }
  const header = rows[0] || [];
  const separator = rows[1] || [];
  const hasHeader = header[0] === '项' && header[1] === '值';
  const hasSeparator = separator.length === 2 && separator.every((cell) => /^:?-{3,}:?$/.test(cell));
  if (!hasHeader || !hasSeparator) {
    issues.push('开工表须以表头 | 项 | 值 | 接 | --- | --- | 开头');
    return issues;
  }
  const data = rows.slice(2);
  const labels = data.map((cells) => cells[0]);
  const exactOrder = labels.length === OPENING_FIELDS.length && labels.every((label, i) => label === OPENING_FIELDS[i]);
  if (!exactOrder) issues.push('五项须按顺序各占一行：做完的标志 / 最大假设 / 技能 / 取证 / 委派');
  else if (data.some((cells) => !cells[1])) issues.push('开工表五项的值不能为空');
  else {
    const delegation = data.find((cells) => cells[0] === '委派');
    const issue = delegation ? delegationCellIssue(delegation[1]) : '';
    if (issue) issues.push(issue);
  }
  const lastRow = found.start + found.rows.length - 1;
  const trailing = lines.slice(lastRow + 1).map((line) => line.trim()).filter(Boolean);
  if (trailing.some((line) => !/^---$/.test(line) && !/^```/.test(line) && !/^\{"code"/.test(line))) {
    issues.push('表后零正文：开工表结束后不得写正文或说明文字');
  }
  return issues;
}

// 复述格式错了但已随工具调用发出时，不要求重发整段复述；只把唯一的模板字面量近位回注，
// 防止模型把「竖排/横排」当文字游戏继续压缩成单行。
export function openingRepairText(issues, attempt) {
  const why = Array.isArray(issues) && issues.length ? issues.join('；') : '开工表未按模板输出';
  return [
    '[workflow-gate · 开工表格式修正 · 第 ' + attempt + ' 次] 已拦下本次开工表排布：' + why + '。',
    '不要重发整段开工复述，不要重做已完成工具调用；把开工表逐字照抄成下面 7 行并填值，表后零正文：',
    OPENING_REPAIR_TEMPLATE,
  ].join('\n');
}

// 只校验可见模板：标题、横幅、分隔线、结论正文；工具任务再校验 G5 收尾骨架的标题、顺序、区块间独立分隔线，
// 以及「验证证据」是否含可机读标记（命令 / exit code / 测试数 / 路径:行号）。只判证据形状，不判真伪。
export function finalFormatIssues(text, { requireSections = false } = {}) {
  if (typeof text !== 'string' || text.length === 0) return ['缺少最终答复正文'];
  // 微格式容错（2026-12-26）：标题前允许空白/BOM（粘贴常带前导空行），不再为此逼一轮回注；可见模板不变。
  const lines = text.replace(/^\uFEFF/, '').trimStart().replace(/\r\n?/g, '\n').split('\n');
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

  const sections = FINAL_SECTIONS;
  const bodyLines = body.split('\n');
  const headings = [];
  let fence = null;
  for (let idx = 0; idx < bodyLines.length; idx += 1) {
    const line = bodyLines[idx];
    const fenceMatch = FENCE_RE.exec(line);
    if (fence) {
      if (fenceMatch && fenceMatch[1][0] === fence[0] && fenceMatch[1].length >= fence.length && !fenceMatch[2].trim()) fence = null;
      continue;
    }
    if (fenceMatch && !(fenceMatch[1][0] === '\x60' && fenceMatch[2].includes('\x60'))) {
      fence = fenceMatch[1];
      continue;
    }
    const match = HEADING_RE.exec(line);
    if (match) headings.push({ idx, text: match[1] });
  }
  let cursor = 0;
  const matched = [];
  for (const [label, pattern] of sections) {
    let found = -1;
    for (let h = cursor; h < headings.length; h++) {
      if (pattern.test(headings[h].text)) {
        found = h;
        break;
      }
    }
    if (found < 0) {
      return ['收尾骨架缺少或错序：' + label + '（顺序：' + FINAL_SKELETON_LITERAL + '）'];
    }
    matched.push({ label, heading: headings[found] });
    cursor = found + 1;
  }
  let prevHeading = null;
  for (const { label, heading } of matched) {
    if (heading === prevHeading) continue;
    if (prevHeading !== null) {
      let k = heading.idx - 1;
      while (k >= 0 && !bodyLines[k].trim()) k--;
      // 微格式容错：只要求上一非空行是独立 ---（分隔线前后空行可有可无，不再为此判错）。
      const separated = k >= 0 && bodyLines[k].trim() === '---';
      if (!separated) {
        return ['区块「' + label + '」前须用独立 "---" 分隔'];
      }
    }
    prevHeading = heading;
  }
  const evidenceIdx = matched.findIndex((m) => m.label === '验证证据');
  if (evidenceIdx >= 0) {
    const start = matched[evidenceIdx].heading.idx + 1;
    const end = evidenceIdx + 1 < matched.length ? matched[evidenceIdx + 1].heading.idx : bodyLines.length;
    const evidence = bodyLines.slice(start, end).join('\n');
    // 只认带数字 / 命令结构 / 路径行号的硬标记；裸「通过/失败/全绿」与「node 这个词」不算可判定证据。
    const decidable = EVIDENCE_DECIDABLE.some((re) => re.test(evidence));
    if (!decidable) return ['验证证据缺少可判定标记（命令 / exit code / 测试数 或 路径:行号）'];
  }
  return [];
}

export function finalRepairText(issues, attempt, requireSections = false) {
  const why = Array.isArray(issues) && issues.length ? issues.join('；') : '未按 ' + plain(GATES.FINALIZE) + ' 模板输出';
  return [
    '[workflow-gate · 收尾格式门禁 · 第 ' + attempt + ' 次修正] 最终答复未按 ' + plain(GATES.FINALIZE) + ' 模板输出：' + why + '。',
    '已拦下本次收尾；不要重做已完成工作，不改动已验证的事实与 exit code。基于已有结果直接重发完整最终答复，只输出正文、不解释本提示：',
    requireSections ? FULL_FINAL_SKELETON : LIGHT_FINAL_SKELETON,
  ].join('\n');
}
