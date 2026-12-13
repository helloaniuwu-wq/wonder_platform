import { describe, expect, it } from 'vitest';
import {
  classifySopBlockquote,
  extractDetailsBlocks,
  parseSopInlineTokens,
} from './sopMarkdownUtils';

describe('sopMarkdownUtils', () => {
  it('parses bold, italic, inline code, and bold_code without breaking math spacing', () => {
    const tokens = parseSopInlineTokens('**加粗** 与 *(自由户口径)* 以及 `OCF 1.81%` 和 **`Z17`** ，计算 3 * 4');
    expect(tokens).toEqual([
      { type: 'bold', value: '加粗' },
      { type: 'text', value: ' 与 ' },
      { type: 'italic', value: '(自由户口径)' },
      { type: 'text', value: ' 以及 ' },
      { type: 'code', value: 'OCF 1.81%' },
      { type: 'text', value: ' 和 ' },
      { type: 'bold_code', value: 'Z17' },
      { type: 'text', value: ' ，计算 3 * 4' },
    ]);
  });

  it('extracts <details> with single-line and multi-line <summary>', () => {
    const lines = [
      '<details>',
      '<summary>📋 点击展开：数据口径说明</summary>',
      '',
      '- 第一条口径',
      '- 第二条口径',
      '</details>',
      '后续正文',
    ];
    const parsed = extractDetailsBlocks(lines, 0);
    expect(parsed.summary).toBe('📋 点击展开：数据口径说明');
    expect(parsed.body).toBe('- 第一条口径\n- 第二条口径');
    expect(parsed.isOpen).toBe(false);
    expect(parsed.nextIdx).toBe(6);

    const openLines = [
      '<details open>',
      '没有 summary 标签的正文',
      '</details>',
    ];
    const parsedOpen = extractDetailsBlocks(openLines, 0);
    expect(parsedOpen.summary).toBe('展开查看详情');
    expect(parsedOpen.body).toBe('没有 summary 标签的正文');
    expect(parsedOpen.isOpen).toBe(true);
  });

  it('classifies blockquotes into takeaway, meaning, and default callouts', () => {
    expect(classifySopBlockquote(['**核心结论**：成本太贵'])).toBe('takeaway');
    expect(classifySopBlockquote(['**【基金定位一句话】**：……'])).toBe('takeaway');
    expect(classifySopBlockquote(['**【核心特征/矛盾】**：……'])).toBe('takeaway');
    expect(classifySopBlockquote(['**这意味着**：每年少赚 1.87%'])).toBe('meaning');
    expect(classifySopBlockquote(['每投 10 万放一年'])).toBe('meaning');
    expect(classifySopBlockquote(['本报告基于客观事实撰写'])).toBe('default');
  });
});
