import React, { useMemo, useState, useCallback, useEffect } from 'react';
import {
  AreaChart,
  Area,
  Bar,
  ComposedChart,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  Legend,
  ResponsiveContainer,
  ReferenceLine,
} from 'recharts';
import {
  Sparkles,
  Printer,
  Download,
  Edit3,
  Check,
  UserCheck,
  FileText,
  X,
  ShieldCheck,
  Scale,
  Compass,
  Save,
  RotateCcw,
} from 'lucide-react';
import { authHeaders } from '../utils/auth';
import XRayReportSection from './XRayReportSection';
import { computePortfolioXRay } from '../utils/portfolioXRay';
import { buildRiskProfileReportContext, evaluateLabAgainstConstraints } from '../utils/riskConstraints';
import { buildStructuredLabReport } from '../utils/labReportTemplate';
import AssetCodeBadges from './AssetCodeBadges';

// ── 可编辑文本块（定义在外部，确保焦点与 DOM 稳定性）──────────────────────────
const EditableText = ({ fieldKey, tag = 'p', style, className, children, editMode, editableFields, onBlur }) => {
  const Tag = tag;
  const ref = React.useRef(null);

  React.useEffect(() => {
    if (editMode && ref.current && ref.current.isConnected && document.activeElement !== ref.current) {
      const val = editableFields[fieldKey];
      ref.current.innerText =
        val !== undefined && val !== null
          ? val
          : typeof children === 'string'
            ? children
            : ref.current.innerText || '';
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editMode, fieldKey, editableFields[fieldKey]]);

  if (!editMode) {
    return (
      <Tag style={style} className={className}>
        {editableFields[fieldKey] ?? children}
      </Tag>
    );
  }

  return (
    <Tag
      ref={ref}
      contentEditable
      suppressContentEditableWarning
      onBlur={(e) => onBlur(fieldKey, e)}
      style={{
        ...style,
        outline: '1.5px dashed #9A6F38',
        borderRadius: 4,
        minHeight: '1.2em',
        cursor: 'text',
        background: 'rgba(154, 111, 56, 0.06)',
        padding: '2px 4px',
      }}
      className={className}
    />
  );
};

const GOAL_LABELS = {
  income: '现金流收息',
  preservation: '稳健保值',
  balanced: '平衡增值',
  growth: '长期成长',
  retirement: '退休收入保障',
  education: '子女教育基金',
  legacy: '家族财富传承',
  liquidity: '高流动性储备',
};

const CMA_LABELS = {
  forward_looking: '宏观利率与估值时钟前瞻',
  shrunk: '贝叶斯大类历史收缩',
  ltcma: '长期资本市场假设 (LTCMA)',
  raw: '纯历史样本回归',
};

function ccySym(ccy = 'USD') {
  const u = String(ccy || 'USD').toUpperCase();
  if (u === 'HKD') return 'HK$';
  if (u === 'CNY' || u === 'RMB') return '¥';
  if (u === 'SGD') return 'S$';
  if (u === 'EUR') return '€';
  if (u === 'GBP') return '£';
  return '$';
}

function numFmt(val) {
  if (val === undefined || val === null || isNaN(val)) return '0';
  return Math.round(Number(val)).toLocaleString('zh-CN');
}

function inferSleeve(isin, stats = {}) {
  const ac = `${stats.asset_class || ''} ${stats.name || ''} ${isin}`.toLowerCase();
  if (
    ac.includes('cash') ||
    ac.includes('货币') ||
    ac.includes('现金') ||
    ac.includes('bond') ||
    ac.includes('债') ||
    ac.includes('固收') ||
    ['BIL', 'SGOV', 'SHV', 'CSH2', 'BND', 'AGG', 'TLT', 'IEF', 'SHY', 'HYG', 'LQD'].includes(
      String(isin).toUpperCase()
    )
  ) {
    return { label: '流动性与高息防线', badge: 'bronze' };
  }
  if (
    ac.includes('dividend') ||
    ac.includes('红利') ||
    ac.includes('股息') ||
    ac.includes('income') ||
    ac.includes('收益') ||
    (stats.dividend_yield || 0) >= 0.03
  ) {
    return { label: '生息防御压舱石', badge: 'forest' };
  }
  return { label: '长期复利增长舱', badge: 'forest' };
}

function buildMilestones(chart, mcSettings, clientAge, sym) {
  const years = parseInt(mcSettings.years, 10) || 15;
  const contribEnd = parseInt(mcSettings.contribution_years, 10) || 0;
  const withdrawStart = parseInt(mcSettings.withdrawal_start, 10) || 0;
  const w2 = parseFloat(mcSettings.withdrawal_2) || 0;
  const w2Start = parseInt(mcSettings.withdrawal_start_2, 10) || 0;

  const candidates = [];
  if (w2 > 0 && w2Start > 0 && w2Start <= years) {
    candidates.push({
      year: w2Start,
      label: clientAge ? `第 ${w2Start} 年（${clientAge + w2Start} 岁）` : `第 ${w2Start} 年`,
      note: `专项大额支出（${sym}${numFmt(w2)}）执行后账户结余检验`,
    });
  }
  if ((parseFloat(mcSettings.withdrawal) || 0) > 0 && withdrawStart > 0 && withdrawStart <= years && !candidates.find((c) => c.year === withdrawStart)) {
    candidates.push({
      year: withdrawStart,
      label: clientAge ? `第 ${withdrawStart} 年（${clientAge + withdrawStart} 岁）` : `第 ${withdrawStart} 年`,
      note: '启动常规现金流提取阶段',
    });
  }
  if (contribEnd > 0 && (parseFloat(mcSettings.contribution) || 0) > 0 && contribEnd <= years && !candidates.find((c) => c.year === contribEnd)) {
    candidates.push({
      year: contribEnd,
      label: clientAge ? `第 ${contribEnd} 年（${clientAge + contribEnd} 岁）` : `第 ${contribEnd} 年`,
      note: '定投/追加期圆满完成，进入纯复利期',
    });
  }
  for (const y of [5, 10, 15, 20, 25, 30]) {
    if (y <= years && !candidates.find((c) => c.year === y)) {
      candidates.push({
        year: y,
        label: clientAge ? `第 ${y} 年（${clientAge + y} 岁）` : `第 ${y} 年`,
        note: y <= 10 ? '中期复利稳步成型，防御防线验证' : '跨周期长期复利加速与抗通胀检验',
      });
    }
  }
  if (clientAge) {
    [60, 65, 70, 80].forEach((targetAge) => {
      const yr = targetAge - clientAge;
      if (yr > 0 && yr <= years && !candidates.find((c) => c.year === yr)) {
        candidates.push({
          year: yr,
          label: `${targetAge} 岁（第 ${yr} 年）`,
          note: targetAge === 65 ? '标准退休人生关键切换点' : '长寿现金流可持续性核心节点',
        });
      }
    });
  }
  if (!candidates.find((c) => c.year === years)) {
    candidates.push({
      year: years,
      label: clientAge ? `规划终点（${clientAge + years} 岁）` : `规划终点（第 ${years} 年）`,
      note: '全规划周期期末资产总清算快照',
    });
  }

  const chartMap = {};
  (chart || []).forEach((pt) => {
    chartMap[pt.year] = pt;
  });

  return candidates
    .sort((a, b) => a.year - b.year)
    .slice(0, 8)
    .map((m) => {
      const pt = chartMap[m.year] || {};
      return {
        ...m,
        p10: pt.combined_p10 ?? pt.p10 ?? null,
        p50: pt.combined_p50 ?? pt.p50 ?? null,
        p90: pt.combined_p90 ?? pt.p90 ?? null,
      };
    })
    .filter((m) => m.p50 !== null);
}

const WealthReportContent = ({
  labData,
  labMcSettings,
  labBaseCurrency,
  stressTestData,
  xrayData = null,
  quantFunds = [],
  ilpEnabled,
  ilpConfig,
  insurancePlan,
  insuranceEnabled,
  clientInfo,
  activeRiskConstraint = null,
  reportNarrative = null,
  onNarrativeChange,
  onSaveToScenario,
  activeScenarioId = null,
  activeScenarioName = '',
  scenarioSaving = false,
  onOpenClientInfo,
  onClose,
  onGenerateWord,
  reportLoading,
  onSwitchBrief,
}) => {
  const mcResult = labData.monte_carlo;
  const currency = (labBaseCurrency || labData?.base_currency || 'USD').toUpperCase();
  const sym = ccySym(currency);

  const dd = mcResult.drawdown || { p10: 0, p50: 0, p90: 0 };
  const cdd = mcResult.combined_drawdown || { p10: 0, p50: 0, p90: 0 };

  const ci = useMemo(() => clientInfo || {}, [clientInfo]);
  const clientAge = ci.age ? parseInt(ci.age, 10) : null;
  const clientName = ci.client_name || ci.name || '';
  const clientGoals = Array.isArray(ci.goals) ? ci.goals : [];
  const advisorName = ci.advisor || 'WONDER Atelier 财富顾问团队';
  const extraNotes = ci.extra_notes || '';
  const riskLabelZh = ci.risk_label_zh || '均衡稳健型';
  const riskScore = ci.risk_score;
  const envelope = ci.target_envelope || null;
  const portfolioTitle = ci.basket_title || '多资产全球配置专户方案';

  const mcTargetKey = labData.mc_target_label || (labData.custom_portfolio ? 'custom_portfolio' : 'max_sharpe');
  const mcTargetPortfolio = useMemo(
    () => labData[mcTargetKey] || labData.max_sharpe || {},
    [labData, mcTargetKey]
  );
  const cmaMode = labData.cma_mode || labMcSettings.cma_mode || 'forward_looking';
  const cmaLabel = CMA_LABELS[cmaMode] || cmaMode;

  const inflationDec = (parseFloat(labMcSettings.inflation) || 0) / 100;
  const runYears = parseInt(labMcSettings.years, 10) || 15;
  const capital = parseFloat(labMcSettings.capital) || 0;
  const discountFactor = Math.pow(1 + inflationDec, runYears);

  const lastChartPoint = mcResult.chart[mcResult.chart.length - 1] || {};
  const isCombined = insuranceEnabled && lastChartPoint.combined_p50 !== undefined;
  const p10 = isCombined ? lastChartPoint.combined_p10 : lastChartPoint.p10 || 0;
  const p50 = isCombined ? lastChartPoint.combined_p50 : lastChartPoint.p50 || 0;
  const pureP50 = lastChartPoint.p50 || 0;
  const realP50 = discountFactor > 0 ? p50 / discountFactor : p50;

  const withdrawal1 = parseFloat(labMcSettings.withdrawal) || 0;
  const withdrawal2 = parseFloat(labMcSettings.withdrawal_2) || 0;
  const hasWithdrawal = withdrawal1 > 0 || withdrawal2 > 0;

  const solvencyRate = hasWithdrawal ? mcResult.payment_rate : mcResult.solvency_rate;
  const solvencyPctStr = solvencyRate == null ? '—' : (solvencyRate * 100).toFixed(1);
  const successPctStr = mcResult.success_rate == null ? '—' : (mcResult.success_rate * 100).toFixed(1);

  const insStats = mcResult.insurance_stats || null;
  const insContribP50 = isCombined ? lastChartPoint.combined_p50 - lastChartPoint.p50 : 0;
  const insContribP10 = isCombined ? lastChartPoint.combined_p10 - lastChartPoint.p10 : 0;
  const ddImprovementP10 = isCombined ? Math.abs(dd.p10) - Math.abs(cdd.p10) : 0;
  const totInsWithdrawal = insStats?.total_insurance_withdrawal || 0;
  const withdrawalCovPct = insStats?.withdrawal_coverage_pct || 0;

  const divYieldPct = (mcTargetPortfolio.dividend_yield || 0) * 100;
  const firstYrDiv =
    mcResult.chart.length > 1 && mcResult.chart[1]?.div_generated > 0
      ? mcResult.chart[1].div_generated
      : Math.round((capital * divYieldPct) / 100);
  const divCoverRatio = withdrawal1 > 0 ? Math.min(100, Math.round((firstYrDiv / withdrawal1) * 100)) : 100;

  const maxHistDdPct = Math.abs(labData.portfolio_diagnostics?.max_drawdown ?? dd.p50 ?? 0) * 100;

  const localXRay = useMemo(
    () =>
      computePortfolioXRay({
        holdings: Object.entries(mcTargetPortfolio.allocations || {})
          .filter(([, w]) => Number(w) > 0)
          .map(([isin, weight]) => ({ isin, weight: Number(weight) })),
        quantFunds,
        totalNav: capital,
      }),
    [mcTargetPortfolio, quantFunds, capital]
  );

  const effectiveConstraintForEval = useMemo(() => {
    if (activeRiskConstraint) return activeRiskConstraint;
    const rp = ci.risk_profile;
    if (rp && Number(rp.effective_level) >= 1) {
      return {
        ...rp,
        ips_prefill: { E4_rebalance_pact: rp.rebalance_pact || '' },
      };
    }
    return null;
  }, [activeRiskConstraint, ci.risk_profile]);

  const constraintEval = useMemo(
    () =>
      evaluateLabAgainstConstraints({
        constraints: effectiveConstraintForEval,
        portfolioMetrics: mcTargetPortfolio,
        diagnostics: labData.portfolio_diagnostics,
        xrayData: xrayData || localXRay,
      }),
    [effectiveConstraintForEval, mcTargetPortfolio, labData.portfolio_diagnostics, xrayData, localXRay]
  );

  const riskProfile = useMemo(
    () => buildRiskProfileReportContext(ci.risk_profile || effectiveConstraintForEval, constraintEval),
    [ci.risk_profile, effectiveConstraintForEval, constraintEval]
  );

  const enrichedClientInfo = useMemo(() => {
    if (!riskProfile) return ci;
    return {
      ...ci,
      risk_profile: riskProfile,
    };
  }, [ci, riskProfile]);

  const holdingRows = useMemo(() => {
    const rationaleMap = ci.holdings_rationale || {};
    return Object.entries(mcTargetPortfolio.allocations || {})
      .filter(([, w]) => Number(w) > 0.001)
      .sort((a, b) => Number(b[1]) - Number(a[1]))
      .map(([isin, weight]) => {
        const w = Number(weight);
        const stats = labData.asset_stats?.[isin] || {};
        const sleeve = inferSleeve(isin, stats);
        const defaultRole =
          rationaleMap[isin] ||
          (sleeve.label === '流动性与高息防线'
            ? '锁定当前高确定性无风险/固收票息，缓冲组合波动并保障近期用款'
            : sleeve.label === '生息防御压舱石'
              ? '提供可持续内生股息现金流，减少市场回调期被迫变卖本金需求'
              : '捕捉全球核心生产力与权益复利，对抗长期通胀侵蚀');
        return {
          isin,
          name: stats.name || isin,
          assetClass: stats.asset_class || sleeve.label,
          sleeve,
          weightPct: w * 100,
          amount: capital * w,
          expRetPct: (stats.expected_return || 0) * 100,
          divYieldPct: (stats.dividend_yield || 0) * 100,
          defaultRole,
          isProxy: Boolean(stats.is_proxy),
          proxyBenchmark: stats.proxy_benchmark || null,
        };
      });
  }, [mcTargetPortfolio.allocations, labData.asset_stats, capital, ci.holdings_rationale]);

  const milestones = useMemo(
    () => buildMilestones(mcResult.chart, labMcSettings, clientAge, sym),
    [mcResult.chart, labMcSettings, clientAge, sym]
  );

  // Cashflow schedule summary rows
  const withdrawSchedule = useMemo(() => {
    const start = parseInt(labMcSettings.withdrawal_start, 10) || 1;
    const end = parseInt(labMcSettings.withdrawal_end, 10) || runYears;
    const start2 = parseInt(labMcSettings.withdrawal_start_2, 10) || 1;
    const end2 = parseInt(labMcSettings.withdrawal_end_2, 10) || runYears;
    const insYears = insurancePlan?.years || [];
    if (!hasWithdrawal && !(insuranceEnabled && insYears.length > 0)) return [];

    const rows = [];
    let cum = 0;
    for (let y = 1; y <= runYears; y++) {
      const factor = labMcSettings.withdrawal_inflation ? Math.pow(1 + inflationDec, y - 1) : 1;
      let portDraw = 0;
      if (withdrawal1 > 0 && y >= start && y <= end) portDraw += Math.round(withdrawal1 * factor);
      if (withdrawal2 > 0 && y >= start2 && y <= end2) portDraw += Math.round(withdrawal2 * factor);
      const insAmt = insuranceEnabled && insYears[y - 1] ? Math.round(insYears[y - 1].withdrawal || 0) : 0;
      if (portDraw > 0 || insAmt > 0) {
        cum += portDraw + insAmt;
        const pt = (mcResult.chart || []).find((c) => c.year === y) || {};
        rows.push({
          year: y,
          age: clientAge ? clientAge + y : null,
          portDraw,
          insAmt,
          total: portDraw + insAmt,
          divGenerated: Math.round(pt.div_generated || 0),
          cumulative: cum,
        });
      }
    }
    if (rows.length <= 10) return rows;
    return rows.filter((r, i) => i < 4 || r.year === start2 || (r.year % 5 === 0) || i === rows.length - 1);
  }, [labMcSettings, runYears, inflationDec, insurancePlan, insuranceEnabled, hasWithdrawal, withdrawal1, withdrawal2, mcResult.chart, clientAge]);

  const cfChartData = useMemo(() => {
    const data = [];
    const start1 = parseInt(labMcSettings.withdrawal_start, 10) || 1;
    const end1 = parseInt(labMcSettings.withdrawal_end, 10) || runYears;
    const start2 = parseInt(labMcSettings.withdrawal_start_2, 10) || 1;
    const end2 = parseInt(labMcSettings.withdrawal_end_2, 10) || runYears;
    const cStart = parseInt(labMcSettings.contribution_start, 10) || 1;
    const cEnd = parseInt(labMcSettings.contribution_years, 10) || 0;

    for (let y = 1; y <= runYears; y++) {
      const factor = labMcSettings.withdrawal_inflation ? Math.pow(1 + inflationDec, y - 1) : 1;
      let draw = 0;
      if (withdrawal1 > 0 && y >= start1 && y <= end1) draw += Math.round(withdrawal1 * factor);
      if (withdrawal2 > 0 && y >= start2 && y <= end2) draw += Math.round(withdrawal2 * factor);
      const add = !ilpEnabled && (parseFloat(labMcSettings.contribution) || 0) > 0 && y >= cStart && y <= cEnd
        ? -Math.round(parseFloat(labMcSettings.contribution))
        : 0;
      const pt = (mcResult.chart || []).find((c) => c.year === y) || {};
      const insAmt = insuranceEnabled && insurancePlan?.years?.[y - 1]
        ? Math.round(insurancePlan.years[y - 1].withdrawal || 0)
        : 0;
      data.push({
        name: `Y${y}`,
        组合追加: add,
        组合提取: draw,
        保单提取: insAmt,
        内生分红: Math.round(pt.div_generated || 0),
      });
    }
    return data;
  }, [labMcSettings, runYears, inflationDec, withdrawal1, withdrawal2, ilpEnabled, insuranceEnabled, insurancePlan, mcResult.chart]);

  const availableStress = useMemo(
    () => (Array.isArray(stressTestData?.scenarios) ? stressTestData.scenarios.filter((s) => s.available) : []),
    [stressTestData]
  );

  const structuredTemplate = useMemo(
    () =>
      buildStructuredLabReport({
        labData,
        labMcSettings,
        baseCurrency: currency,
        clientInfo: enrichedClientInfo,
        riskProfile,
        availableStress,
      }),
    [labData, labMcSettings, currency, enrichedClientInfo, riskProfile, availableStress]
  );
  const roleHoldingMap = useMemo(() => {
    const map = {};
    structuredTemplate.roleHoldings.forEach((rh) => {
      map[rh.isin] = rh;
    });
    return map;
  }, [structuredTemplate.roleHoldings]);

  const goalText =
    clientGoals.length > 0
      ? clientGoals.map((g) => GOAL_LABELS[g] || g).join(' · ')
      : '资产稳健保值 · 跨周期风险收益平衡';

  const reportDate = new Date().toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' });

  // ── Inline Editable Narratives & AI Co-Author State ─────────────────────────
  const [editMode, setEditMode] = useState(false);
  const [aiModel, setAiModel] = useState('deepseek-pro');
  const [aiWriting, setAiWriting] = useState(false);
  const [aiElapsed, setAiElapsed] = useState(0);
  const [aiStreamInfo, setAiStreamInfo] = useState(null);
  const [aiError, setAiError] = useState('');
  const [aiUsedLabel, setAiUsedLabel] = useState('');
  const [saveBanner, setSaveBanner] = useState('');
  const [localNarrative, setLocalNarrative] = useState(null);

  const activeNarrative = onNarrativeChange ? reportNarrative : localNarrative;
  const updateNarrative = useCallback(
    (updater) => {
      if (onNarrativeChange) {
        onNarrativeChange((prev) => (typeof updater === 'function' ? updater(prev) : updater));
      } else {
        setLocalNarrative((prev) => (typeof updater === 'function' ? updater(prev) : updater));
      }
    },
    [onNarrativeChange]
  );

  useEffect(() => {
    if (!aiWriting) return undefined;
    const started = Date.now();
    const timer = setInterval(() => {
      setAiElapsed(Math.max(1, Math.floor((Date.now() - started) / 1000)));
    }, 1000);
    return () => clearInterval(timer);
  }, [aiWriting]);

  const riskProfileSummaryClause = riskProfile
    ? `结合三维风险测评问卷（综合预算 L${riskProfile.effective_level}${riskProfile.ips_b3_tier ? `·${riskProfile.ips_b3_tier}` : ''}，能力 ${riskProfile.capacity_score} 分 × 心理 ${riskProfile.tolerance_score} 分${riskProfile.archetype ? `，「${riskProfile.archetype}」` : ''}），权益仓位严格校准于 ≤${riskProfile.max_equity_pct}% 约束内。`
    : '';

  const defaultExecSummary = `${clientName ? `尊敬的${clientName}：` : ''}围绕您设定的核心目标「${goalText}」与「${riskLabelZh}」风险预算，本建议书构建了初始规模 ${sym}${numFmt(capital)}（${currency}）的跨周期配置方案。${riskProfileSummaryClause}${extraNotes ? `针对您特别提及的诉求（${extraNotes}），组合在流动性层级与权益风险暴露上均作了专项久期校准。` : ''}在 ${runYears} 年前瞻蒙特卡洛压力测试中，${hasWithdrawal ? '全程足额支付率' : '方案长期稳健运行率'}达 ${solvencyPctStr}%，期末中性预期净值达 ${sym}${numFmt(p50)}（折合今日购买力约 ${sym}${numFmt(realP50)}）。`;

  const defaultMacroStrategy = structuredTemplate.narratives.macro_and_strategy;

  const defaultCashflowSolvency = hasWithdrawal
    ? `组合年化参考派息率达 ${divYieldPct.toFixed(2)}%，首年预计自动生成内生股息与票息现金流约 ${sym}${numFmt(firstYrDiv)}${withdrawal1 > 0 ? `（约可自然覆盖当期常规提领需求 ${divCoverRatio}%）` : ''}。${withdrawal2 > 0 ? `针对第 ${labMcSettings.withdrawal_start_2} 年预设的 ${sym}${numFmt(withdrawal2)} 专项大额支出，高息流动性底仓可提前隔离市场波动风险，杜绝熊市折价卖股。` : ''}`
    : `组合首年预计产生内生派息约 ${sym}${numFmt(firstYrDiv)}（参考派息率 ${divYieldPct.toFixed(2)}%）。在积累阶段，全部派息将自动触发分红再投资（DRIP），持续积累低成本份额、加速长期复利滚雪球。`;

  const defaultRiskCommentary = structuredTemplate.narratives.risk_and_stress_commentary;

  const defaultAboutUs = `本《专属资产配置建议书 (IPS)》由 ${advisorName} 依托 WONDER Atelier 买方量化研究引擎编制。我们致力于以机构级风控标准与透明买方视角，协助家庭穿越宏观利率周期与市场波动。`;
  const defaultAboutService =
    '投资组合交付仅是长期陪伴的起点。我们将持续为您跟踪持仓权重漂移（±5% 阈值触发提醒）、底仓派息覆盖率与宏观估值分位数切换，并每半年度出具深度检视复盘。';

  const editableFields = useMemo(() => {
    const nar = activeNarrative && typeof activeNarrative === 'object' ? activeNarrative : {};
    const fields = {
      executive_summary: nar.executive_summary || defaultExecSummary,
      macro_and_strategy: nar.macro_and_strategy || defaultMacroStrategy,
      cashflow_and_solvency: nar.cashflow_and_solvency || defaultCashflowSolvency,
      risk_and_stress_commentary: nar.risk_and_stress_commentary || defaultRiskCommentary,
      aboutUs: nar.aboutUs || defaultAboutUs,
      aboutService: nar.aboutService || defaultAboutService,
    };
    if (nar.holdings_commentary && typeof nar.holdings_commentary === 'object') {
      Object.entries(nar.holdings_commentary).forEach(([k, v]) => {
        if (typeof v === 'string' && v.trim()) {
          fields[`role_${k}`] = v.trim();
        }
      });
    }
    Object.entries(nar).forEach(([k, v]) => {
      if (k.startsWith('role_') && typeof v === 'string' && v.trim()) {
        fields[k] = v.trim();
      }
    });
    return fields;
  }, [
    activeNarrative,
    defaultExecSummary,
    defaultMacroStrategy,
    defaultCashflowSolvency,
    defaultRiskCommentary,
    defaultAboutUs,
    defaultAboutService,
  ]);

  const handleFieldBlur = useCallback(
    (fieldKey, e) => {
      const text = e.currentTarget.innerText;
      updateNarrative((prev) => {
        const base = prev && typeof prev === 'object' ? { ...prev } : {};
        if (fieldKey.startsWith('role_')) {
          const isin = fieldKey.slice(5);
          base.holdings_commentary = { ...(base.holdings_commentary || {}), [isin]: text };
          base[fieldKey] = text;
        } else {
          base[fieldKey] = text;
        }
        base.updated_at = new Date().toISOString();
        return base;
      });
    },
    [updateNarrative]
  );

  const editProps = { editMode, editableFields, onBlur: handleFieldBlur };

  const scrollToSection = useCallback((secId) => {
    const el = document.getElementById(secId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, []);

  const hasAiNarrative = Boolean(
    activeNarrative &&
      (activeNarrative.model_used ||
        activeNarrative.provider ||
        activeNarrative.executive_summary ||
        activeNarrative.macro_and_strategy)
  );

  const handleAiCoAuthor = async () => {
    setAiElapsed(0);
    setAiStreamInfo({ stage: 'connecting', model: aiModel, reasoning_chars: 0, content_chars: 0 });
    setAiWriting(true);
    setAiError('');
    setSaveBanner('');

    const requestNarrative = async (useStream) => {
      const res = await fetch('/api/lab/report-narrative', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({
          model: aiModel,
          stream: useStream,
          lab_result: labData,
          client_info: enrichedClientInfo || {},
          stress_test: stressTestData || null,
          base_currency: currency,
          mc_settings: {
            ...labMcSettings,
            inflation_pct: Number(labMcSettings.inflation),
          },
        }),
      });

      const ctype = (res.headers.get('content-type') || '').toLowerCase();
      if (useStream && res.ok && ctype.includes('text/event-stream') && res.body?.getReader) {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let finalJson = null;

        const processBlock = (block) => {
          if (!block.trim()) return;
          let eventName = 'message';
          const dataLines = [];
          for (const line of block.split(/\r?\n/)) {
            if (line.startsWith('event:')) eventName = line.slice(6).trim();
            else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
          }
          if (dataLines.length === 0) return;
          let parsed = null;
          try {
            parsed = JSON.parse(dataLines.join('\n'));
          } catch {
            return;
          }
          if (eventName === 'progress') {
            setAiStreamInfo(parsed);
          } else if (eventName === 'result') {
            finalJson = parsed;
          } else if (eventName === 'error') {
            const appErr = new Error(parsed?.detail || 'AI 撰写失败');
            appErr.isAppError = true;
            throw appErr;
          }
        };

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const parts = buffer.split(/\r?\n\r?\n/);
          buffer = parts.pop() ?? '';
          for (const part of parts) processBlock(part);
        }
        if (buffer.trim()) processBlock(buffer);
        if (!finalJson) throw new Error('流式连接结束但未返回完整叙事');
        return finalJson;
      }

      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const httpErr = new Error(json.detail || json.error || `HTTP ${res.status}`);
        httpErr.isAppError = true;
        throw httpErr;
      }
      return json;
    };

    try {
      let json = null;
      try {
        json = await requestNarrative(true);
      } catch (streamErr) {
        if (streamErr?.isAppError) throw streamErr;
        json = await requestNarrative(false);
      }

      const cleanHoldings = {};
      if (json.holdings_commentary && typeof json.holdings_commentary === 'object') {
        Object.entries(json.holdings_commentary).forEach(([k, v]) => {
          if (typeof v === 'string' && v.trim()) {
            cleanHoldings[k] = v.trim();
          }
        });
      }

      const nextNarrative = {
        ...(activeNarrative && typeof activeNarrative === 'object' ? activeNarrative : {}),
        executive_summary: json.executive_summary || defaultExecSummary,
        macro_and_strategy: json.macro_and_strategy || defaultMacroStrategy,
        cashflow_and_solvency: json.cashflow_and_solvency || defaultCashflowSolvency,
        risk_and_stress_commentary: json.risk_and_stress_commentary || defaultRiskCommentary,
        holdings_commentary: cleanHoldings,
        model_used: json.model_used || aiModel,
        provider: json.provider || 'llm',
        fallback_reason: json.fallback_reason || null,
        route_warning: json.route_warning || null,
        updated_at: new Date().toISOString(),
      };
      Object.entries(cleanHoldings).forEach(([k, v]) => {
        nextNarrative[`role_${k}`] = v;
      });

      updateNarrative(nextNarrative);
      setAiUsedLabel(`${json.model_used || aiModel}`);

      if (activeScenarioId != null && onSaveToScenario) {
        const saveRes = await onSaveToScenario(nextNarrative, { silent: true });
        if (saveRes?.saved) {
          setSaveBanner(`✓ 已自动保存至方案「${saveRes.scenarioName || activeScenarioName || '当前方案'}」`);
        }
      }
    } catch (err) {
      setAiError(err.message || 'AI 撰写失败，请检查模型配置或稍后重试');
    } finally {
      setAiWriting(false);
      setAiStreamInfo(null);
    }
  };

  const handleSaveReportClick = async () => {
    if (!onSaveToScenario) return;
    const res = await onSaveToScenario(activeNarrative || buildWordPayloadFromEdits(), { silent: false });
    if (res?.saved) {
      setSaveBanner(`✓ 已保存至方案「${res.scenarioName || activeScenarioName || '当前方案'}」`);
      setTimeout(() => setSaveBanner(''), 3200);
    }
  };

  const buildWordPayloadFromEdits = () => {
    const holdings_commentary = {};
    holdingRows.forEach((h) => {
      holdings_commentary[h.isin] = editableFields[`role_${h.isin}`] || h.defaultRole;
    });
    return {
      executive_summary: editableFields.executive_summary,
      macro_and_strategy: editableFields.macro_and_strategy,
      cashflow_and_solvency: editableFields.cashflow_and_solvency,
      risk_and_stress_commentary: editableFields.risk_and_stress_commentary,
      holdings_commentary,
    };
  };

  return (
    <div className="wealth-report-overlay">
      <div className="wealth-report-container" onClick={(e) => e.stopPropagation()}>
        {/* ── 控制工具栏（打印时自动隐藏）──────────────────────────────────── */}
        <div
          className="wealth-report-controls no-print"
          style={{
            background: '#1C1B19',
            border: '1px solid #35322D',
            borderRadius: '8px',
            padding: '12px 16px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px',
            flexWrap: 'wrap',
          }}
        >
          {/* 左：模式与客户档案 */}
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#D4B07A', padding: '5px 10px', borderRadius: '4px', background: 'rgba(154,111,56,0.16)', border: '1px solid rgba(154,111,56,0.4)' }}>
              <FileText size={13} style={{ verticalAlign: '-2px', marginRight: '4px' }} />
              完整投顾建议书 (IPS)
            </span>
            {onSwitchBrief && (
              <button
                type="button"
                onClick={onSwitchBrief}
                style={{ background: 'rgba(255,255,255,0.06)', color: '#E7E4DC', border: '1px solid #3D3A34', padding: '6px 12px', borderRadius: '5px', cursor: 'pointer', fontSize: '0.78rem', fontWeight: 600 }}
              >
                切换高管简报版 (2页)
              </button>
            )}
            {onOpenClientInfo && (
              <button
                type="button"
                onClick={onOpenClientInfo}
                style={{
                  background: riskProfile ? 'rgba(30,77,59,0.55)' : 'rgba(255,255,255,0.06)',
                  color: riskProfile ? '#A7F3D0' : '#E7E4DC',
                  border: `1px solid ${riskProfile ? '#2B6A52' : '#3D3A34'}`,
                  padding: '6px 12px',
                  borderRadius: '5px',
                  cursor: 'pointer',
                  fontSize: '0.78rem',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                }}
                title={riskProfile ? `已关联三维风测问卷 L${riskProfile.effective_level}（点击可更换或补充客户诉求）` : '设置客户档案并关联三维风险问卷'}
              >
                <UserCheck size={13} />
                {riskProfile ? `客户与风测档案 (L${riskProfile.effective_level})` : '客户与诉求设置'}
              </button>
            )}
          </div>

          {/* 中：AI 模型撰写栏 */}
          <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
            <select
              value={aiModel}
              onChange={(e) => setAiModel(e.target.value)}
              style={{
                background: '#272521',
                color: '#F5F2EA',
                border: '1px solid #44403A',
                borderRadius: '5px',
                padding: '5px 8px',
                fontSize: '0.76rem',
              }}
            >
              <option value="deepseek-pro">DeepSeek V4 Pro (默认极速旗舰)</option>
              <option value="deepseek-pro-thinking">DeepSeek V4 Pro 思考链 (深度推理)</option>
              <option value="claude-sonnet">Claude Sonnet 5.5 (私行级文风)</option>
              <option value="gemini-pro">Gemini 4 Carbon / Pro (宏观旗舰)</option>
              <option value="gemini-deep">Gemini 3.8 Flash (宏观高性价比)</option>
              <option value="qwen-deep">Qwen 3.7 Plus (中文金融/投连险)</option>
              <option value="deepseek-flash">DeepSeek V4.1 Flash (极速省成本)</option>
            </select>
            <button
              type="button"
              onClick={handleAiCoAuthor}
              disabled={aiWriting}
              style={{
                background: '#9A6F38',
                color: '#FFFFFF',
                border: 'none',
                borderRadius: '5px',
                padding: '6px 12px',
                cursor: aiWriting ? 'wait' : 'pointer',
                fontSize: '0.78rem',
                fontWeight: 700,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
              }}
            >
              <Sparkles size={13} />
              {aiWriting ? 'AI 深度撰写中...' : 'AI 撰写定制叙事'}
            </button>
            {(aiUsedLabel || activeNarrative?.model_used) && (
              <span style={{ fontSize: '0.7rem', color: '#86EFAC', fontFamily: 'var(--font-mono)' }}>
                ✓ {aiUsedLabel || activeNarrative.model_used}
              </span>
            )}
          </div>

          {/* 右：编辑 / 保存 / PDF / Word / 关闭 */}
          <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => setEditMode((m) => !m)}
              style={{
                background: editMode ? 'rgba(154,111,56,0.28)' : 'rgba(255,255,255,0.06)',
                color: editMode ? '#FCD34D' : '#D6D3CD',
                border: `1px solid ${editMode ? '#9A6F38' : '#3D3A34'}`,
                padding: '6px 11px',
                borderRadius: '5px',
                cursor: 'pointer',
                fontSize: '0.78rem',
                fontWeight: 600,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
              }}
            >
              {editMode ? <><Check size={13} /> 完成编辑</> : <><Edit3 size={13} /> 编辑文案</>}
            </button>
            {onSaveToScenario && (
              <button
                type="button"
                onClick={handleSaveReportClick}
                disabled={scenarioSaving}
                style={{
                  background: saveBanner ? '#166534' : 'rgba(154,111,56,0.2)',
                  color: saveBanner ? '#DCFCE7' : '#FCD34D',
                  border: `1px solid ${saveBanner ? '#22C55E' : '#9A6F38'}`,
                  padding: '6px 11px',
                  borderRadius: '5px',
                  cursor: scenarioSaving ? 'wait' : 'pointer',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                }}
                title={activeScenarioId != null ? `保存定制文案到当前方案「${activeScenarioName}」` : '保存为策略方案以保留定制文案'}
              >
                <Save size={13} /> {scenarioSaving ? '保存中...' : saveBanner ? '已保存' : '保存报告'}
              </button>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              style={{
                background: '#1E4D3B',
                color: '#FAF8F3',
                border: '1px solid #2B6A52',
                padding: '6px 13px',
                borderRadius: '5px',
                cursor: 'pointer',
                fontWeight: 700,
                fontSize: '0.78rem',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
              }}
            >
              <Printer size={13} /> 导出 PDF / 打印
            </button>
            {onGenerateWord && (
              <button
                type="button"
                onClick={() => onGenerateWord(buildWordPayloadFromEdits(), aiModel, enrichedClientInfo)}
                disabled={reportLoading}
                style={{
                  background: '#28547A',
                  color: '#FFFFFF',
                  border: '1px solid #356B9A',
                  padding: '6px 13px',
                  borderRadius: '5px',
                  cursor: reportLoading ? 'wait' : 'pointer',
                  fontWeight: 700,
                  fontSize: '0.78rem',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                }}
              >
                <Download size={13} /> {reportLoading ? '生成中...' : '下载 Word (.docx)'}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              style={{
                background: 'transparent',
                color: '#A8A29E',
                border: '1px solid #3D3A34',
                padding: '6px 10px',
                borderRadius: '5px',
                cursor: 'pointer',
                fontSize: '0.78rem',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
              }}
            >
              <X size={14} /> 返回
            </button>
          </div>
        </div>

        {aiError && (
          <div className="no-print" style={{ background: '#7F1D1D', color: '#FECACA', padding: '8px 14px', borderRadius: '6px', fontSize: '0.8rem' }}>
            {aiError}
          </div>
        )}
        {aiWriting && (
          <div
            className="no-print"
            style={{
              background: 'rgba(154,111,56,0.16)',
              border: '1px solid #9A6F38',
              borderRadius: '6px',
              padding: '9px 14px',
              color: '#FDE68A',
              fontSize: '0.8rem',
              lineHeight: 1.5,
            }}
          >
            ✨ AI 正在结合客户画像与蒙特卡洛数据撰写专属叙事（模型：<span style={{ fontFamily: 'var(--font-mono)' }}>{aiStreamInfo?.model || aiModel}</span> · 已用时 {aiElapsed}s
            {aiStreamInfo?.reasoning_chars > 0 ? ` · 思考 ${aiStreamInfo.reasoning_chars} 字` : ''}
            {aiStreamInfo?.content_chars > 0 ? ` · 正文 ${aiStreamInfo.content_chars} 字` : ''}
            ）… 完成后将自动写入下方：<strong>01 执行摘要</strong>、<strong>02 宏观研判与持仓选基逻辑</strong>、<strong>03 现金流解析</strong>、<strong>05 压力测试与风控点评</strong>。
          </div>
        )}
        {saveBanner && (
          <div
            className="no-print"
            style={{
              background: 'rgba(22,101,52,0.22)',
              border: '1px solid #22C55E',
              borderRadius: '6px',
              padding: '7px 14px',
              color: '#BBF7D0',
              fontSize: '0.8rem',
            }}
          >
            {saveBanner}
          </div>
        )}
        {!aiWriting && hasAiNarrative && (
          <div
            className="no-print"
            style={{
              background: '#1E1D1A',
              border: '1px solid rgba(154,111,56,0.5)',
              borderRadius: '8px',
              padding: '10px 14px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '10px',
              flexWrap: 'wrap',
              color: '#F5F2EA',
              fontSize: '0.78rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <span style={{ color: '#E8C58E', fontWeight: 700 }}>
                ✦ AI 核心叙事已写入建议书正文（模型：{activeNarrative?.model_used || aiUsedLabel || '已定制'}
                {activeNarrative?.provider === 'deepseek'
                  ? ' · DeepSeek 官方'
                  : activeNarrative?.provider === 'openrouter'
                    ? ' · OpenRouter'
                    : ''}
                ）
              </span>
              {activeNarrative?.route_warning && (
                <span style={{ color: '#FBBF24', fontSize: '0.74rem' }}>
                  （{activeNarrative.route_warning}）
                </span>
              )}
              {activeNarrative?.provider === 'fallback_rule' && (
                <span style={{ color: '#FBBF24', fontSize: '0.74rem' }}>
                  （已回退至量化规则模板：{activeNarrative?.fallback_reason || '未检测到可用大模型 API 密钥'}）
                </span>
              )}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
              {[
                { id: 'ips-sec-01', label: '01 执行摘要' },
                { id: 'ips-sec-02', label: '02 宏观与选基逻辑' },
                { id: 'ips-sec-03', label: '03 派息与现金流' },
                { id: 'ips-sec-05', label: '05 压力测试点评' },
              ].map((nav) => (
                <button
                  key={nav.id}
                  type="button"
                  onClick={() => scrollToSection(nav.id)}
                  style={{
                    background: 'rgba(154,111,56,0.22)',
                    color: '#FDE68A',
                    border: '1px solid rgba(154,111,56,0.45)',
                    borderRadius: '4px',
                    padding: '3px 9px',
                    cursor: 'pointer',
                    fontSize: '0.74rem',
                    fontWeight: 600,
                  }}
                >
                  {nav.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  updateNarrative(null);
                  setAiUsedLabel('');
                  setSaveBanner('');
                }}
                style={{
                  background: 'transparent',
                  color: '#A8A29E',
                  border: '1px solid #3D3A34',
                  borderRadius: '4px',
                  padding: '3px 8px',
                  cursor: 'pointer',
                  fontSize: '0.73rem',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                }}
                title="清空 AI 定制覆盖，恢复默认计算模板"
              >
                <RotateCcw size={12} /> 恢复默认模板
              </button>
            </div>
          </div>
        )}
        {editMode && (
          <div className="no-print" style={{ background: 'rgba(154,111,56,0.18)', border: '1px solid #9A6F38', borderRadius: '6px', padding: '8px 14px', color: '#FDE68A', fontSize: '0.8rem' }}>
            已开启文案微调：虚线框内文字均可直接点击修改，修改完成后会同步保留在 PDF 打印与 Word 导出文件内。
          </div>
        )}

        {/* ══ 私人银行建议书纸面正文 ══════════════════════════════════════════ */}
        <div className="wealth-report-content ips-paper" id="printable-report">
          {/* ── 封面刊头 & 摘要 KPI ── */}
          <header className="ips-masthead ips-block-keep">
            <div className="ips-brand-overline">WONDER ATELIER · PRIVATE WEALTH INVESTMENT POLICY STATEMENT</div>
            <h1 className="ips-title">
              {clientName ? `${clientName} · 专属资产配置与长期财富规划建议书` : '专属多资产配置与长期财富规划建议书'}
            </h1>
            <div style={{ fontSize: '0.88rem', color: '#57534E' }}>
              {portfolioTitle} · 基于 {runYears} 年期前瞻蒙特卡洛 2,000 次路径及历史极端危机压力回测
              {isCombined ? ' · 投资组合 + 确定性保险底座双核协同' : ''}
            </div>

            <div className="ips-meta-grid">
              <div>
                <span>委托客户：</span>
                <strong>{clientName || '贵宾客户'}{clientAge ? ` (${clientAge}岁)` : ''}</strong>
              </div>
              <div>
                <span>风险预算：</span>
                <strong>{riskLabelZh}{riskScore != null ? ` (${riskScore}/100)` : ''}</strong>
              </div>
              <div>
                <span>初始本金：</span>
                <strong className="ips-mono">{sym}{numFmt(capital)} ({currency})</strong>
              </div>
              <div>
                <span>基准模型：</span>
                <strong>{cmaLabel}</strong>
              </div>
              <div>
                <span>编制顾问：</span>
                <strong>{advisorName}</strong>
              </div>
              <div>
                <span>签发日期：</span>
                <strong className="ips-mono">{reportDate}</strong>
              </div>
            </div>

            <div className="ips-kpi-grid">
              <div className="ips-kpi-card">
                <div className="ips-kpi-label">{hasWithdrawal ? '全程足额支付率' : '方案长期稳健运行率'}</div>
                <div className="ips-kpi-value" style={{ color: solvencyRate >= 0.85 ? '#1E4D3B' : '#9A5B13' }}>
                  {solvencyPctStr}%
                </div>
                <div className="ips-kpi-sub">
                  {hasWithdrawal ? `里程碑达标率 ${successPctStr}%` : `${runYears} 年期模拟不断流检验`}
                </div>
              </div>
              <div className="ips-kpi-card bronze">
                <div className="ips-kpi-label">预期年化回报 / 派息率</div>
                <div className="ips-kpi-value" style={{ color: '#9A6F38' }}>
                  {((mcTargetPortfolio.expected_return || 0) * 100).toFixed(1)}%
                </div>
                <div className="ips-kpi-sub">
                  参考股息率 {divYieldPct.toFixed(2)}% · 夏普 {(mcTargetPortfolio.sharpe_ratio || 0).toFixed(2)}
                </div>
              </div>
              <div className="ips-kpi-card slate">
                <div className="ips-kpi-label">{runYears} 年中性净值 (P50)</div>
                <div className="ips-kpi-value" style={{ color: '#28547A' }}>
                  {sym}{numFmt(p50)}
                </div>
                <div className="ips-kpi-sub">
                  今日真实购买力 ≈ {sym}{numFmt(realP50)}
                </div>
              </div>
              <div className="ips-kpi-card risk">
                <div className="ips-kpi-label">极端逆风底线 (P10)</div>
                <div className="ips-kpi-value" style={{ color: '#991B1B' }}>
                  {sym}{numFmt(p10)}
                </div>
                <div className="ips-kpi-sub">
                  历史最大回撤 -{maxHistDdPct.toFixed(1)}% · 波动率 {((mcTargetPortfolio.volatility || 0) * 100).toFixed(1)}%
                </div>
              </div>
            </div>
          </header>

          {/* ══ 第一章：客户画像、特殊诉求与执行摘要 ══ */}
          <section className="ips-chapter" id="ips-sec-01">
            <div className="ips-chapter-header">
              <span className="ips-chapter-num">01</span>
              <h2 className="ips-chapter-title">客户财务画像、核心诉求与执行摘要</h2>
              {hasAiNarrative && (
                <span
                  className="no-print"
                  style={{
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    color: '#9A6F38',
                    background: 'rgba(154,111,56,0.12)',
                    border: '1px solid rgba(154,111,56,0.35)',
                    borderRadius: '999px',
                    padding: '2px 8px',
                    marginLeft: '8px',
                  }}
                >
                  ✦ AI 定制叙事
                </span>
              )}
              <span className="ips-chapter-en">CLIENT MANDATE &amp; SUMMARY</span>
            </div>

            <div className="ips-callout forest">
              <EditableText fieldKey="executive_summary" className="ips-prose" style={{ margin: 0 }} {...editProps}>
                {defaultExecSummary}
              </EditableText>
            </div>

            {/* 🧾 30 秒核心体感账本 */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '10px', marginBottom: '12px' }}>
              <div style={{ background: '#FAF8F3', border: '1px solid #DFDBD2', borderLeft: '3px solid #1E4D3B', borderRadius: '4px', padding: '9px 12px' }}>
                <div style={{ fontSize: '0.68rem', color: '#57534E', fontWeight: 700 }}>体感预期 · 真实购买力</div>
                <div className="ips-mono" style={{ fontSize: '1.05rem', fontWeight: 700, color: '#1E4D3B', marginTop: '2px' }}>
                  {sym}{numFmt(structuredTemplate.feelLedger.realP50)}
                </div>
                <div style={{ fontSize: '0.68rem', color: '#78736A' }}>
                  名义终值 {sym}{numFmt(structuredTemplate.feelLedger.p50)} · IRR {structuredTemplate.feelLedger.irrP50Pct}%
                </div>
              </div>
              <div style={{ background: '#FAF8F3', border: '1px solid #DFDBD2', borderLeft: '3px solid #991B1B', borderRadius: '4px', padding: '9px 12px' }}>
                <div style={{ fontSize: '0.68rem', color: '#991B1B', fontWeight: 700 }}>盘中峰值回撤心理预算</div>
                <div className="ips-mono" style={{ fontSize: '1.05rem', fontWeight: 700, color: '#991B1B', marginTop: '2px' }}>
                  -{structuredTemplate.feelLedger.intradayDdP50Pct}% ({sym}{numFmt(structuredTemplate.feelLedger.intradayDdAmount)})
                </div>
                <div style={{ fontSize: '0.68rem', color: '#78736A' }}>
                  极端 10% 情景盘中回撤 -{structuredTemplate.feelLedger.intradayDdP10Pct}%
                </div>
              </div>
              <div style={{ background: '#FAF8F3', border: '1px solid #DFDBD2', borderLeft: '3px solid #9A6F38', borderRadius: '4px', padding: '9px 12px' }}>
                <div style={{ fontSize: '0.68rem', color: '#9A6F38', fontWeight: 700 }}>纪律再平衡 vs 死拿增益</div>
                <div className="ips-mono" style={{ fontSize: '1.05rem', fontWeight: 700, color: '#9A6F38', marginTop: '2px' }}>
                  {structuredTemplate.feelLedger.rebalanceGain >= 0 ? '+' : ''}{sym}{numFmt(structuredTemplate.feelLedger.rebalanceGain)}
                </div>
                <div style={{ fontSize: '0.68rem', color: '#78736A' }}>
                  年化波动收割约 {structuredTemplate.feelLedger.rebalanceBps >= 0 ? '+' : ''}{structuredTemplate.feelLedger.rebalanceBps} bps
                </div>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '12px' }}>
              <div style={{ background: '#FFFFFF', border: '1px solid #DFDBD2', borderRadius: '4px', padding: '12px 14px' }}>
                <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#1E4D3B', marginBottom: '6px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Scale size={14} /> 目标约束与风险容忍预算
                </div>
                <div style={{ fontSize: '0.82rem', color: '#57534E', lineHeight: 1.7 }}>
                  <div>核心财务诉求：<strong style={{ color: '#141413' }}>{goalText}</strong></div>
                  <div>年度通胀假定：<strong className="ips-mono" style={{ color: '#141413' }}>{labMcSettings.inflation}%</strong></div>
                  {envelope && (
                    <div style={{ marginTop: '4px' }}>
                      建议战略中枢：权益 <strong className="ips-mono">{envelope.target_equity_pct}%</strong> / 固收 <strong className="ips-mono">{envelope.target_bond_pct}%</strong> / 另类多元 <strong className="ips-mono">{envelope.target_other_pct}%</strong>
                    </div>
                  )}
                </div>
              </div>

              <div style={{ background: '#FFFFFF', border: '1px solid #DFDBD2', borderRadius: '4px', padding: '12px 14px' }}>
                <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#9A6F38', marginBottom: '6px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <ShieldCheck size={14} /> 客户特定情况与刚性约束响应
                </div>
                <div style={{ fontSize: '0.82rem', color: '#292524', lineHeight: 1.68 }}>
                  {extraNotes ? (
                    <>{extraNotes}</>
                  ) : (
                    <>当前按标准「{riskLabelZh}」与「{runYears}年期」参数执行；若涉及未来大额刚性支出、海外税务身份或存量保单隔离需求，可通过工具栏补充诉求后重新生成叙事。</>
                  )}
                </div>
              </div>
            </div>

            {riskProfile && (
              <div
                className="ips-block-keep"
                style={{
                  marginTop: '12px',
                  background: '#FFFFFF',
                  border: '1px solid #D5CFC3',
                  borderLeft: '3px solid #1E4D3B',
                  borderRadius: '4px',
                  padding: '12px 14px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '8px' }}>
                  <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#1E4D3B', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <ShieldCheck size={15} />
                    客户三维风险测评问卷画像与红线合规核验
                    {riskProfile.id ? ` (${riskProfile.id})` : ''}
                  </div>
                  <span style={{ fontSize: '0.72rem', fontFamily: 'var(--font-mono)', fontWeight: 700, color: '#9A6F38', background: 'rgba(154,111,56,0.1)', border: '1px solid rgba(154,111,56,0.3)', borderRadius: '4px', padding: '2px 8px' }}>
                    有效预算 L{riskProfile.effective_level} · {riskProfile.effective_label}
                    {riskProfile.archetype ? ` · ${riskProfile.archetype}` : ''}
                  </span>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '8px', fontSize: '0.79rem', color: '#292524', lineHeight: 1.6 }}>
                  <div>
                    <strong>三维分离评估：</strong>
                    客观承受力 L{riskProfile.capacity_level} ({riskProfile.capacity_score} 分) × 心理容忍度 L{riskProfile.tolerance_level} ({riskProfile.tolerance_score} 分)
                  </div>
                  <div>
                    <strong>心理防线与耐受：</strong>
                    失眠回撤线 <span className="ips-mono">-{riskProfile.insomnia_drawdown_pct}%</span> · 水下耐受 <span className="ips-mono">{riskProfile.underwater_tolerance_months}</span> 个月
                  </div>
                  <div>
                    <strong>约束边界：</strong>
                    权益上限 <span className="ips-mono">≤{riskProfile.max_equity_pct}%</span> · 波动区间 <span className="ips-mono">{riskProfile.target_vol_min_pct}–{riskProfile.target_vol_max_pct}%</span>
                  </div>
                  <div>
                    <strong>事前行为契约：</strong>
                    {riskProfile.rebalance_pact_label || '纪律化半年度检视与再平衡'}
                  </div>
                </div>

                {riskProfile.compliance_eval?.checks?.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '10px', paddingTop: '8px', borderTop: '1px dashed #DFDBD2' }}>
                    {riskProfile.compliance_eval.checks.map((chk) => {
                      const badgeColor = chk.status === 'pass' ? '#166534' : chk.status === 'warn' ? '#9A5B13' : '#991B1B';
                      const badgeBg = chk.status === 'pass' ? 'rgba(22,101,52,0.08)' : chk.status === 'warn' ? 'rgba(154,91,19,0.08)' : 'rgba(153,27,27,0.08)';
                      const statusText = chk.status === 'pass' ? '符合预算' : chk.status === 'warn' ? '临界提醒' : '超出约束';
                      return (
                        <span
                          key={chk.key}
                          style={{
                            fontSize: '0.73rem',
                            padding: '3px 9px',
                            borderRadius: '4px',
                            background: badgeBg,
                            border: `1px solid ${badgeColor}`,
                            color: badgeColor,
                          }}
                        >
                          <strong>{chk.label}：</strong>
                          <span className="ips-mono" style={{ fontWeight: 700 }}>{chk.actualText}</span>
                          {' '}（红线 {chk.limitText} · {statusText}）
                        </span>
                      );
                    })}
                  </div>
                )}

                {riskProfile.warning_labels?.length > 0 && (
                  <div style={{ marginTop: '6px', fontSize: '0.75rem', color: '#78736A' }}>
                    <strong>问卷行为关注点：</strong>{riskProfile.warning_labels.join('、')}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* ══ 第二章：宏观时钟研判与首期建仓架构 ══ */}
          <section className="ips-chapter" id="ips-sec-02">
            <div className="ips-chapter-header">
              <span className="ips-chapter-num">02</span>
              <h2 className="ips-chapter-title">宏观时钟研判与首期建仓配置方案</h2>
              {hasAiNarrative && (
                <span
                  className="no-print"
                  style={{
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    color: '#9A6F38',
                    background: 'rgba(154,111,56,0.12)',
                    border: '1px solid rgba(154,111,56,0.35)',
                    borderRadius: '999px',
                    padding: '2px 8px',
                    marginLeft: '8px',
                  }}
                >
                  ✦ AI 定制叙事
                </span>
              )}
              <span className="ips-chapter-en">MACRO REGIME &amp; PORTFOLIO ARCHITECTURE</span>
            </div>

            <EditableText fieldKey="macro_and_strategy" className="ips-prose" {...editProps}>
              {defaultMacroStrategy}
            </EditableText>

            <div style={{ overflowX: 'auto' }}>
              <table className="ips-table">
                <thead>
                  <tr>
                    <th style={{ width: '86px' }}>标的代码</th>
                    <th style={{ width: '24%' }}>资产名称与战略层级</th>
                    <th style={{ textAlign: 'right', width: '72px' }}>配置权重</th>
                    <th style={{ textAlign: 'right', width: '108px' }}>首期配置金额</th>
                    <th style={{ textAlign: 'right', width: '72px' }}>参考股息</th>
                    <th>
                      战略角色与选基逻辑
                      {hasAiNarrative && (
                        <span
                          className="no-print"
                          style={{
                            fontSize: '0.66rem',
                            fontWeight: 700,
                            color: '#9A6F38',
                            marginLeft: '6px',
                          }}
                        >
                          ✦ AI 定制
                        </span>
                      )}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {holdingRows.map((h) => {
                    const rh = roleHoldingMap[h.isin];
                    return (
                    <tr key={h.isin}>
                      <td>
                        <AssetCodeBadges
                          code={h.isin}
                          quantFunds={quantFunds}
                          variant="ips"
                          badgeClassName={h.sleeve.badge === 'bronze' ? 'bronze' : ''}
                        />
                      </td>
                      <td>
                        <div style={{ fontWeight: 600, color: '#141413' }}>{h.name}</div>
                        <div style={{ fontSize: '0.72rem', color: '#78736A', marginTop: '2px' }}>
                          {rh ? `${rh.roleLabel} · ${rh.confidenceDot} ${rh.confidenceText}` : `${h.sleeve.label} · ${h.assetClass}`}
                          {h.isProxy && h.proxyBenchmark ? ` (对标代理: ${h.proxyBenchmark})` : ''}
                        </div>
                      </td>
                      <td className="ips-mono ips-nowrap" style={{ textAlign: 'right', fontWeight: 700 }}>
                        {h.weightPct.toFixed(1)}%
                      </td>
                      <td className="ips-mono ips-nowrap" style={{ textAlign: 'right', fontWeight: 700, color: '#1E4D3B' }}>
                        {sym}{numFmt(h.amount)}
                      </td>
                      <td className="ips-mono ips-nowrap" style={{ textAlign: 'right', color: '#9A6F38' }}>
                        {h.divYieldPct > 0 ? `${h.divYieldPct.toFixed(2)}%` : '—'}
                      </td>
                      <td style={{ fontSize: '0.78rem', color: '#44403C', lineHeight: 1.55 }}>
                        <EditableText tag="span" fieldKey={`role_${h.isin}`} {...editProps}>
                          {h.defaultRole}
                        </EditableText>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={2}>
                      合计 · 共 {holdingRows.length} 项跨周期核心标的（加权年费率 {labData.portfolio_diagnostics?.weighted_fee_pct != null ? `${labData.portfolio_diagnostics.weighted_fee_pct}%` : '—'}）
                    </td>
                    <td className="ips-mono ips-nowrap" style={{ textAlign: 'right' }}>100.0%</td>
                    <td className="ips-mono ips-nowrap" style={{ textAlign: 'right', color: '#1E4D3B' }}>{sym}{numFmt(capital)}</td>
                    <td className="ips-mono ips-nowrap" style={{ textAlign: 'right', color: '#9A6F38' }}>{divYieldPct.toFixed(2)}%</td>
                    <td style={{ fontSize: '0.76rem' }}>首年预计自动产生派息现金流约 {sym}{numFmt(firstYrDiv)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {ilpEnabled && (
              <div className="ips-callout" style={{ marginTop: '12px' }}>
                <strong>ILP 投连险账户包裹配置已激活：</strong>
                整付保费 <span className="ips-mono">{sym}{numFmt(ilpConfig?.totalPremium || capital)}</span>，模拟回报已按内扣平台行政管理费与奖赏率净值化计算，确保所得数字贴近保单实盘净表现。
              </div>
            )}
          </section>

          {/* ══ 第三章：内生派息引擎与全周期现金流规划 ══ */}
          <section className="ips-chapter" id="ips-sec-03">
            <div className="ips-chapter-header">
              <span className="ips-chapter-num">03</span>
              <h2 className="ips-chapter-title">内生派息引擎与全周期现金流规划</h2>
              {hasAiNarrative && (
                <span
                  className="no-print"
                  style={{
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    color: '#9A6F38',
                    background: 'rgba(154,111,56,0.12)',
                    border: '1px solid rgba(154,111,56,0.35)',
                    borderRadius: '999px',
                    padding: '2px 8px',
                    marginLeft: '8px',
                  }}
                >
                  ✦ AI 定制叙事
                </span>
              )}
              <span className="ips-chapter-en">DIVIDEND ENGINE &amp; CASHFLOW SCHEDULE</span>
            </div>

            <EditableText fieldKey="cashflow_and_solvency" className="ips-prose" {...editProps}>
              {defaultCashflowSolvency}
            </EditableText>

            <div className="ips-kpi-grid" style={{ marginTop: 0, marginBottom: '14px' }}>
              <div className="ips-kpi-card bronze">
                <div className="ips-kpi-label">首年预计内生派息</div>
                <div className="ips-kpi-value" style={{ fontSize: '1.35rem', color: '#9A6F38' }}>
                  {sym}{numFmt(firstYrDiv)}
                </div>
                <div className="ips-kpi-sub">约合 {sym}{numFmt(firstYrDiv / 12)} / 月</div>
              </div>
              <div className="ips-kpi-card">
                <div className="ips-kpi-label">常规提领派息覆盖度</div>
                <div className="ips-kpi-value" style={{ fontSize: '1.35rem' }}>
                  {withdrawal1 > 0 ? `${divCoverRatio}%` : '全额复投'}
                </div>
                <div className="ips-kpi-sub">
                  {withdrawal1 > 0 ? '优先消耗股息，保护权益本金' : 'DRIP 滚雪球复利模式'}
                </div>
              </div>
              <div className="ips-kpi-card slate">
                <div className="ips-kpi-label">第一段常规提领计划</div>
                <div className="ips-kpi-value" style={{ fontSize: '1.35rem', color: '#28547A' }}>
                  {withdrawal1 > 0 ? `${sym}${numFmt(withdrawal1)}` : '无'}
                </div>
                <div className="ips-kpi-sub">
                  {withdrawal1 > 0
                    ? `第 ${labMcSettings.withdrawal_start}–${labMcSettings.withdrawal_end} 年${labMcSettings.withdrawal_inflation ? ` · 通胀递增` : ''}`
                    : '积累期零提领'}
                </div>
              </div>
              <div className="ips-kpi-card risk">
                <div className="ips-kpi-label">第二段 / 专项大额支出</div>
                <div className="ips-kpi-value" style={{ fontSize: '1.35rem', color: '#991B1B' }}>
                  {withdrawal2 > 0 ? `${sym}${numFmt(withdrawal2)}` : '无'}
                </div>
                <div className="ips-kpi-sub">
                  {withdrawal2 > 0
                    ? `第 ${labMcSettings.withdrawal_start_2}–${labMcSettings.withdrawal_end_2} 年专项用款`
                    : '未设阶段大额用款'}
                </div>
              </div>
            </div>

            {cfChartData.length > 0 && (
              <div className="ips-chart-box ips-block-keep">
                <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#1E4D3B', marginBottom: '8px' }}>
                  年度现金流出/入与内生分红覆盖透视（名义值 · {currency}）
                </div>
                <ResponsiveContainer width="100%" height={220}>
                  <ComposedChart data={cfChartData} margin={{ top: 8, right: 16, left: 10, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E7E4DC" />
                    <XAxis dataKey="name" tick={{ fill: '#57534E', fontSize: 10 }} interval={Math.max(0, Math.floor(cfChartData.length / 10))} />
                    <YAxis tickFormatter={(v) => `${sym}${(v / 1000).toFixed(0)}k`} tick={{ fill: '#57534E', fontSize: 10 }} width={62} />
                    <RechartsTooltip wrapperClassName="no-print" isAnimationActive={false} formatter={(val, name) => [`${sym}${numFmt(Math.abs(val))}`, name]} />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar dataKey="组合提取" fill="#28547A" name="计划提领额" />
                    {isCombined && <Bar dataKey="保单提取" fill="#1E4D3B" name="保单协同给付" />}
                    <Bar dataKey="内生分红" fill="#9A6F38" name="内生派息现金流" />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            )}

            {withdrawSchedule.length > 0 && (
              <div style={{ overflowX: 'auto' }}>
                <table className="ips-table">
                  <thead>
                    <tr>
                      <th>年度 / 年龄</th>
                      <th style={{ textAlign: 'right' }}>组合计划提取</th>
                      {isCombined && <th style={{ textAlign: 'right' }}>保单给付</th>}
                      <th style={{ textAlign: 'right' }}>预计内生分红</th>
                      <th style={{ textAlign: 'right' }}>累计提取总额</th>
                    </tr>
                  </thead>
                  <tbody>
                    {withdrawSchedule.map((r) => (
                      <tr key={r.year}>
                        <td>
                          第 {r.year} 年{r.age ? `（${r.age} 岁）` : ''}
                        </td>
                        <td className="ips-mono" style={{ textAlign: 'right', fontWeight: 700 }}>
                          {sym}{numFmt(r.portDraw)}
                        </td>
                        {isCombined && (
                          <td className="ips-mono" style={{ textAlign: 'right', color: '#1E4D3B', fontWeight: 600 }}>
                            {r.insAmt > 0 ? `${sym}${numFmt(r.insAmt)}` : '—'}
                          </td>
                        )}
                        <td className="ips-mono" style={{ textAlign: 'right', color: '#9A6F38' }}>
                          {sym}{numFmt(r.divGenerated)}
                        </td>
                        <td className="ips-mono" style={{ textAlign: 'right', fontWeight: 600 }}>
                          {sym}{numFmt(r.cumulative)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* ══ 第四章：前瞻蒙特卡洛财富走廊与人生关键节点 ══ */}
          <section className="ips-chapter">
            <div className="ips-chapter-header">
              <span className="ips-chapter-num">04</span>
              <h2 className="ips-chapter-title">前瞻财富演进走廊与人生里程碑快照</h2>
              <span className="ips-chapter-en">MONTE CARLO CORRIDOR &amp; MILESTONES</span>
            </div>

            <p className="ips-prose" style={{ marginBottom: '12px', fontSize: '0.83rem', color: '#44403C' }}>
              <strong>推演方法论说明：</strong>
              传统静态复利假设每年回报固定，无法反映牛熊顺序对提领账户的冲击（序列风险）。本节基于 <strong>几何布朗运动（GBM）与 Cholesky 跨资产相关性分解</strong> 生成 2,000 条独立平行市场路径，在纳入年度通胀、定期提领与分红再投资的动态规则下，量化检验方案在顺风、中性及极端逆风市场中的财富分布区间。
            </p>

            <div className="ips-chart-box ips-block-keep">
              <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#1E4D3B', marginBottom: '8px' }}>
                {runYears} 年期财富概率走廊（P90 顺风 / P50 基准中枢 / P10 极端逆风底线 · {currency}）
              </div>
              <ResponsiveContainer width="100%" height={240}>
                <AreaChart
                  data={(mcResult.chart || []).map((pt) => ({
                    year: `第${pt.year}年`,
                    P90顺风: Math.round(isCombined ? pt.combined_p90 ?? pt.p90 : pt.p90),
                    P50基准: Math.round(isCombined ? pt.combined_p50 ?? pt.p50 : pt.p50),
                    P10底线: Math.round(isCombined ? pt.combined_p10 ?? pt.p10 : pt.p10),
                  }))}
                  margin={{ top: 8, right: 16, left: 10, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E7E4DC" />
                  <XAxis dataKey="year" tick={{ fill: '#57534E', fontSize: 10 }} interval={Math.max(0, Math.floor((mcResult.chart?.length || 1) / 7))} />
                  <YAxis tickFormatter={(v) => `${sym}${(v / 1000).toFixed(0)}k`} tick={{ fill: '#57534E', fontSize: 10 }} width={64} />
                  <RechartsTooltip wrapperClassName="no-print" isAnimationActive={false} formatter={(v, n) => [`${sym}${numFmt(v)}`, n]} />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Area type="monotone" dataKey="P90顺风" stroke="#9A6F38" fill="rgba(154,111,56,0.08)" strokeWidth={1.5} />
                  <Area type="monotone" dataKey="P50基准" stroke="#1E4D3B" fill="rgba(30,77,59,0.14)" strokeWidth={2.5} />
                  <Area type="monotone" dataKey="P10底线" stroke="#991B1B" fill="none" strokeDasharray="4 3" strokeWidth={1.5} />
                  {capital > 0 && (
                    <ReferenceLine y={capital} stroke="#78736A" strokeDasharray="3 3" label={{ value: '期初本金线', position: 'insideTopLeft', fontSize: 10, fill: '#78736A' }} />
                  )}
                </AreaChart>
              </ResponsiveContainer>
            </div>

            <div
              className="ips-block-keep"
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
                gap: '10px',
                marginBottom: '14px',
              }}
            >
              <div style={{ background: '#FAF8F3', border: '1px solid #DFDBD2', borderLeft: '3px solid #1E4D3B', borderRadius: '4px', padding: '10px 12px' }}>
                <div style={{ fontSize: '0.76rem', fontWeight: 700, color: '#1E4D3B', marginBottom: '4px' }}>
                  {hasWithdrawal ? '① 全程足额支付率' : '① 方案长期稳健运行率'}（{solvencyPctStr}%）与达标率（{successPctStr}%）
                </div>
                <p style={{ margin: 0, fontSize: '0.77rem', color: '#44403C', lineHeight: 1.58 }}>
                  {hasWithdrawal ? "全程足额支付率衡量各年计划提款均足额支付的路径占比。" : "稳健运行率衡量各年末余额均大于零的路径占比。"}<strong>目标达成率</strong>统计满足全部提款且期末净值达到设定目标 {sym}{numFmt(labMcSettings.target)} 的路径占比。
                </p>
              </div>

              <div style={{ background: '#FAF8F3', border: '1px solid #DFDBD2', borderLeft: '3px solid #9A6F38', borderRadius: '4px', padding: '10px 12px' }}>
                <div style={{ fontSize: '0.76rem', fontWeight: 700, color: '#9A6F38', marginBottom: '4px' }}>
                  ② 概率分位走廊：P90 顺风 / P50 中性 / P10 底线
                </div>
                <p style={{ margin: 0, fontSize: '0.77rem', color: '#44403C', lineHeight: 1.58 }}>
                  <strong>P50（{sym}{numFmt(p50)}）</strong>为全部模拟路径的中位数，适合作为核心规划基准；<strong>P10（{sym}{numFmt(p10)}）</strong>为最差 10% 极端逆风下的防守底线，代表有 <strong>90% 概率</strong>期末资产高于此值；<strong>P90</strong> 则反映牛市顺风情景的向上弹性。
                </p>
              </div>

              <div style={{ background: '#FAF8F3', border: '1px solid #DFDBD2', borderLeft: '3px solid #28547A', borderRadius: '4px', padding: '10px 12px' }}>
                <div style={{ fontSize: '0.76rem', fontWeight: 700, color: '#28547A', marginBottom: '4px' }}>
                  ③ 今日真实购买力（{sym}{numFmt(realP50)}）与通胀折现
                </div>
                <p style={{ margin: 0, fontSize: '0.77rem', color: '#44403C', lineHeight: 1.58 }}>
                  将 {runYears} 年后的名义中性净值按年均 <strong>{labMcSettings.inflation}%</strong> 通胀假设折算回今日物价水平，剥离货币购买力贬值“水分”，确保期末财富的真实生活保障能力清晰可感。
                </p>
              </div>

              <div style={{ background: '#FAF8F3', border: '1px solid #DFDBD2', borderLeft: '3px solid #991B1B', borderRadius: '4px', padding: '10px 12px' }}>
                <div style={{ fontSize: '0.76rem', fontWeight: 700, color: '#991B1B', marginBottom: '4px' }}>
                  ④ 前瞻校准模型、夏普比率与路径最大回撤
                </div>
                <p style={{ margin: 0, fontSize: '0.77rem', color: '#44403C', lineHeight: 1.58 }}>
                  收益采用「{cmaLabel}」修正；<strong>夏普比率 {(mcTargetPortfolio.sharpe_ratio || 0).toFixed(2)}</strong>衡量每承担 1 份波动换取的超额回报；模拟路径最大回撤（中性 <strong>-{(Math.abs(dd.p50) * 100).toFixed(1)}%</strong> / 逆风 P10 <strong>-{(Math.abs(dd.p10) * 100).toFixed(1)}%</strong>）用于事前校准心理防线。
                </p>
              </div>
            </div>

            {milestones.length > 0 && (
              <div style={{ overflowX: 'auto' }}>
                <table className="ips-table">
                  <thead>
                    <tr>
                      <th>时间里程碑</th>
                      <th style={{ textAlign: 'right' }}>悲观底线 (P10)</th>
                      <th style={{ textAlign: 'right' }}>中性基准 (P50)</th>
                      <th style={{ textAlign: 'right' }}>乐观展望 (P90)</th>
                      <th>阶段财务意义</th>
                    </tr>
                  </thead>
                  <tbody>
                    {milestones.map((m) => (
                      <tr key={m.year}>
                        <td style={{ fontWeight: 600 }}>{m.label}</td>
                        <td className="ips-mono" style={{ textAlign: 'right', color: '#991B1B', fontWeight: 600 }}>
                          {sym}{numFmt(m.p10)}
                        </td>
                        <td className="ips-mono" style={{ textAlign: 'right', color: '#1E4D3B', fontWeight: 700 }}>
                          {sym}{numFmt(m.p50)}
                        </td>
                        <td className="ips-mono" style={{ textAlign: 'right', color: '#166534' }}>
                          {sym}{numFmt(m.p90)}
                        </td>
                        <td style={{ fontSize: '0.78rem', color: '#57534E' }}>{m.note}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {isCombined && (
              <div className="ips-callout forest" style={{ marginTop: '12px' }}>
                <strong>双核保险底座量化增效：</strong>
                叠加「{insurancePlan?.label || '稳健储蓄保险'}」后，期末合并净值由纯组合 {sym}{numFmt(pureP50)} 提升至 {sym}{numFmt(p50)}（确定性现金价值增量 +{sym}{numFmt(insContribP50)}）；在 P10 极端危机下额外托底 +{sym}{numFmt(insContribP10)}，悲观最大回撤由 {(Math.abs(dd.p10) * 100).toFixed(1)}% 收窄至 {(Math.abs(cdd.p10) * 100).toFixed(1)}%（改善 {(ddImprovementP10 * 100).toFixed(1)} 个百分点）
                {withdrawalCovPct > 0 ? `，期间保单协同提取覆盖目标支出的 ${withdrawalCovPct.toFixed(1)}%` : ''}
                {totInsWithdrawal > 0 ? `（累计释放保单现金 ${sym}${numFmt(totInsWithdrawal)}）` : ''}。
              </div>
            )}
          </section>

          {/* ══ 第五章：历史真实危机压力测试与风险控制边界 ══ */}
          <section className="ips-chapter" id="ips-sec-05">
            <div className="ips-chapter-header">
              <span className="ips-chapter-num">05</span>
              <h2 className="ips-chapter-title">历史真实危机压力测试与风控纪律</h2>
              {hasAiNarrative && (
                <span
                  className="no-print"
                  style={{
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    color: '#9A6F38',
                    background: 'rgba(154,111,56,0.12)',
                    border: '1px solid rgba(154,111,56,0.35)',
                    borderRadius: '999px',
                    padding: '2px 8px',
                    marginLeft: '8px',
                  }}
                >
                  ✦ AI 定制叙事
                </span>
              )}
              <span className="ips-chapter-en">HISTORICAL STRESS TESTS &amp; RISK GUARDRAILS</span>
            </div>

            <EditableText fieldKey="risk_and_stress_commentary" className="ips-prose" {...editProps}>
              {defaultRiskCommentary}
            </EditableText>

            {structuredTemplate.regimeMatrix.length > 0 && (
              <div style={{ overflowX: 'auto', marginBottom: '14px' }}>
                <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#1E4D3B', marginBottom: '6px' }}>
                  前瞻四大宏观周期剧本压测矩阵（Multi-Asset Cholesky Monte Carlo）
                </div>
                <table className="ips-table">
                  <thead>
                    <tr>
                      <th>前瞻宏观剧本</th>
                      <th style={{ textAlign: 'right' }}>中位终值 (P50)</th>
                      <th style={{ textAlign: 'right' }}>今日购买力</th>
                      <th style={{ textAlign: 'right' }}>安全底线 (P10)</th>
                      <th style={{ textAlign: 'right' }}>中位 IRR</th>
                      <th style={{ textAlign: 'right' }}>盘中峰值回撤</th>
                    </tr>
                  </thead>
                  <tbody>
                    {structuredTemplate.regimeMatrix.map((rg) => (
                      <tr key={rg.id}>
                        <td style={{ fontWeight: 600 }}>{rg.labelZh}</td>
                        <td className="ips-mono" style={{ textAlign: 'right', fontWeight: 700, color: '#1E4D3B' }}>{sym}{numFmt(rg.terminalP50)}</td>
                        <td className="ips-mono" style={{ textAlign: 'right' }}>{sym}{numFmt(rg.terminalRealP50)}</td>
                        <td className="ips-mono" style={{ textAlign: 'right', color: '#28547A' }}>{sym}{numFmt(rg.terminalP10)}</td>
                        <td className="ips-mono" style={{ textAlign: 'right' }}>{rg.irrP50Pct}%</td>
                        <td className="ips-mono" style={{ textAlign: 'right', color: '#991B1B', fontWeight: 700 }}>{rg.intradayDdP50Pct}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {availableStress.length > 0 && (
              <div style={{ overflowX: 'auto', marginBottom: '14px' }}>
                <table className="ips-table">
                  <thead>
                    <tr>
                      <th>真实历史宏观危机窗口</th>
                      <th style={{ textAlign: 'right' }}>样本权重覆盖</th>
                      <th style={{ textAlign: 'right' }}>区间累积总回报</th>
                      <th style={{ textAlign: 'right' }}>区间最大回撤</th>
                    </tr>
                  </thead>
                  <tbody>
                    {availableStress.map((sc) => (
                      <tr key={sc.id || sc.label}>
                        <td style={{ fontWeight: 600 }}>{sc.label}</td>
                        <td className="ips-mono" style={{ textAlign: 'right', color: '#57534E' }}>
                          {sc.coverage_weight ?? 100}%
                        </td>
                        <td
                          className="ips-mono"
                          style={{
                            textAlign: 'right',
                            fontWeight: 700,
                            color: (sc.total_return_pct || 0) >= 0 ? '#166534' : '#991B1B',
                          }}
                        >
                          {sc.total_return_pct != null ? `${sc.total_return_pct >= 0 ? '+' : ''}${sc.total_return_pct}%` : '—'}
                        </td>
                        <td className="ips-mono" style={{ textAlign: 'right', fontWeight: 700, color: '#991B1B' }}>
                          {sc.max_drawdown_pct != null ? `${sc.max_drawdown_pct}%` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
              {structuredTemplate.rebalancingGuardrails.map((g, idx) => (
                <div
                  key={g.title}
                  style={{
                    background: '#FFFFFF',
                    border: '1px solid #DFDBD2',
                    borderLeft: `3px solid ${idx === 2 ? '#991B1B' : idx === 1 ? '#9A6F38' : '#1E4D3B'}`,
                    borderRadius: '4px',
                    padding: '12px 14px',
                  }}
                >
                  <div style={{ fontSize: '0.8rem', fontWeight: 700, color: idx === 2 ? '#991B1B' : idx === 1 ? '#9A6F38' : '#1E4D3B', marginBottom: '6px' }}>
                    {g.title}
                  </div>
                  <p style={{ margin: 0, fontSize: '0.8rem', color: '#44403C', lineHeight: 1.65 }}>
                    {g.body}
                  </p>
                </div>
              ))}
            </div>
          </section>

          <XRayReportSection
            xrayData={xrayData}
            localXRay={localXRay}
            currencySymbol={sym}
            sectionTitle="底层穿透 X-Ray（工具结构 · 双风格箱 · 合并重仓 · SOP 体检）"
          />

          {/* ══ 第六章：首期执行清单、顾问陪伴机制与合规声明 ══ */}
          <section className="ips-chapter" style={{ marginBottom: 0 }}>
            <div className="ips-chapter-header">
              <span className="ips-chapter-num">06</span>
              <h2 className="ips-chapter-title">首期执行清单、陪伴机制与合规声明</h2>
              <span className="ips-chapter-en">EXECUTION &amp; GOVERNANCE</span>
            </div>

            <div style={{ background: '#FFFFFF', border: '1px solid #DFDBD2', borderRadius: '4px', padding: '14px 16px', marginBottom: '12px', fontSize: '0.84rem', lineHeight: 1.75, color: '#292524' }}>
              <div style={{ fontWeight: 700, color: '#1E4D3B', marginBottom: '6px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Compass size={15} /> 顾问机构服务承诺
              </div>
              <EditableText fieldKey="aboutUs" style={{ margin: '0 0 8px' }} {...editProps}>
                {editableFields.aboutUs}
              </EditableText>
              <EditableText fieldKey="aboutService" style={{ margin: 0, color: '#57534E' }} {...editProps}>
                {editableFields.aboutService}
              </EditableText>
            </div>

            <div style={{ background: '#EFECE4', border: '1px solid #DFDBD2', borderRadius: '4px', padding: '12px 16px', fontSize: '0.74rem', color: '#57534E', lineHeight: 1.68 }}>
              <strong>重要合规声明与风险披露：</strong>
              本建议书由 WONDER Atelier 量化研究引擎基于历史净值与前瞻资本市场假设模拟编制，仅作为资产配置思路研讨、教学演示与长期现金流规划参考之用，不构成香港证监会（SFC）或任何司法辖区牌照项下的正式投资要约、买入/卖出建议或保本承诺。涉及保险计划之非保证红利演示随承保机构实际分红实现率浮动。过往历史及回测表现不预示未来真实结果，所有投资均存在本金亏损风险。
              <div style={{ marginTop: '6px', textAlign: 'right', fontFamily: 'var(--font-mono)', color: '#78736A' }}>
                WONDER ATELIER WEALTH ENGINE · {reportDate} · {advisorName}
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};

const WealthReport = (props) => {
  if (!props.labData?.monte_carlo) return null;
  return <WealthReportContent {...props} />;
};

export default WealthReport;
