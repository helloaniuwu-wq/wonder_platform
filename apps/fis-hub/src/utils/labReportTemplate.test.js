import { describe, it, expect } from 'vitest';
import { computeGuidedEquityCap } from '../data/guidedAllocationTemplates';
import { buildStructuredLabReport } from './labReportTemplate';

describe('Guided Allocation & Structured Lab Report Template', () => {
  it('computes L1 equity cap bounded by both horizon and drawdown tolerance', () => {
    const longAggressive = computeGuidedEquityCap({ horizonYears: 15, maxDrawdownTolerancePct: 35, mission: 'compound' });
    expect(longAggressive.recommendedMaxEquityPct).toBe(70);

    const shortConservative = computeGuidedEquityCap({ horizonYears: 2, maxDrawdownTolerancePct: 25, mission: 'compound' });
    expect(shortConservative.recommendedMaxEquityPct).toBe(20);
    expect(shortConservative.bindingConstraint).toBe('horizon');
  });

  it('fills all structured data slots cleanly from live labData without stale hardcoded yields', () => {
    const labData = {
      cma_mode: 'forward_looking',
      base_currency: 'HKD',
      mc_target_label: 'custom_portfolio',
      macro_snapshot: {
        as_of_date: '2026-12-15',
        us10y_yield: 4.86,
        us3m_yield: 4.26,
        spy_pe_pctile: 80,
      },
      asset_stats: {
        'SPYL.L': { name: 'SPDR S&P 500 UCITS', expected_return: 0.085, volatility: 0.155, dividend_yield: 0.011, asset_role: 'core', sample_confidence: 'low', real_years: 1.9 },
        'IDTP.L': { name: 'iShares TIPS UCITS', expected_return: 0.051, volatility: 0.062, dividend_yield: 0, asset_role: 'stabilizer', sample_confidence: 'high', real_years: 14.2 },
      },
      custom_portfolio: {
        allocations: { 'SPYL.L': 0.65, 'IDTP.L': 0.35 },
        expected_return: 0.073,
        volatility: 0.105,
        sharpe_ratio: 0.35,
      },
      monte_carlo: {
        chart: [
          { year: 0, p10: 650000, p50: 650000, p90: 650000 },
          { year: 15, p10: 980000, p50: 1750000, p90: 2950000, real_p50: 1208000 },
        ],
        irr: { p10: 0.028, p50: 0.068, p90: 0.106 },
        drawdown: { p10: -0.22, p50: -0.11, p90: -0.04 },
        intraday_drawdown: { p10: -0.27, p50: -0.155, p90: -0.06, p50_amount: 100750, p90_amount: 175500 },
        rebalance_comparison: {
          buy_and_hold_p50: 1680000,
          annual_rebalance_p50: 1750000,
          corridor_rebalance_p50: 1735000,
          annual_vs_hold_gain: 70000,
          annual_vs_hold_irr_bps: 28,
        },
        regime_comparison: [
          { id: 'baseline', label_zh: '跨周期常态基准', terminal_p50: 1750000, terminal_real_p50: 1208000, terminal_p10: 980000, irr_p50: 0.068, intraday_dd_p50: -0.155, success_rate: 0.88 },
          { id: 'rate_cut', label_zh: '降息避险 / 增长放缓', terminal_p50: 1860000, terminal_real_p50: 1284000, terminal_p10: 1090000, irr_p50: 0.072, intraday_dd_p50: -0.132, success_rate: 0.92 },
        ],
      },
    };

    const tpl = buildStructuredLabReport({
      labData,
      labMcSettings: { capital: 650000, years: 15, inflation: 2.5 },
      baseCurrency: 'HKD',
    });

    expect(tpl.sym).toBe('HK$');
    expect(tpl.feelLedger.intradayDdAmount).toBe(100750);
    expect(tpl.feelLedger.rebalanceGain).toBe(70000);
    expect(tpl.macroClock.summaryText).toContain('4.86%');
    expect(tpl.macroClock.summaryText).not.toContain('4.5%');
    expect(tpl.roleHoldings).toHaveLength(2);
    expect(tpl.roleHoldings[0].roleLabel).toBe('核心增长宽基');
    expect(tpl.regimeMatrix).toHaveLength(2);
    expect(tpl.rebalancingGuardrails).toHaveLength(3);
  });

  it('degrades gracefully when legacy scenarios omit macro_snapshot or regime_comparison', () => {
    const tpl = buildStructuredLabReport({
      labData: {
        max_sharpe: { allocations: { VOO: 1 }, volatility: 0.15, expected_return: 0.08 },
        monte_carlo: { chart: [{ year: 0, p50: 100000 }, { year: 10, p10: 110000, p50: 180000, p90: 290000 }] },
      },
      labMcSettings: { capital: 100000, years: 10, inflation: 2.5 },
    });
    expect(tpl.regimeMatrix).toEqual([]);
    expect(tpl.feelLedger.p50).toBe(180000);
    expect(tpl.rebalancingGuardrails).toHaveLength(3);
  });
});
