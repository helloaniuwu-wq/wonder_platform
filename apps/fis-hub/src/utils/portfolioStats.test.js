import { describe, it, expect } from 'vitest';
import {
  buildSectorData,
  buildTop10Data,
  getDaysUntil,
  buildHoldingsCsv,
  buildDividendsCsv,
  extractPortfolioLabSpec,
} from './portfolioStats';
import { parseHistoryText } from './reportApi';

const holding = (o) => ({ isin: 'VOO', name: 'Vanguard', sector: 'Tech', market_value: 100, ...o });

describe('buildSectorData', () => {
  it('无数据返回空数组', () => {
    expect(buildSectorData(null)).toEqual([]);
    expect(buildSectorData({})).toEqual([]);
  });

  it('跳过现金，字符串行业按市值汇总并计算占净值百分比', () => {
    const r = buildSectorData({
      total_nav: 400,
      details: [
        holding({ market_value: 100, sector: 'Tech' }),
        holding({ isin: 'QQQ', market_value: 100, sector: 'Tech' }),
        holding({ isin: 'CASH_USD', market_value: 200, sector: 'Cash' }),
      ],
    });
    expect(r).toEqual([{ name: 'Tech', value: 200, pct: 50 }]);
  });

  it('对象/JSON 字符串行业按权重拆分，并把 snake_case 转为标题格式', () => {
    const r = buildSectorData({
      total_nav: 100,
      details: [
        holding({ market_value: 100, sector: { consumer_cyclical: 0.25, technology: 0.75 } }),
        holding({ isin: 'X', market_value: 100, sector: '{"technology":1}' }),
      ],
    });
    const byName = Object.fromEntries(r.map((d) => [d.name, d.value]));
    expect(byName).toEqual({ 'Consumer Cyclical': 25, Technology: 175 });
  });

  it('缺失行业记为 Unknown；零值与非法值被过滤', () => {
    const r = buildSectorData({
      total_nav: 100,
      details: [
        holding({ sector: null, market_value: 50 }),
        holding({ isin: 'Z', sector: 'Zero', market_value: 0 }),
        holding({ isin: 'N', sector: 'Nan', market_value: 'abc' }),
      ],
    });
    expect(r).toEqual([{ name: 'Unknown', value: 50, pct: 50 }]);
  });

  it('total_nav 为 0 时百分比为 0，不出现 NaN/Infinity', () => {
    const r = buildSectorData({ total_nav: 0, details: [holding({ market_value: 10 })] });
    expect(r[0].pct).toBe(0);
  });
});

describe('buildTop10Data', () => {
  it('只取非现金正市值，按市值降序，最多 10 条', () => {
    const details = Array.from({ length: 12 }, (_, i) => holding({ isin: `A${i}`, name: `N${i}`, market_value: i + 1 }));
    details.push(holding({ isin: 'CASH_USD', market_value: 9999 }));
    details.push(holding({ isin: 'NEG', market_value: -5 }));
    const r = buildTop10Data({ total_nav: 1000, details });
    expect(r).toHaveLength(10);
    expect(r[0].isin).toBe('A11');
    expect(r.map((d) => d.isin)).not.toContain('CASH_USD');
    expect(r[0].pct).toBeCloseTo(1.2, 10);
  });

  it('超过 30 字的名称截断为 28 字加省略号，缺名称回退为 ISIN', () => {
    const long = 'x'.repeat(40);
    const r = buildTop10Data({ total_nav: 100, details: [holding({ name: long }), holding({ isin: 'ZZ', name: '', market_value: 1 })] });
    expect(r[0].name).toBe('x'.repeat(28) + '…');
    expect(r[0].fullName).toBe(long);
    expect(r[1].name).toBe('ZZ');
  });
});

describe('getDaysUntil', () => {
  const now = new Date('2025-01-01T00:00:00Z');
  it('向上取整；无日期返回 null；过去为负', () => {
    expect(getDaysUntil('2025-01-04T00:00:00Z', now)).toBe(3);
    expect(getDaysUntil('2025-01-01T06:00:00Z', now)).toBe(1);
    expect(getDaysUntil('2024-12-30T00:00:00Z', now)).toBe(-2);
    expect(getDaysUntil(null, now)).toBeNull();
  });
});

