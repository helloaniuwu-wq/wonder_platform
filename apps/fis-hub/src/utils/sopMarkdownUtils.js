/**
 * SOP 报告渲染辅助解析工具：
 * 1. parseSopInlineTokens：安全解析 **bold**、*italic*、`code`、**`code`**；
 * 2. extractDetailsBlocks：提取原生 <details><summary>...</summary>...</details> 折叠块；
 * 3. classifySopBlockquote：将引用块按语义分为核心结论卡（takeaway）、人话解读卡（meaning）和普通引用（default）。
 */

export function decodeBasicEntities(text) {
  return String(text || '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

export function parseSopInlineTokens(text) {
  if (!text) return [];
  const clean = decodeBasicEntities(text);
  // 匹配优先级：**`code`** -> `code` -> **bold** -> *italic*(首尾非空白，避免误伤乘法 `3 * 4`)
  const pattern = /(\*\*`[^`\n]+`\*\*|`[^`\n]+`|\*\*[^*\n]+\*\*|\*[^\s*\n](?:[^*\n]*?[^\s*\n])?\*)/g;
  const tokens = [];
  let lastIndex = 0;
  let match;

  while ((match = pattern.exec(clean)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: 'text', value: clean.slice(lastIndex, match.index) });
    }
    const raw = match[0];
    if (raw.startsWith('**`') && raw.endsWith('`**') && raw.length > 5) {
      tokens.push({ type: 'bold_code', value: raw.slice(3, -3) });
    } else if (raw.startsWith('`') && raw.endsWith('`') && raw.length > 2) {
      tokens.push({ type: 'code', value: raw.slice(1, -1) });
    } else if (raw.startsWith('**') && raw.endsWith('**') && raw.length > 4) {
      const inner = raw.slice(2, -2);
      if (inner.startsWith('`') && inner.endsWith('`') && inner.length > 2) {
        tokens.push({ type: 'bold_code', value: inner.slice(1, -1) });
      } else {
        tokens.push({ type: 'bold', value: inner });
      }
    } else if (raw.startsWith('*') && raw.endsWith('*') && raw.length > 2) {
      tokens.push({ type: 'italic', value: raw.slice(1, -1) });
    } else {
      tokens.push({ type: 'text', value: raw });
    }
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < clean.length) {
    tokens.push({ type: 'text', value: clean.slice(lastIndex) });
  }
  return tokens;
}

export function extractDetailsBlocks(lines, startIdx) {
  const firstLine = (lines[startIdx] || '').trim();
  const isOpen = /^<details\b[^>]*\bopen\b/i.test(firstLine);
  let i = startIdx + 1;
  const innerLines = [];

  while (i < lines.length) {
    const trimmed = lines[i].trim();
    if (/^<\/details>/i.test(trimmed)) {
      i++;
      break;
    }
    innerLines.push(lines[i]);
    i++;
  }

  const rawInner = innerLines.join('\n').trim();
  let summary = '展开查看详情';
  let body = rawInner;

  const summaryMatch = rawInner.match(/^<summary\b[^>]*>([\s\S]*?)<\/summary>\s*/i);
  if (summaryMatch) {
    const extracted = summaryMatch[1].replace(/\s+/g, ' ').trim();
    if (extracted) summary = extracted;
    body = rawInner.slice(summaryMatch[0].length).trim();
  }

  return {
    summary,
    body,
    isOpen,
    nextIdx: i,
  };
}

export function classifySopBlockquote(qLines) {
  const firstRaw = Array.isArray(qLines) && qLines.length > 0 ? String(qLines[0] || '') : '';
  const normalized = firstRaw.replace(/[*`>\s]/g, '').trim();

  if (
    normalized.startsWith('核心结论') ||
    normalized.startsWith('【基金定位一句话】') ||
    normalized.startsWith('【核心特征/矛盾】')
  ) {
    return 'takeaway';
  }
  if (
    normalized.startsWith('这意味着') ||
    normalized.startsWith('说人话') ||
    normalized.startsWith('每投10万')
  ) {
    return 'meaning';
  }
  return 'default';
}
