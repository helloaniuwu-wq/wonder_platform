import { describe, expect, it } from 'vitest';
import {
  buildRiskProfileMarkdown,
  buildRiskProfilesCsv,
  evaluateLabAgainstConstraints,
  extractEquityPctFromXRay,
  extractFisConstraints,
  mapRiskProfileToAdvisoryForm,
} from './riskConstraints';

const sampleRow = {
  id: 'RP-20261130-ABC123',
  respondent_name: '陈先生',
  contact: 'wx_chen',
  note: '子女教育金',
  effective_level: 2,
  capacity_level: 3,
  capacity_score: 52,
  tolerance_level: 2,
  tolerance_score: 41,
  required_level: 4,
  horizon_cap_pct: 60,
  archetype: '踏空焦虑型',
  ips_type: '企业主 / 资产已集中型',
  warnings: ['GAP_EXPECTATION', 'CONCENTRATED_EXTERNAL'],
  created_at: '2026-11-30 14:00:00',
  payload: {
    schema_version: 'wonder-risk-profiler-v2.0',
    ips_prefill: {
      A2_return_mission: '稳定现金流',
      E4_rebalance_pact: 'COOLING_72H',
    },
    fis_lab_constraints: {
      effective_level: 2,
      ips_b3_tier: '低档',
      max_equity_pct: 35,
      horizon_equity_cap_pct: 60,
      horizon_years_min: 5,
      target_vol_min_pct: 4,
      target_vol_max_pct: 6,
      max_drawdown_budget_pct: 10,
      insomnia_drawdown_pct: 20,
      underwater_tolerance_months: 6,
      cashflow_mode: 'INCOME',
    },
  },
};

describe('riskConstraints utilities', () => {
  it('extracts normalized constraints from DB row and standalone JSON', () => {
    const c1 = extractFisConstraints(sampleRow);
    expect(c1).not.toBeNull();
    expect(c1.effective_level).toBe(2);
    expect(c1.max_equity_pct).toBe(35);
    expect(c1.warnings).toEqual(['GAP_EXPECTATION', 'CONCENTRATED_EXTERNAL']);

    const c2 = extractFisConstraints(sampleRow.payload);
    expect(c2).not.toBeNull();
    expect(c2.id).toBe('LOCAL-JSON');
    expect(c2.target_vol_max_pct).toBe(6);
  });

  it('evaluates Strategy Lab metrics against constraints with pass/warn/breach statuses', () => {
    const constraints = extractFisConstraints(sampleRow);
    const xrayData = {
      asset_classes: { 股票资产: 48.5, 债券资产: 45.5, 现金与货币: 6.0 },
    };
    expect(extractEquityPctFromXRay(xrayData)).toBe(48.5);

    const checkRes = evaluateLabAgainstConstraints({
      constraints,
      portfolioMetrics: { volatility: 0.092 },
      diagnostics: { max_drawdown: -0.15 },
      xrayData,
    });
    expect(checkRes.overall).toBe('breach');
    expect(checkRes.checks.find((c) => c.key === 'volatility')?.status).toBe('breach');
    expect(checkRes.checks.find((c) => c.key === 'drawdown')?.status).toBe('warn');
    expect(checkRes.checks.find((c) => c.key === 'equity')?.status).toBe('breach');

    const passRes = evaluateLabAgainstConstraints({
      constraints,
      portfolioMetrics: { volatility: 0.052 },
      diagnostics: { max_drawdown: -0.075 },
      xrayData: { asset_classes: { 股票资产: 30, 债券资产: 70 } },
    });
    expect(passRes.overall).toBe('pass');
  });

  it('maps risk profile to AdvisoryView fields and builds Markdown / CSV exports', () => {
    const mapped = mapRiskProfileToAdvisoryForm(sampleRow);
    expect(mapped.clientName).toBe('陈先生');
    expect(mapped.manualRiskTier).toBe('moderate_conservative');
    expect(mapped.horizonYears).toBe(5);
    expect(mapped.primaryGoal).toBe('income');
    expect(mapped.extraNotes).toContain('72 小时冷静刹车契约');

    const md = buildRiskProfileMarkdown(sampleRow);
    expect(md).toContain('RP-20261130-ABC123');
    expect(md).toContain('预期错配预警');

    const csv = buildRiskProfilesCsv([sampleRow]);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('RP-20261130-ABC123');
  });
});
