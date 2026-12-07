import { describe, it, expect } from 'vitest';
import { isNumericCellText, inferColumnMeta } from './tableFormat';

describe('isNumericCellText', () => {
  it('recognizes percentages, currencies, signed deltas, multiples, and units', () => {
    expect(isNumericCellText('12.5%')).toBe(true);
    expect(isNumericCellText('**+8.35%**')).toBe(true);
    expect(isNumericCellText('-4.2%')).toBe(true);
    expect(isNumericCellText('$1,250.50')).toBe(true);
    expect(isNumericCellText('HK$98,400')).toBe(true);
    expect(isNumericCellText('¥120万')).toBe(true);
    expect(isNumericCellText('1.42x')).toBe(true);
    expect(isNumericCellText('85bps')).toBe(true);
  });

  it('recognizes parenthesized negatives, ranges, dates, and placeholders', () => {
    expect(isNumericCellText('(12.3%)')).toBe(true);
    expect(isNumericCellText('($450)')).toBe(true);
    expect(isNumericCellText('10%~15%')).toBe(true);
    expect(isNumericCellText('3.5 - 4.2%')).toBe(true);
    expect(isNumericCellText('2026-01-15')).toBe(true);
    expect(isNumericCellText('2026Q1')).toBe(true);
    expect(isNumericCellText('FY25')).toBe(true);
    expect(isNumericCellText('—')).toBe(true);
    expect(isNumericCellText('N/A')).toBe(true);
  });

  it('rejects narrative prose in Chinese and English', () => {
    expect(isNumericCellText('核心压舱石，兼顾分红现金流与抗波动能力')).toBe(false);
    expect(isNumericCellText('High conviction core equity allocation')).toBe(false);
    expect(isNumericCellText('')).toBe(false);
    expect(isNumericCellText(null)).toBe(false);
  });
});

describe('inferColumnMeta', () => {
  it('infers left for entity col 0, right for numeric metrics, center for short tags, and left for prose', () => {
    const headers = ['资产名称', '目标权重', '货币', '股息率', '配置逻辑说明'];
    const rows = [
      ['SCHD', '35%', 'USD', '3.8%', '作为核心红利底座提供稳定现金流支撑'],
      ['SGOV', '25%', 'USD', '4.6%', '短久期美债提供高流动性与防御缓冲'],
      ['BOXX', '40%', 'USD', '0.0%', '零派息税务优化现金替代品，规避预扣税'],
    ];

    expect(inferColumnMeta(headers, rows)).toEqual([
      { align: 'left', isNumeric: false, nowrap: false },
      { align: 'right', isNumeric: true, nowrap: true },
      { align: 'center', isNumeric: false, nowrap: true },
      { align: 'right', isNumeric: true, nowrap: true },
      { align: 'left', isNumeric: false, nowrap: false },
    ]);
  });

  it('keeps all-prose tables left aligned except numeric-hinted empty columns', () => {
    const headers = ['维度', '现状诊断', '改进建议'];
    const rows = [
      ['集中度风险', '单一美股科技资产占比较高，回撤弹性偏大', '建议通过全球高股息与短债分散单一因子敞口'],
      ['税务效率', '部分派息标的承受30%预扣税损耗', '可逐步置换为爱尔兰注册UCITS累积型份额'],
    ];

    expect(inferColumnMeta(headers, rows)).toEqual([
      { align: 'left', isNumeric: false, nowrap: false },
      { align: 'left', isNumeric: false, nowrap: false },
      { align: 'left', isNumeric: false, nowrap: false },
    ]);
  });

  it('uses header hints when rows are empty or all placeholders', () => {
    const headers = ['基金', '目标比例(%)', '备注'];
    const rows = [['Fund A', '—', 'N/A']];

    expect(inferColumnMeta(headers, rows)).toEqual([
      { align: 'left', isNumeric: false, nowrap: false },
      { align: 'right', isNumeric: true, nowrap: true },
      { align: 'left', isNumeric: false, nowrap: false },
    ]);
  });
});