describe('CSV 导出', () => {
  it('持仓 CSV：现金持股显示 1，其余取整数股，均价=总成本/股数', () => {
    const csv = buildHoldingsCsv({
      total_nav: 1000,
      details: [
        { name: 'Vanguard', isin: 'VOO', market_value: 600, shares: 10.7, total_cost: 500, price: 56, dividends: 12.345, yield: 20 },
        { name: 'Wallet', isin: 'CASH_USD', market_value: 400, shares: 400, total_cost: 400, price: 1, dividends: 0, yield: 0 },
      ],
    });
    const lines = csv.split('\n');
    expect(lines[0]).toBe('ASSET,ISIN,ALLOCATION (%),SHARES,AVG COST,PRICE,VALUE,DIVIDENDS,PNL (%)');
    expect(lines[1]).toBe('Vanguard,VOO,60.0%,10,46.73,56.00,600.00,12.35,20.00%');
    expect(lines[2]).toBe('Wallet,CASH_USD,40.0%,1,400.00,1.00,400.00,0.00,0.00%');
  });

  it('分红 CSV：基金名加引号以容纳逗号，每股分红 4 位小数', () => {
    const csv = buildDividendsCsv([
      { date: '2024-06-01', isin: 'VOO', name: 'Fund, Inc.', type: 'Auto', shares_held: 100, amount_per_share: 1.5, total_amount: 150 },
    ]);
    expect(csv.split('\n')[1]).toBe('2024-06-01,VOO,"Fund, Inc.",Auto,100,1.5000,150.00');
  });
});

describe('parseHistoryText', () => {
  it('把 NaN 当 null 处理，过滤无日期或净值无效的点', () => {
    const text = '[{"date":"2024-01-01","value":1.0},{"date":"2024-01-02","value": NaN},{"value":2},{"date":"2024-01-04","value":3}]';
    expect(parseHistoryText(text)).toEqual([
      { date: '2024-01-01', value: 1 },
      { date: '2024-01-04', value: 3 },
    ]);
  });

  it('非数组或非法 JSON 返回 null', () => {
    expect(parseHistoryText('{"detail":"err"}')).toBeNull();
    expect(parseHistoryText('<html>')).toBeNull();
  });
});

