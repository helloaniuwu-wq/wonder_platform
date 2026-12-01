import { describe, expect, it } from 'vitest';
import {
  buildRiskProfileMarkdown,
  buildRiskProfileReportContext,
  buildRiskProfilesCsv,
  evaluateLabAgainstConstraints,
  extractEquityPctFromXRay,
  extractFisConstraints,
  mapRiskProfileToAdvisoryForm,
} from './riskConstraints';
import {
  formatQuestionAnswerSheet,
  reconstructProfileEvaluation,
} from './riskProfilerEngine';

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

  it('reconstructs full 3D evaluation and 22-question answer sheet from profile answers', () => {
    const fullRow = {
      ...sampleRow,
      payload: {
        ...sampleRow.payload,
        answers: {
          Q1: 'D',
          Q2: 'C',
          Q3: 'B',
          Q4: 'B',
          Q5: 'A',
          Q6: 'A',
          Q7: 'C',
          Q8: 'D',
          Q9: 'D',
          Q10: 'D',
          Q11: 'D',
          Q12: 'B',
          Q13: 'B',
          Q14: 'C',
          Q15: 'B',
          Q16: 'C',
          Q17: 'C',
          Q18: 'C',
          Q19: 'A',
          Q20: 'C',
          Q21A: ['A', 'B', 'D'],
          Q21B: ['A', 'B', 'E'],
          Q22: 'C',
        },
      },
    };

    const { evaluation, answeredCount, hasFullAnswers } = reconstructProfileEvaluation(fullRow);
    expect(hasFullAnswers).toBe(true);
    expect(answeredCount).toBe(22);
    expect(evaluation.effectiveLevel).toBeGreaterThanOrEqual(1);
    expect(evaluation.warnings.some((w) => w.code === 'TRIANGLE_GREED')).toBe(true);

    const sections = formatQuestionAnswerSheet(fullRow.payload.answers);
    expect(sections).toHaveLength(4);
    const q1 = sections[0].questions.find((q) => q.id === 'Q1');
    expect(q1.chosenKey).toBe('D');
    expect(q1.selectedOption.main).toContain('5–10 年内');
    const q21 = sections[3].questions.find((q) => q.id === 'Q21');
    expect(q21.groups[0].chosenKeys).toEqual(['A', 'B', 'D']);
    expect(q21.groups[1].chosenKeys).toEqual(['A', 'B', 'E']);

    // Fallback when answers are absent
    const fallback = reconstructProfileEvaluation(sampleRow);
    expect(fallback.hasFullAnswers).toBe(false);
    expect(fallback.evaluation.effectiveLevel).toBe(2);
  });

  it('builds unified report context from either raw DB row or extracted constraint and attaches compliance_eval', () => {
    expect(buildRiskProfileReportContext(null)).toBeNull();

    const fromRow = buildRiskProfileReportContext(sampleRow);
    expect(fromRow).not.toBeNull();
    expect(fromRow.id).toBe('RP-20261130-ABC123');
    expect(fromRow.effective_level).toBe(2);
    expect(fromRow.max_equity_pct).toBe(35);
    expect(fromRow.warning_labels).toContain('预期错配预警');

    const extracted = extractFisConstraints(sampleRow);
    const mockEval = {
      overall: 'breach',
      checks: [
        {
          key: 'equity',
          label: '权益暴露上限',
          actualText: '42.0%',
          limitText: '≤ 35%',
          status: 'breach',
        },
        {
          key: 'drawdown',
          label: '历史最大回撤',
          actualText: '-9.0%',
          limitText: '≤ -10%',
          status: 'pass',
        },
      ],
    };
    const fromConstraint = buildRiskProfileReportContext(extracted, mockEval);
    expect(fromConstraint).not.toBeNull();
    expect(fromConstraint.id).toBe('RP-20261130-ABC123');
    expect(fromConstraint.rebalance_pact_label).toContain('冷静');
    expect(fromConstraint.compliance_eval).toEqual(mockEval);
  });
});