describe('extractPortfolioLabSpec', () => {
  it('剔除 CASH_* 钱包余额并把剩余持仓按市值归一化至精确 100（含三等分尾差修正）', () => {
    const spec = extractPortfolioLabSpec({
      portfolio: { id: 1, name: 'CIES Growth', base_currency: 'HKD' },
      reportData: {
        base_currency: 'HKD',
        total_nav: 1200000,
        details: [
          { isin: 'CASH_HKD', market_value: 300000 },
          { isin: 'voo', market_value: 300000 },
          { isin: 'qqq', market_value: 300000 },
          { isin: 'ib01', market_value: 300000 },
        ],
      },
    });
    expect(spec.resolvedSource).toBe('actual');
    expect(spec.isins).toEqual(['VOO', 'QQQ', 'IB01']);
    const total = Object.values(spec.weights).reduce((s, v) => s + v, 0);
    expect(total).toBe(100);
    expect(spec.weights).toEqual({ VOO: 33.34, QQQ: 33.33, IB01: 33.33 });
    expect(spec.baseCurrency).toBe('HKD');
    expect(spec.capital).toBe(1200000);
    expect(spec.portfolioName).toBe('CIES Growth');
  });

  it('无 reportData 或非现金持仓为 0 时，回退到 target_allocations（兼容小数和百分数）', () => {
    const decimalSpec = extractPortfolioLabSpec({
      portfolio: {
        id: 2,
        name: 'Target Decimal',
        base_currency: 'USD',
        target_allocations: { LU1128926489: 0.6, LU1116320737: 0.4, CASH_USD: 0.1 },
      },
      reportData: null,
    });
    expect(decimalSpec.resolvedSource).toBe('target');
    expect(decimalSpec.isins).toEqual(['LU1128926489', 'LU1116320737']);
    expect(decimalSpec.weights).toEqual({ LU1128926489: 60, LU1116320737: 40 });
    expect(decimalSpec.capital).toBeNull();

    const pctSpec = extractPortfolioLabSpec({
      portfolio: {
        id: 3,
        name: 'Target Pct',
        target_allocations: JSON.stringify({ CSPX: 70, IB01: 30 }),
      },
      reportData: { total_nav: 50000, details: [{ isin: 'CASH_USD', market_value: 50000 }] },
    });
    expect(pctSpec.resolvedSource).toBe('target');
    expect(pctSpec.weights).toEqual({ CSPX: 70, IB01: 30 });
    expect(pctSpec.capital).toBe(50000);
  });

  it('weightSource 为 target 时优先使用目标配置权重而非漂移后的实际持仓', () => {
    const spec = extractPortfolioLabSpec({
      portfolio: {
        id: 4,
        name: 'Drifted',
        target_allocations: { VOO: 0.5, BND: 0.5 },
      },
      reportData: {
        total_nav: 1000,
        details: [
          { isin: 'VOO', market_value: 800 },
          { isin: 'BND', market_value: 200 },
        ],
      },
      weightSource: 'target',
    });
    expect(spec.resolvedSource).toBe('target');
    expect(spec.weights).toEqual({ VOO: 50, BND: 50 });
  });

  it('支持单只基金组合（权重 100%）', () => {
    const spec = extractPortfolioLabSpec({
      portfolio: { id: 5, name: 'Single Fund' },
      reportData: { total_nav: 250000, details: [{ isin: 'VOO', market_value: 250000 }] },
    });
    expect(spec.isins).toEqual(['VOO']);
    expect(spec.weights).toEqual({ VOO: 100 });
  });

  it('空组合或仅含现金时返回空 isins 与 null resolvedSource', () => {
    const spec = extractPortfolioLabSpec({
      portfolio: { id: 6, name: 'Cash Only', target_allocations: { CASH_USD: 1 } },
      reportData: { total_nav: 10000, details: [{ isin: 'CASH_USD', market_value: 10000 }] },
    });
    expect(spec.isins).toEqual([]);
    expect(spec.weights).toEqual({});
    expect(spec.resolvedSource).toBeNull();
  });

  it('币种规范化（保留 CNY，不支持的 EUR 回退 USD）、本金四舍五入与 ILP 配置提取', () => {
    const cnySpec = extractPortfolioLabSpec({
      portfolio: { id: 7, name: 'CNY Div', base_currency: 'CNY' },
      reportData: {
        base_currency: 'CNY',
        total_market_value: 123456.78,
        details: [{ isin: '515080.SS', market_value: 123456.78 }],
      },
      ilpConfig: {
        configured: true,
        enabled: true,
        age: 42,
        gender: 'F',
        smoker: true,
        premium: 500000,
        currency: 'USD',
        enrollment_rate: 0.08,
      },
    });
    expect(cnySpec.baseCurrency).toBe('CNY');
    expect(cnySpec.capital).toBe(123457);
    expect(cnySpec.ilp).toEqual({
      enabled: true,
      age: 42,
      gender: 'female',
      smoker: true,
      totalPremium: 500000,
      currency: 'USD',
      enrollmentRate: 0.08,
    });

    const eurSpec = extractPortfolioLabSpec({
      portfolio: { id: 8, name: 'EUR Pf', base_currency: 'EUR' },
      reportData: { base_currency: 'EUR', total_nav: 10000, details: [{ isin: 'IWDA', market_value: 10000 }] },
      ilpConfig: { configured: true, enabled: false, age: 30, gender: 'male', premium: 10000 },
    });
    expect(eurSpec.baseCurrency).toBe('USD');
    expect(eurSpec.ilp).toBeNull();
  });
});
