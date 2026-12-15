import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";
import { Env } from "../../types";
import { callLlmChat, LlmProgressInfo, ModelPreference } from "../llm";

export interface ReportData {
  clientName?: string;
  advisorName?: string;
  portfolioName?: string;
  totalNav?: number;
  currency?: string;
  expectedReturn?: number;
  volatility?: number;
  sharpeRatio?: number;
  maxDrawdown?: number;
  holdings?: { isin: string; name: string; weight: number; sector: string }[];
  mcPercentiles?: { p10: number; p50: number; p90: number; years: number };
}

export interface ReportNarrativeResult {
  executive_summary: string;
  macro_and_strategy: string;
  holdings_commentary: Record<string, string>;
  cashflow_and_solvency: string;
  risk_and_stress_commentary: string;
  model_used: string;
  provider: string;
  fallback_reason?: string | null;
  route_warning?: string | null;
}

interface NormalizedHolding {
  isin: string;
  name: string;
  assetClass: string;
  sleeveLabel: string;
  assetRoleLabel: string;
  sampleConfidenceLabel: string;
  weightPct: number;
  amount: number;
  divYieldPct: number;
  roleRationale: string;
  isProxy: boolean;
  proxyBenchmark: string | null;
}

interface NormalizedRiskProfile {
  id: string;
  respondentName: string;
  effectiveLevel: number;
  effectiveLabel: string;
  ipsB3Tier: string;
  capacityLevel: number;
  capacityScore: number;
  toleranceLevel: number;
  toleranceScore: number;
  requiredLevel: number;
  archetype: string;
  ipsType: string;
  maxEquityPct: number;
  horizonEquityCapPct: number;
  targetVolMinPct: number;
  targetVolMaxPct: number;
  maxDrawdownBudgetPct: number;
  insomniaDrawdownPct: number;
  underwaterToleranceMonths: number;
  warningLabels: string[];
  rebalancePactLabel: string;
  note: string;
  complianceChecks: Array<{
    key: string;
    label: string;
    actualText: string;
    limitText: string;
    status: string;
  }>;
}

interface NormalizedReportContext {
  clientName: string;
  clientAge: number | null;
  advisorName: string;
  portfolioName: string;
  currency: string;
  ccySym: string;
  capital: number;
  years: number;
  inflationPct: number;
  targetGoal: number;
  cmaMode: string;
  cmaLabel: string;
  riskLabel: string;
  riskScore: number | null;
  goalsText: string;
  extraNotes: string;
  tacticalSummary: string;
  hasWithdrawal: boolean;
  withdrawal: number;
  withdrawalStart: number;
  withdrawalEnd: number;
  withdrawal2: number;
  withdrawalStart2: number;
  withdrawalEnd2: number;
  withdrawalInflation: boolean;
  contribution: number;
  contributionStart: number;
  contributionYears: number;
  expectedReturnPct: number;
  volatilityPct: number;
  sharpeRatio: number;
  divYieldPct: number;
  maxDrawdownPct: number;
  solvencyRatePct: number | null;
  paymentRatePct: number | null;
  successRatePct: number | null;
  p10: number;
  p50: number;
  p90: number;
  realP50: number;
  irrP10Pct: number;
  irrP50Pct: number;
  irrP90Pct: number;
  ddP10Pct: number;
  ddP50Pct: number;
  ddP90Pct: number;
  intradayDdP10Pct: number;
  intradayDdP50Pct: number;
  intradayDdAmount: number;
  macroClockSummary: string;
  rateRegimeNote: string;
  rebalanceComparison: {
    buyAndHoldP50: number;
    annualRebalanceP50: number;
    gain: number;
    irrBps: number;
  } | null;
  regimeComparison: Array<{
    id: string;
    labelZh: string;
    terminalP50: number;
    terminalRealP50: number;
    terminalP10: number;
    irrP50Pct: number;
    intradayDdP50Pct: number;
  }>;
  annualDivFirstYear: number;
  holdings: NormalizedHolding[];
  milestones: Array<{ year: number; age: number | null; p10: number; p50: number; p90: number; note: string }>;
  stressScenarios: Array<{ label: string; total_return_pct: number | null; max_drawdown_pct: number | null }>;
  riskProfile: NormalizedRiskProfile | null;
  existingNarrative: Partial<ReportNarrativeResult> | null;
}

const GOAL_MAP: Record<string, string> = {
  income: "现金流收息",
  preservation: "稳健保值",
  balanced: "平衡增值",
  growth: "长期成长",
  retirement: "退休收入保障",
  education: "子女教育基金",
  legacy: "家族财富传承",
  liquidity: "流动性储备",
};

const CMA_LABEL_MAP: Record<string, string> = {
  forward_looking: "宏观利率与估值时钟前瞻校准",
  shrunk: "贝叶斯大类历史收缩校准",
  ltcma: "长期资本市场先验假设 (LTCMA)",
  raw: "纯历史样本波动与均值",
};

function ccySymbol(ccy: string): string {
  const u = (ccy || "USD").toUpperCase();
  if (u === "HKD") return "HK$";
  if (u === "CNY" || u === "RMB") return "¥";
  if (u === "SGD") return "S$";
  if (u === "EUR") return "€";
  if (u === "GBP") return "£";
  return "$";
}

function fmtMoney(val: number, sym = "$"): string {
  const n = Math.round(Number(val || 0));
  return `${sym}${n.toLocaleString("en-US")}`;
}

const ASSET_ROLE_LABELS: Record<string, string> = {
  core: "核心增长宽基",
  value_income: "价值与红利压舱",
  growth_satellite: "高弹性成长卫星",
  stabilizer: "久期与抗通胀防线",
  cash_buffer: "超短债流动性弹药",
  real_asset: "实物与抗滞胀对冲",
};

function inferSleeveLabel(isin: string, assetClass: string, stats: any): string {
  const ac = `${assetClass} ${stats?.name || ""} ${isin}`.toLowerCase();
  if (
    ac.includes("cash") ||
    ac.includes("货币") ||
    ac.includes("现金") ||
    ac.includes("bond") ||
    ac.includes("债") ||
    ac.includes("固收") ||
    /(BIL|SGOV|SHV|CSH2|BND|AGG|TLT|IEF|SHY|HYG|LQD|IB01|IDTP|VDTA|VDTY|DTLA|CBU0)/.test(
      isin.toUpperCase()
    )
  ) {
    return "流动性与高息防线";
  }
  if (
    ac.includes("dividend") ||
    ac.includes("红利") ||
    ac.includes("股息") ||
    ac.includes("income") ||
    ac.includes("收益") ||
    (stats?.dividend_yield || 0) >= 0.03
  ) {
    return "生息防御压舱石";
  }
  return "长期复利增长舱";
}

function reportPercent(value: number | null) {
  return value == null ? "待重新测算" : value + "%";
}

export function normalizeReportContext(raw: any): NormalizedReportContext {
  const isNested = Boolean(raw && (raw.lab_result || raw.mc_settings || raw.client_info));
  const lab = isNested ? raw.lab_result || {} : {};
  const ci = isNested ? raw.client_info || {} : {};
  const mcSet = isNested ? raw.mc_settings || {} : {};
  const mc = lab.monte_carlo || {};

  const currency = String(
    raw?.base_currency || lab.base_currency || raw?.currency || "USD"
  ).toUpperCase();
  const ccySym = ccySymbol(currency);

  const clientName =
    String(ci.client_name || ci.name || raw?.clientName || "贵宾客户").trim() || "贵宾客户";
  const clientAge = ci.age != null && Number.isFinite(Number(ci.age)) ? parseInt(ci.age, 10) : null;
  const advisorName = String(ci.advisor || raw?.advisorName || "WONDER Atelier 财富顾问团队").trim();
  const portfolioName = String(
    ci.basket_title || raw?.portfolioName || "定制多资产财富配置组合"
  ).trim();

  const capital = Math.max(
    1000,
    Number(mcSet.capital ?? raw?.totalNav ?? 500000) || 500000
  );
  const years = Math.max(
    1,
    Math.min(40, Number(mcSet.years ?? raw?.mcPercentiles?.years ?? 10) || 10)
  );
  const inflationPct = Number(mcSet.inflation_pct ?? mcSet.inflation ?? 2.5) || 0;
  const targetGoal = Number(mcSet.target ?? capital) || capital;
  const cmaMode = String(lab.cma_mode || mcSet.cma_mode || "forward_looking");
  const cmaLabel = CMA_LABEL_MAP[cmaMode] || cmaMode;

  const withdrawal = Number(mcSet.withdrawal || 0);
  const withdrawalStart = Number(mcSet.withdrawal_start || 1);
  const withdrawalEnd = Number(mcSet.withdrawal_end || years);
  const withdrawal2 = Number(mcSet.withdrawal_2 || 0);
  const withdrawalStart2 = Number(mcSet.withdrawal_start_2 || years);
  const withdrawalEnd2 = Number(mcSet.withdrawal_end_2 || years);
  const withdrawalInflation = Boolean(mcSet.withdrawal_inflation);
  const contribution = Number(mcSet.contribution || 0);
  const contributionStart = Number(mcSet.contribution_start || 1);
  const contributionYears = Number(mcSet.contribution_years || 0);
  const hasWithdrawal = withdrawal > 0 || withdrawal2 > 0;

  const targetKey =
    lab.mc_target_label || (lab.custom_portfolio ? "custom_portfolio" : lab.all_regime ? "all_regime" : "max_sharpe");
  const targetPort = lab[targetKey] || lab.custom_portfolio || lab.all_regime || lab.max_sharpe || {};

  const expectedReturnPct = isNested
    ? Math.round((targetPort.expected_return || 0) * 10000) / 100
    : Number(raw?.expectedReturn || 0);
  const volatilityPct = isNested
    ? Math.round((targetPort.volatility || 0) * 10000) / 100
    : Number(raw?.volatility || 0);
  const sharpeRatio = isNested
    ? Math.round((targetPort.sharpe_ratio || 0) * 100) / 100
    : Number(raw?.sharpeRatio || 0);
  const divYieldPct = isNested
    ? Math.round((targetPort.dividend_yield || 0) * 10000) / 100
    : 0;
  const maxDrawdownPct = isNested
    ? Math.round(
        Math.abs(lab.portfolio_diagnostics?.max_drawdown ?? mc.drawdown?.p50 ?? 0) * 1000
      ) / 10
    : Number(raw?.maxDrawdown || 0);

  const chart: any[] = Array.isArray(mc.chart) ? mc.chart : [];
  const lastPt = chart[chart.length - 1] || {};
  const p10 = Number(lastPt.combined_p10 ?? lastPt.p10 ?? raw?.mcPercentiles?.p10 ?? 0);
  const p50 = Number(lastPt.combined_p50 ?? lastPt.p50 ?? raw?.mcPercentiles?.p50 ?? 0);
  const p90 = Number(lastPt.combined_p90 ?? lastPt.p90 ?? raw?.mcPercentiles?.p90 ?? 0);
  const discountFactor = Math.pow(1 + inflationPct / 100, years);
  const realP50 = discountFactor > 0 ? Math.round(p50 / discountFactor) : p50;

  const pct = (v: unknown) => typeof v === "number" && Number.isFinite(v) ? Math.round(v * 1000) / 10 : null;
  const solvencyRatePct = pct(mc.solvency_rate);
  const paymentRatePct = pct(mc.payment_rate);
  const successRatePct = pct(mc.success_rate);


  const irrP10Pct = Math.round((mc.irr?.p10 || 0) * 1000) / 10;
  const irrP50Pct = Math.round((mc.irr?.p50 || 0) * 1000) / 10;
  const irrP90Pct = Math.round((mc.irr?.p90 || 0) * 1000) / 10;

  const ddP10Pct = Math.round(Math.abs(mc.drawdown?.p10 || 0) * 1000) / 10;
  const ddP50Pct = Math.round(Math.abs(mc.drawdown?.p50 || 0) * 1000) / 10;
  const ddP90Pct = Math.round(Math.abs(mc.drawdown?.p90 || 0) * 1000) / 10;

  const intraObj = mc.intraday_drawdown || mc.drawdown || {};
  const intradayDdP10Pct = Math.round(Math.abs(intraObj.p10 || 0) * 1000) / 10;
  const intradayDdP50Pct = Math.round(Math.abs(intraObj.p50 || 0) * 1000) / 10;
  const intradayDdAmount =
    intraObj.p50_amount != null ? Number(intraObj.p50_amount) : Math.round(capital * (intradayDdP50Pct / 100));

  const macro = lab.macro_snapshot || {};
  const us10y = macro.us10y_yield != null ? Number(macro.us10y_yield) : null;
  const us3m = macro.us3m_yield != null ? Number(macro.us3m_yield) : null;
  const spyPctile = macro.spy_pe_pctile != null ? Number(macro.spy_pe_pctile) : null;
  const spreadBps = us10y != null && us3m != null ? Math.round((us10y - us3m) * 100) : null;
  const macroClockSummary =
    us10y != null && us3m != null
      ? `依据实时宏观快照（${macro.as_of_date || "最新交易日"}），10 年期美债收益率位于 ${us10y.toFixed(2)}%、3 个月短端利率位于 ${us3m.toFixed(2)}%（期限利差 ${spreadBps! >= 0 ? "+" : ""}${spreadBps} bps）${spyPctile != null ? `，美股核心宽基估值处于近 5 年 ${Math.round(spyPctile)}% 分位` : ""}。`
      : "依据实时宏观利率、收益率曲线与权益估值时钟完成跨周期预期锚定。";

  const rateRegimeNote = String(lab.optimizer_diagnostics?.rate_regime_note || macroClockSummary);

  const rebalanceComparison = mc.rebalance_comparison
    ? {
        buyAndHoldP50: Math.round(Number(mc.rebalance_comparison.buy_and_hold_p50 || 0)),
        annualRebalanceP50: Math.round(Number(mc.rebalance_comparison.annual_rebalance_p50 || 0)),
        gain: Math.round(Number(mc.rebalance_comparison.annual_vs_hold_gain || 0)),
        irrBps: Math.round(Number(mc.rebalance_comparison.annual_vs_hold_irr_bps || 0)),
      }
    : null;

  const regimeComparison = Array.isArray(mc.regime_comparison)
    ? mc.regime_comparison.map((rg: any) => ({
        id: String(rg.id || ""),
        labelZh: String(rg.label_zh || rg.id || ""),
        terminalP50: Math.round(Number(rg.terminal_p50 || 0)),
        terminalRealP50: Math.round(Number(rg.terminal_real_p50 || 0)),
        terminalP10: Math.round(Number(rg.terminal_p10 || 0)),
        irrP50Pct: Math.round(Number(rg.irr_p50 || 0) * 1000) / 10,
        intradayDdP50Pct: Math.round(Math.abs(Number(rg.intraday_dd_p50 || 0)) * 1000) / 10,
      }))
    : [];

  const firstYearDiv =
    chart.length > 1 && chart[1]?.div_generated > 0
      ? Number(chart[1].div_generated)
      : Math.round((capital * divYieldPct) / 100);

  const rationaleMap: Record<string, string> = ci.holdings_rationale || {};
  const aiHoldingsMap: Record<string, string> = raw?.ai_narrative?.holdings_commentary || {};
  const assetStats: Record<string, any> = lab.asset_stats || {};

  let holdings: NormalizedHolding[] = [];
  if (targetPort.allocations && Object.keys(targetPort.allocations).length > 0) {
    holdings = Object.entries(targetPort.allocations)
      .filter(([, w]) => Number(w) > 0.001)
      .sort((a, b) => Number(b[1]) - Number(a[1]))
      .map(([isin, w]) => {
        const weightDec = Number(w);
        const weightPct = Math.round(weightDec * 1000) / 10;
        const stats = assetStats[isin] || {};
        const sleeveLabel = inferSleeveLabel(isin, stats.asset_class || "", stats);
        const assetRoleLabel = ASSET_ROLE_LABELS[String(stats.asset_role || "")] || sleeveLabel;
        const sampleConfidenceLabel = String(stats.sample_confidence_label || (stats.is_proxy ? "代理基准序列" : "标准样本校准"));
        const roleFromEdit = raw?.ai_narrative?.[`role_${isin}`];
        const fallbackRole =
          roleFromEdit ||
          aiHoldingsMap[isin] ||
          rationaleMap[isin] ||
          (sleeveLabel === "流动性与高息防线"
            ? "锁定当前高确定性无风险/固收票息，缓冲组合净值波动与近期用款"
            : sleeveLabel === "生息防御压舱石"
              ? "提供可持续内生股息现金流，减少熊市被迫变卖本金风险"
              : "锚定全球生产率与核心权益扩张，提供长期抗通胀复利弹性");
        return {
          isin,
          name: String(stats.name || isin),
          assetClass: String(stats.asset_class || sleeveLabel),
          sleeveLabel,
          assetRoleLabel,
          sampleConfidenceLabel,
          weightPct,
          amount: Math.round(capital * weightDec),
          divYieldPct: Math.round((stats.dividend_yield || 0) * 10000) / 100,
          roleRationale: fallbackRole,
          isProxy: Boolean(stats.is_proxy),
          proxyBenchmark: stats.proxy_benchmark || null,
        };
      });
  } else if (Array.isArray(raw?.holdings)) {
    holdings = raw.holdings.map((h: any) => ({
      isin: String(h.isin || ""),
      name: String(h.name || h.isin || ""),
      assetClass: String(h.sector || "核心资产"),
      sleeveLabel: inferSleeveLabel(String(h.isin || ""), String(h.sector || ""), {}),
      assetRoleLabel: "核心战略配置",
      sampleConfidenceLabel: "标准样本校准",
      weightPct: Number(h.weight || 0),
      amount: Math.round((capital * Number(h.weight || 0)) / 100),
      divYieldPct: 0,
      roleRationale: "核心战略配置资产",
      isProxy: false,
      proxyBenchmark: null,
    }));
  }

  // Milestones
  const candidateYears = new Set<number>([years]);
  if (withdrawal > 0 && withdrawalStart >= 1 && withdrawalStart <= years) {
    candidateYears.add(withdrawalStart);
  }
  if (withdrawal2 > 0 && withdrawalStart2 >= 1 && withdrawalStart2 <= years) {
    candidateYears.add(withdrawalStart2);
  }
  for (const y of [3, 5, 10, 15, 20, 25, 30]) {
    if (y <= years) candidateYears.add(y);
  }
  if (clientAge) {
    for (const targetAge of [60, 65, 70, 80]) {
      const y = targetAge - clientAge;
      if (y > 0 && y <= years) candidateYears.add(y);
    }
  }
  const chartByYear = new Map<number, any>();
  for (const pt of chart) chartByYear.set(Number(pt.year), pt);
  const milestones = Array.from(candidateYears)
    .sort((a, b) => a - b)
    .slice(0, 8)
    .map((y) => {
      const pt = chartByYear.get(y) || {};
      let note = "复利稳健推进节点";
      if (withdrawal2 > 0 && y === withdrawalStart2) {
        note = `第 ${y} 年专项大额支出 (${fmtMoney(withdrawal2, ccySym)}) 后结余`;
      } else if (withdrawal > 0 && y === withdrawalStart) {
        note = "进入常规现金流提领阶段";
      } else if (y === years) {
        note = "全规划周期终值汇总";
      } else if (clientAge && clientAge + y === 65) {
        note = "65 岁法定/标准退休里程碑";
      }
      return {
        year: y,
        age: clientAge ? clientAge + y : null,
        p10: Number(pt.combined_p10 ?? pt.p10 ?? 0),
        p50: Number(pt.combined_p50 ?? pt.p50 ?? 0),
        p90: Number(pt.combined_p90 ?? pt.p90 ?? 0),
        note,
      };
    })
    .filter((m) => m.p50 > 0 || m.p10 > 0);

  const rawGoals: string[] = Array.isArray(ci.goals) ? ci.goals : [];
  const goalsText =
    rawGoals.length > 0
      ? rawGoals.map((g) => GOAL_MAP[g] || g).join("、")
      : "稳健保值与长期复利配置";

  const stressScenarios = Array.isArray(raw?.stress_test?.scenarios)
    ? raw.stress_test.scenarios
        .filter((s: any) => s && s.available)
        .map((s: any) => ({
          label: String(s.label || s.id),
          total_return_pct: s.total_return_pct != null ? Number(s.total_return_pct) : null,
          max_drawdown_pct: s.max_drawdown_pct != null ? Number(s.max_drawdown_pct) : null,
        }))
    : [];

  const rawRp = ci.risk_profile && typeof ci.risk_profile === "object" ? ci.risk_profile : null;
  const riskProfile: NormalizedRiskProfile | null =
    rawRp && Number(rawRp.effective_level) >= 1
      ? {
          id: String(rawRp.id || ""),
          respondentName: String(rawRp.respondent_name || clientName),
          effectiveLevel: Number(rawRp.effective_level),
          effectiveLabel: String(rawRp.effective_label || `L${rawRp.effective_level}`),
          ipsB3Tier: String(rawRp.ips_b3_tier || ""),
          capacityLevel: Number(rawRp.capacity_level ?? rawRp.effective_level),
          capacityScore: Number(rawRp.capacity_score ?? 0),
          toleranceLevel: Number(rawRp.tolerance_level ?? rawRp.effective_level),
          toleranceScore: Number(rawRp.tolerance_score ?? 0),
          requiredLevel: Number(rawRp.required_level ?? rawRp.effective_level),
          archetype: String(rawRp.archetype || ""),
          ipsType: String(rawRp.ips_type || ""),
          maxEquityPct: Number(rawRp.max_equity_pct ?? 60),
          horizonEquityCapPct: Number(rawRp.horizon_equity_cap_pct ?? 60),
          targetVolMinPct: Number(rawRp.target_vol_min_pct ?? 4),
          targetVolMaxPct: Number(rawRp.target_vol_max_pct ?? 10),
          maxDrawdownBudgetPct: Number(rawRp.max_drawdown_budget_pct ?? 16),
          insomniaDrawdownPct: Number(rawRp.insomnia_drawdown_pct ?? 20),
          underwaterToleranceMonths: Number(rawRp.underwater_tolerance_months ?? 12),
          warningLabels: Array.isArray(rawRp.warning_labels)
            ? rawRp.warning_labels.map((w: any) => String(w))
            : Array.isArray(rawRp.warnings)
              ? rawRp.warnings.map((w: any) => String(w))
              : [],
          rebalancePactLabel: String(rawRp.rebalance_pact_label || rawRp.rebalance_pact || ""),
          note: String(rawRp.note || ""),
          complianceChecks: Array.isArray(rawRp.compliance_eval?.checks)
            ? rawRp.compliance_eval.checks.map((chk: any) => ({
                key: String(chk.key || ""),
                label: String(chk.label || ""),
                actualText: String(chk.actualText || ""),
                limitText: String(chk.limitText || ""),
                status: String(chk.status || ""),
              }))
            : [],
        }
      : null;

  return {
    clientName,
    clientAge,
    advisorName,
    portfolioName,
    currency,
    ccySym,
    capital,
    years,
    inflationPct,
    targetGoal,
    cmaMode,
    cmaLabel,
    riskLabel: String(ci.risk_label_zh || ci.risk_level || "均衡稳健型"),
    riskScore: ci.risk_score != null ? Number(ci.risk_score) : null,
    goalsText,
    extraNotes: String(ci.extra_notes || "").trim(),
    tacticalSummary: String(ci.tactical_summary_zh || "").trim(),
    hasWithdrawal,
    withdrawal,
    withdrawalStart,
    withdrawalEnd,
    withdrawal2,
    withdrawalStart2,
    withdrawalEnd2,
    withdrawalInflation,
    contribution,
    contributionStart,
    contributionYears,
    expectedReturnPct,
    volatilityPct,
    sharpeRatio,
    divYieldPct,
    maxDrawdownPct,
    solvencyRatePct,
    paymentRatePct,
    successRatePct,
    p10,
    p50,
    p90,
    realP50,
    irrP10Pct,
    irrP50Pct,
    irrP90Pct,
    ddP10Pct,
    ddP50Pct,
    ddP90Pct,
    intradayDdP10Pct,
    intradayDdP50Pct,
    intradayDdAmount,
    macroClockSummary,
    rateRegimeNote,
    rebalanceComparison,
    regimeComparison,
    annualDivFirstYear: firstYearDiv,
    holdings,
    milestones,
    stressScenarios,
    riskProfile,
    existingNarrative: raw?.ai_narrative || null,
  };
}

export function buildDeterministicReportNarrative(ctx: NormalizedReportContext): ReportNarrativeResult {
  const capStr = fmtMoney(ctx.capital, ctx.ccySym);
  const p50Str = fmtMoney(ctx.p50, ctx.ccySym);
  const realStr = fmtMoney(ctx.realP50, ctx.ccySym);
  const divStr = fmtMoney(ctx.annualDivFirstYear, ctx.ccySym);

  const rpClause = ctx.riskProfile
    ? `结合客户三维风险测评问卷（有效预算 L${ctx.riskProfile.effectiveLevel}${ctx.riskProfile.ipsB3Tier ? `·${ctx.riskProfile.ipsB3Tier}` : ""}，能力 L${ctx.riskProfile.capacityLevel}(${ctx.riskProfile.capacityScore}分) × 心理 L${ctx.riskProfile.toleranceLevel}(${ctx.riskProfile.toleranceScore}分)${ctx.riskProfile.archetype ? `，行为原型「${ctx.riskProfile.archetype}」` : ""}），本方案在目标波动区间（${ctx.riskProfile.targetVolMinPct}%–${ctx.riskProfile.targetVolMaxPct}%）与权益上限（≤${ctx.riskProfile.maxEquityPct}%）内完成建仓校准。`
    : "";

  const extraClause = ctx.extraNotes
    ? `针对您特别提及的财务安排（${ctx.extraNotes}），本建议书在仓位久期与流动性层级上作出了专项隔离。`
    : "结合您的资金期限与风险预算，本建议书以跨周期资产分散作为核心防线。";

  const withdrawalClause = ctx.hasWithdrawal
    ? `在未来 ${ctx.years} 年内按计划执行资金提领的前提下，模拟全程足额支付率为 ${reportPercent(ctx.hasWithdrawal ? ctx.paymentRatePct : ctx.solvencyRatePct)}，期末中性净值（P50）预计达 ${p50Str}（折合今日真实购买力约 ${realStr}）。`
    : `在 ${ctx.years} 年长期复利持有期间，组合方案长期稳健运行率达 ${reportPercent(ctx.hasWithdrawal ? ctx.paymentRatePct : ctx.solvencyRatePct)}（按各年度末正余额统计），期末中性净值（P50）预计达 ${p50Str}（折合今日购买力约 ${realStr}）。`;

  const executive_summary =
    `尊敬的${ctx.clientName}：围绕您的核心目标「${ctx.goalsText}」与当前「${ctx.riskLabel}」风险预算，我们为您构建了 ${capStr} 规模的专属全球多资产配置方案。${rpClause}${extraClause}${withdrawalClause}`;

  const macro_and_strategy =
    `本方案采用「${ctx.cmaLabel}」并结合样本真实年限收缩与幸存者偏差折扣进行前瞻建模。${ctx.macroClockSummary}在当前组合结构中，引擎按角色分工将底仓拆分为核心增长宽基、价值红利压舱与久期/抗通胀防线：` +
    (ctx.tacticalSummary
      ? ` ${ctx.tacticalSummary}`
      : " 既防范超短债在降息周期下的再投资票息下滑，又避免单一历史周期外推带来的风格集中风险。");

  const holdings_commentary: Record<string, string> = {};
  for (const h of ctx.holdings) {
    holdings_commentary[h.isin] = h.roleRationale;
  }

  const coveragePct =
    ctx.withdrawal > 0 ? Math.min(100, Math.round((ctx.annualDivFirstYear / ctx.withdrawal) * 100)) : 100;

  const cashflow_and_solvency = ctx.hasWithdrawal
    ? `按当前 ${ctx.divYieldPct}% 的组合参考派息率测算，首年预计自动产生内生分红现金流约 ${divStr}` +
      (ctx.withdrawal > 0 ? `（约可自然覆盖当期常规提领需求的 ${coveragePct}%，其余缺口通过再平衡有序调节）。` : "。") +
      (ctx.withdrawal2 > 0
        ? ` 对于第 ${ctx.withdrawalStart2} 年安排的 ${fmtMoney(ctx.withdrawal2, ctx.ccySym)} 专项大额支出，高息防御仓位将提供充裕的流动性安全垫，避免在市场波动期折价变现权益头寸。`
        : "")
    : `组合首年预计产生内生派息约 ${divStr}（年化股息率 ${ctx.divYieldPct}%）。在无定期提领阶段，全部派息将自动触发复利再投资（DRIP），持续压低持仓成本并增厚长期财富雪球。`;

  const worstHistorical = ctx.stressScenarios.reduce(
    (worst, s) =>
      s.max_drawdown_pct != null && (worst == null || s.max_drawdown_pct < (worst.max_drawdown_pct ?? 0))
        ? s
        : worst,
    null as { label: string; total_return_pct: number | null; max_drawdown_pct: number | null } | null
  );

  const rpRiskNote = ctx.riskProfile
    ? ` 对照您问卷设定的情绪失眠回撤线（-${ctx.riskProfile.insomniaDrawdownPct}%）与水下恢复耐受期（${ctx.riskProfile.underwaterToleranceMonths} 个月），方案在中性情景回撤（${ctx.ddP50Pct}%）下留有充裕心理安全垫${ctx.riskProfile.rebalancePactLabel ? `，建议同步遵循您确认的「${ctx.riskProfile.rebalancePactLabel}」陪伴契约` : ""}。`
    : "";

  const risk_and_stress_commentary =
    `在 1,000 次多资产 Cholesky 对偶降方差 + 均值回归阻塞前瞻模拟中，组合年化波动率为 ${ctx.volatilityPct}%，年度收盘口径中性回撤约 ${ctx.ddP50Pct}%，布朗桥校准后的盘中峰值最大回撤预算为 ${ctx.intradayDdP50Pct}%（约合期初本金 ${fmtMoney(ctx.intradayDdAmount, ctx.ccySym)}），极端 10% 逆风情景（P10）下盘中回撤边界为 ${ctx.intradayDdP10Pct}%。` +
    (ctx.rebalanceComparison && ctx.rebalanceComparison.gain > 0
      ? ` 纪律化年度再平衡相比被动买入死拿，预计在 ${ctx.years} 年期额外增厚中位净值 ${fmtMoney(ctx.rebalanceComparison.gain, ctx.ccySym)}（年化约 +${ctx.rebalanceComparison.irrBps} bps）。`
      : "") +
    (worstHistorical
      ? ` 在历史真实危机回放中，面对「${worstHistorical.label}」，本组合历史最大回撤控制在 ${worstHistorical.max_drawdown_pct}% 以内。`
      : "") +
    rpRiskNote;

  return {
    executive_summary,
    macro_and_strategy,
    holdings_commentary,
    cashflow_and_solvency,
    risk_and_stress_commentary,
    model_used: "WONDER Quant IPS Engine",
    provider: "deterministic",
  };
}

/**
 * 调用高阶 AI 模型（DeepSeek R1 / Claude 3.7 Sonnet / Gemini 2.5 Pro 等）协同撰写专属私行 IPS 报告叙事
 */
export async function generateClientReportNarrative(
  payload: any,
  env: Env,
  options: { onProgress?: (info: LlmProgressInfo) => void } = {}
): Promise<ReportNarrativeResult> {
  const ctx = normalizeReportContext(payload);
  const fallback = buildDeterministicReportNarrative(ctx);
  const modelPref = (payload?.model || "deepseek-pro") as ModelPreference;

  const holdingsText = ctx.holdings
    .map(
      (h) =>
        `- ${h.isin} (${h.name}): 类别=${h.sleeveLabel}, 权重=${h.weightPct}%, 首期金额=${fmtMoney(h.amount, ctx.ccySym)}, 股息率=${h.divYieldPct}%, 已有定位=${h.roleRationale}${h.isProxy ? ` [注: 代理基准 ${h.proxyBenchmark}]` : ""}`
    )
    .join("\n");

  const stressText =
    ctx.stressScenarios.length > 0
      ? ctx.stressScenarios
          .map(
            (s) =>
              `- ${s.label}: 区间收益 ${s.total_return_pct ?? "—"}%, 最大回撤 ${s.max_drawdown_pct ?? "—"}%`
          )
          .join("\n")
      : "未附加历史危机回放数据";

  const riskProfileBlock = ctx.riskProfile
    ? `\n【客户三维风险测评问卷画像与行为约束（请务必自然融入正文各章）】
- 问卷档案：${ctx.riskProfile.id || "已关联"} | 有效风险预算：L${ctx.riskProfile.effectiveLevel}（${ctx.riskProfile.effectiveLabel}${ctx.riskProfile.ipsB3Tier ? ` · ${ctx.riskProfile.ipsB3Tier}` : ""}）
- 三维分离评估：客观承受力 L${ctx.riskProfile.capacityLevel}(${ctx.riskProfile.capacityScore}分) × 主观心理容忍 L${ctx.riskProfile.toleranceLevel}(${ctx.riskProfile.toleranceScore}分) | 收益期望强度 L${ctx.riskProfile.requiredLevel}
- 行为原型与分型：${ctx.riskProfile.archetype || "标准型"}${ctx.riskProfile.ipsType ? `（${ctx.riskProfile.ipsType}）` : ""}
- 硬约束边界：有效权益上限 ≤${ctx.riskProfile.maxEquityPct}%（期限硬顶 ≤${ctx.riskProfile.horizonEquityCapPct}%） | 目标波动区间 ${ctx.riskProfile.targetVolMinPct}%–${ctx.riskProfile.targetVolMaxPct}% | 回撤预算 -${ctx.riskProfile.maxDrawdownBudgetPct}%
- 情绪耐受与契约：心理失眠回撤线 -${ctx.riskProfile.insomniaDrawdownPct}% | 水下耐受期 ${ctx.riskProfile.underwaterToleranceMonths} 个月${ctx.riskProfile.rebalancePactLabel ? ` | 事前再平衡契约：${ctx.riskProfile.rebalancePactLabel}` : ""}
- 行为预警特征：${ctx.riskProfile.warningLabels.length > 0 ? ctx.riskProfile.warningLabels.join("、") : "三维自洽无显著冲突"}${ctx.riskProfile.note ? `\n- 问卷资金备注：${ctx.riskProfile.note}` : ""}${ctx.riskProfile.complianceChecks.length > 0 ? `\n- 当前组合实测对比：${ctx.riskProfile.complianceChecks.map((c) => `${c.label}=${c.actualText}(红线${c.limitText})`).join("；")}` : ""}`
    : "";

  const prompt = `你正在为瑞银/摩根大通水准的「WONDER Atelier 私人财富管理」撰写发给高净值客户的《专属资产配置与长期财富规划建议书 (IPS)》正文叙事。

【严格文风与准则】
1. 语气：庄重、克制、权威且富有同理心的私人银行首席投资官 (CIO) 口吻，使用简体中文。
2. 严禁使用任何 Emoji 表情符号，严禁空洞营销口号或保本承诺，所有论断必须锚定下方提供的真实数字。
3. 必须直面响应【客户补充情况与特别诉求】${ctx.riskProfile ? "以及【客户三维风险测评问卷画像与行为约束】" : ""}，把“为什么这样配权重”、“当期宏观利率与市场估值背景”以及“资金提领不断流机制”讲透。
4. 【客户报告正向客观原则】严禁对组合内任何已选基金、标的或方案发表贬损性、负面批评或“红旗/警告/缺陷/偏高/伪分散/不推荐”等负面评价；对于波动、回撤、利率变化或费用结构，一律以建设性、客观中立的配置分工、分散价值与长期应对纪律视角表述。

【客户真实画像与约束】
- 客户称谓：${ctx.clientName}${ctx.clientAge ? `（${ctx.clientAge} 岁）` : ""}
- 核心目标：${ctx.goalsText} | 风险预算：${ctx.riskLabel}${ctx.riskScore != null ? ` (${ctx.riskScore}/100)` : ""}
- 配置资金：${fmtMoney(ctx.capital, ctx.ccySym)} (${ctx.currency}) | 规划期限：${ctx.years} 年 | 年化通胀假设：${ctx.inflationPct}%
- 现金流安排：${ctx.hasWithdrawal ? `第${ctx.withdrawalStart}-${ctx.withdrawalEnd}年常规提领 ${fmtMoney(ctx.withdrawal, ctx.ccySym)}/年${ctx.withdrawal2 > 0 ? `；第${ctx.withdrawalStart2}-${ctx.withdrawalEnd2}年专项/阶段提领 ${fmtMoney(ctx.withdrawal2, ctx.ccySym)}/年` : ""}` : "无定期提领，全额分红再投资"}
- 客户补充背景与特别诉求：${ctx.extraNotes || "无额外特殊诉求"}${riskProfileBlock}

【量化模拟与建仓方案】
- 组合名：${ctx.portfolioName} | 收益校准模型：${ctx.cmaLabel}
- 实时宏观环境与样本口径：${ctx.macroClockSummary} ${ctx.rateRegimeNote}
- 预期年化回报：${ctx.expectedReturnPct}% | 年化波动率：${ctx.volatilityPct}% | 夏普比率：${ctx.sharpeRatio} | 组合股息率：${ctx.divYieldPct}%
- ${ctx.hasWithdrawal ? "全程足额支付率" : "方案长期稳健运行率"}：${reportPercent(ctx.hasWithdrawal ? ctx.paymentRatePct : ctx.solvencyRatePct)} | 目标净值达成率：${reportPercent(ctx.successRatePct)} | P10/P50/P90 期末净值：${fmtMoney(ctx.p10, ctx.ccySym)} / ${fmtMoney(ctx.p50, ctx.ccySym)} / ${fmtMoney(ctx.p90, ctx.ccySym)}（P50折合今日购买力 ${fmtMoney(ctx.realP50, ctx.ccySym)}）
- 盘中峰值最大回撤心理预算：中性 P50 -${ctx.intradayDdP50Pct}%（约 ${fmtMoney(ctx.intradayDdAmount, ctx.ccySym)}）｜极端 P10 -${ctx.intradayDdP10Pct}%${ctx.rebalanceComparison ? ` ｜ 纪律再平衡 vs 死拿增厚 ${fmtMoney(ctx.rebalanceComparison.gain, ctx.ccySym)} (${ctx.rebalanceComparison.irrBps >= 0 ? "+" : ""}${ctx.rebalanceComparison.irrBps} bps/yr)` : ""}
- 首年预计内生派息额：${fmtMoney(ctx.annualDivFirstYear, ctx.ccySym)}
- 底层资产与建仓明细：
${holdingsText}
${ctx.regimeComparison.length > 0 ? `\n【前瞻四大宏观周期剧本压测速览】\n${ctx.regimeComparison.map((rg) => `- ${rg.labelZh}: P50=${fmtMoney(rg.terminalP50, ctx.ccySym)}, P10=${fmtMoney(rg.terminalP10, ctx.ccySym)}, 中位IRR=${rg.irrP50Pct}%, 盘中回撤=-${rg.intradayDdP50Pct}%`).join("\n")}` : ""}

【历史极端危机压力测试表现】
${stressText}

【输出格式要求】
请直接输出严格合法的 JSON 对象（不要加多余前缀后缀解释），字段如下：
{
  "executive_summary": "180-260字，面向客户的卷首执行摘要，总结客户诉求、${ctx.riskProfile ? "三维风险问卷定档结果、" : ""}配置总额与长期稳健运行/不断流保障",
  "macro_and_strategy": "200-300字，结合当期宏观利率、收益率曲线与权益估值环境，阐明本方案核心—卫星分工与前瞻校准逻辑${ctx.riskProfile ? "，并呼应问卷权益与波动率边界" : ""}",
  "holdings_commentary": {
    "${ctx.holdings[0]?.isin || "ASSET"}": "25-45字，简明阐述该标的具体战略分工与匹配客户诉求的逻辑（必须覆盖上述每一个资产代码）"
  },
  "cashflow_and_solvency": "150-240字，解析组合内生股息覆盖比例、专项用款（如留学/退休）的流动性隔离与防割肉机制",
  "risk_and_stress_commentary": "160-240字，解读蒙特卡洛悲观边界 P10 与历史危机压力测试表现${ctx.riskProfile ? "，对照客户心理失眠线与水下耐受期给出情绪管理、" : "，给出"}再平衡纪律与极端情景应对指南"
}`;

  const llmRes = await callLlmChat(env, prompt, {
    modelPreference: modelPref,
    temperature: 0.3,
    maxTokens: 2800,
    useUpstreamStream: true,
    onProgress: options.onProgress,
    systemPrompt:
      "你是 WONDER Atelier 私人银行首席投资官 (CIO) 与量化策略负责人，擅长为高净值家庭撰写严谨克制、数据详实的资产配置投资政策说明书 (IPS)。请严格返回合法 JSON。",
  });

  if (llmRes.provider === "fallback_rule") {
    return {
      ...fallback,
      model_used: llmRes.modelUsed,
      provider: llmRes.provider,
      fallback_reason: llmRes.fallbackReason || null,
      route_warning: llmRes.routeWarning || null,
    };
  }

  try {
    let rawText = llmRes.text.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
    const fenced = rawText.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
    if (fenced) rawText = fenced[1].trim();
    const startIdx = rawText.indexOf("{");
    const endIdx = rawText.lastIndexOf("}");
    if (startIdx >= 0 && endIdx > startIdx) {
      rawText = rawText.slice(startIdx, endIdx + 1);
    }
    const parsed = JSON.parse(rawText);

    const mergedHoldingsCommentary: Record<string, string> = { ...fallback.holdings_commentary };
    if (parsed?.holdings_commentary && typeof parsed.holdings_commentary === "object") {
      for (const h of ctx.holdings) {
        const candidate = parsed.holdings_commentary[h.isin];
        if (typeof candidate === "string" && candidate.trim()) {
          mergedHoldingsCommentary[h.isin] = candidate.trim();
        }
      }
    }

    return {
      executive_summary:
        typeof parsed?.executive_summary === "string" && parsed.executive_summary.trim()
          ? parsed.executive_summary.trim()
          : fallback.executive_summary,
      macro_and_strategy:
        typeof parsed?.macro_and_strategy === "string" && parsed.macro_and_strategy.trim()
          ? parsed.macro_and_strategy.trim()
          : fallback.macro_and_strategy,
      holdings_commentary: mergedHoldingsCommentary,
      cashflow_and_solvency:
        typeof parsed?.cashflow_and_solvency === "string" && parsed.cashflow_and_solvency.trim()
          ? parsed.cashflow_and_solvency.trim()
          : fallback.cashflow_and_solvency,
      risk_and_stress_commentary:
        typeof parsed?.risk_and_stress_commentary === "string" &&
        parsed.risk_and_stress_commentary.trim()
          ? parsed.risk_and_stress_commentary.trim()
          : fallback.risk_and_stress_commentary,
      model_used: llmRes.modelUsed,
      provider: llmRes.provider,
      route_warning: llmRes.routeWarning || null,
    };
  } catch {
    return {
      ...fallback,
      model_used: llmRes.modelUsed,
      provider: llmRes.provider,
      route_warning: llmRes.routeWarning || null,
    };
  }
}

// ── DOCX Styling Helpers (Nordic Private Bank Aesthetic) ─────────────────────
const FOREST = "1E4D3B";
const BRONZE = "9A6F38";
const CHARCOAL = "141413";
const SLATE = "57534E";
const IVORY = "FAF8F3";
const SUBTLE = "EFECE4";
const BORDER_HEX = "D5CFC3";

const CELL_BORDERS = {
  top: { style: BorderStyle.SINGLE, size: 4, color: BORDER_HEX },
  bottom: { style: BorderStyle.SINGLE, size: 4, color: BORDER_HEX },
  left: { style: BorderStyle.SINGLE, size: 4, color: BORDER_HEX },
  right: { style: BorderStyle.SINGLE, size: 4, color: BORDER_HEX },
};

function makeCell(
  text: string,
  opts: {
    bold?: boolean;
    color?: string;
    fill?: string;
    align?: (typeof AlignmentType)[keyof typeof AlignmentType];
    size?: number;
  } = {}
): TableCell {
  return new TableCell({
    borders: CELL_BORDERS,
    margins: { top: 90, bottom: 90, left: 130, right: 130 },
    ...(opts.fill
      ? { shading: { type: ShadingType.CLEAR, color: "auto", fill: opts.fill } }
      : {}),
    children: [
      new Paragraph({
        alignment: opts.align || AlignmentType.LEFT,
        children: [
          new TextRun({
            text: text || "—",
            bold: Boolean(opts.bold),
            color: opts.color || CHARCOAL,
            size: opts.size || 20,
          }),
        ],
      }),
    ],
  });
}

function makeSectionTitle(num: string, title: string): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.HEADING_2,
    spacing: { before: 280, after: 120 },
    border: {
      bottom: { style: BorderStyle.SINGLE, size: 6, color: FOREST },
    },
    children: [
      new TextRun({ text: `${num}  `, bold: true, color: BRONZE, size: 24 }),
      new TextRun({ text: title, bold: true, color: FOREST, size: 26 }),
    ],
  });
}

function makeBodyParagraph(text: string, spacingAfter = 140): Paragraph {
  return new Paragraph({
    spacing: { after: spacingAfter, line: 340 },
    children: [new TextRun({ text: text || "", color: CHARCOAL, size: 21 })],
  });
}

export async function generateWealthReportDocx(rawPayload: any, env: Env): Promise<Uint8Array> {
  const ctx = normalizeReportContext(rawPayload);
  const nowStr = new Date().toISOString().slice(0, 10);

  // 若前端已传入 AI 或人工编辑后的叙事段落，直接采用以保证所见即所得；否则按需调用 AI 生成
  const ex = ctx.existingNarrative;
  const hasCompleteClientNarrative = Boolean(
    ex &&
      typeof ex.executive_summary === "string" &&
      ex.executive_summary.trim() &&
      typeof ex.macro_and_strategy === "string" &&
      ex.macro_and_strategy.trim()
  );

  let narrative: ReportNarrativeResult;
  if (hasCompleteClientNarrative) {
    const fb = buildDeterministicReportNarrative(ctx);
    narrative = {
      executive_summary: ex!.executive_summary!.trim(),
      macro_and_strategy: ex!.macro_and_strategy!.trim(),
      holdings_commentary: { ...fb.holdings_commentary, ...(ex!.holdings_commentary || {}) },
      cashflow_and_solvency:
        (ex!.cashflow_and_solvency && ex!.cashflow_and_solvency.trim()) || fb.cashflow_and_solvency,
      risk_and_stress_commentary:
        (ex!.risk_and_stress_commentary && ex!.risk_and_stress_commentary.trim()) ||
        fb.risk_and_stress_commentary,
      model_used: "Client Edited / Pre-Generated",
      provider: "client",
    };
  } else if (env?.OPENROUTER_API_KEY || env?.DEEPSEEK_API_KEY) {
    narrative = await generateClientReportNarrative(rawPayload, env);
  } else {
    narrative = buildDeterministicReportNarrative(ctx);
  }

  const children: (Paragraph | Table)[] = [
    // Masthead
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 60 },
      children: [
        new TextRun({
          text: "WONDER ATELIER  ·  PRIVATE WEALTH MANAGEMENT",
          bold: true,
          color: BRONZE,
          size: 18,
        }),
      ],
    }),
    new Paragraph({
      heading: HeadingLevel.TITLE,
      alignment: AlignmentType.CENTER,
      spacing: { after: 80 },
      children: [
        new TextRun({
          text: `${ctx.clientName} · 专属资产配置与长期财富规划建议书`,
          bold: true,
          color: FOREST,
          size: 36,
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 260 },
      children: [
        new TextRun({
          text: `${ctx.portfolioName}  |  基准币种 ${ctx.currency}  |  规划周期 ${ctx.years} 年  |  报告日期 ${nowStr}`,
          color: SLATE,
          size: 19,
        }),
      ],
    }),

    // Metadata Table
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            makeCell(`客户姓名：${ctx.clientName}${ctx.clientAge ? ` (${ctx.clientAge}岁)` : ""}`, {
              bold: true,
              fill: IVORY,
            }),
            makeCell(`专属顾问：${ctx.advisorName}`, { bold: true, fill: IVORY }),
          ],
        }),
        new TableRow({
          children: [
            makeCell(
              `风险预算：${ctx.riskLabel}${ctx.riskScore != null ? ` (${ctx.riskScore}/100)` : ""}`,
              { fill: "FFFFFF" }
            ),
            makeCell(`财务目标：${ctx.goalsText}`, { fill: "FFFFFF" }),
          ],
        }),
        new TableRow({
          children: [
            makeCell(`初始配置规模：${fmtMoney(ctx.capital, ctx.ccySym)} (${ctx.currency})`, {
              fill: IVORY,
            }),
            makeCell(`收益校准模型：${ctx.cmaLabel}`, { fill: IVORY }),
          ],
        }),
      ],
    }),

    // Chapter 01: Executive Mandate & Client Profile
    makeSectionTitle("01", "客户财务画像、核心诉求与执行摘要"),
    makeBodyParagraph(narrative.executive_summary),
    ...(ctx.riskProfile
      ? [
          makeBodyParagraph("客户三维风险测评问卷画像与红线核验：", 60),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({
                children: [
                  makeCell("三维风险测评维度", { bold: true, color: "FFFFFF", fill: FOREST }),
                  makeCell("评估结论 / 预算边界", { bold: true, color: "FFFFFF", fill: FOREST }),
                ],
              }),
              new TableRow({
                children: [
                  makeCell("综合有效风险预算", { bold: true, fill: IVORY }),
                  makeCell(
                    `L${ctx.riskProfile.effectiveLevel} ${ctx.riskProfile.effectiveLabel}${ctx.riskProfile.ipsB3Tier ? `（IPS ${ctx.riskProfile.ipsB3Tier}）` : ""}${ctx.riskProfile.archetype ? ` · 行为原型：${ctx.riskProfile.archetype}` : ""}`,
                    { bold: true, color: FOREST, fill: IVORY }
                  ),
                ],
              }),
              new TableRow({
                children: [
                  makeCell("能力承受 × 心理容忍", { bold: true }),
                  makeCell(
                    `客观财务承受力 L${ctx.riskProfile.capacityLevel} (${ctx.riskProfile.capacityScore} 分) × 主观心理容忍 L${ctx.riskProfile.toleranceLevel} (${ctx.riskProfile.toleranceScore} 分) ｜ 期望收益档位 L${ctx.riskProfile.requiredLevel}`,
                    {}
                  ),
                ],
              }),
              new TableRow({
                children: [
                  makeCell("量化约束与心理防线", { bold: true, fill: IVORY }),
                  makeCell(
                    `有效权益上限 ≤${ctx.riskProfile.maxEquityPct}% ｜ 目标年化波动 ${ctx.riskProfile.targetVolMinPct}%–${ctx.riskProfile.targetVolMaxPct}% ｜ 回撤预算 -${ctx.riskProfile.maxDrawdownBudgetPct}% ｜ 情绪失眠线 -${ctx.riskProfile.insomniaDrawdownPct}%（水下耐受 ${ctx.riskProfile.underwaterToleranceMonths} 个月）`,
                    { fill: IVORY }
                  ),
                ],
              }),
              ...(ctx.riskProfile.rebalancePactLabel || ctx.riskProfile.warningLabels.length > 0
                ? [
                    new TableRow({
                      children: [
                        makeCell("行为特征与事前契约", { bold: true }),
                        makeCell(
                          `${ctx.riskProfile.warningLabels.length > 0 ? `行为关注点：${ctx.riskProfile.warningLabels.join("、")}` : "三维自洽无显著冲突"}${ctx.riskProfile.rebalancePactLabel ? ` ｜ 事前再平衡契约：${ctx.riskProfile.rebalancePactLabel}` : ""}`,
                          {}
                        ),
                      ],
                    }),
                  ]
                : []),
            ],
          }),
        ]
      : []),
    ...(ctx.extraNotes
      ? [
          new Paragraph({
            spacing: { before: 120, after: 160 },
            shading: { type: ShadingType.CLEAR, color: "auto", fill: SUBTLE },
            border: { left: { style: BorderStyle.SINGLE, size: 18, color: BRONZE } },
            children: [
              new TextRun({ text: "  客户补充诉求与家庭财务约束：", bold: true, color: FOREST, size: 20 }),
              new TextRun({ text: ctx.extraNotes, color: CHARCOAL, size: 20 }),
            ],
          }),
        ]
      : []),

    // Chapter 02: KPI & Monte Carlo Overview
    makeSectionTitle("02", "组合核心风险收益与蒙特卡洛前瞻总览"),
    makeBodyParagraph(
      `方法论说明：本系统采用「多资产 Cholesky 相关性分解 + 对偶降方差抽样与均值回归阻尼」进行 1,000 次前瞻蒙特卡洛随机路径推演，克服了传统固定收益率复利忽略“市场先跌后涨序列风险”的局限，用于客观检验方案在极端市场与现金流提领冲击下的韧性。`
    ),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            makeCell("核心量化评估维度", { bold: true, color: "FFFFFF", fill: FOREST }),
            makeCell("测算结果", { bold: true, color: "FFFFFF", fill: FOREST, align: AlignmentType.RIGHT }),
            makeCell("专业含义解读", { bold: true, color: "FFFFFF", fill: FOREST }),
          ],
        }),
        new TableRow({
          children: [
            makeCell(ctx.hasWithdrawal ? "全程足额支付率" : "方案长期稳健运行率", { bold: true, fill: IVORY }),
            makeCell(`${reportPercent(ctx.hasWithdrawal ? ctx.paymentRatePct : ctx.solvencyRatePct)}`, { bold: true, color: FOREST, fill: IVORY, align: AlignmentType.RIGHT }),
            makeCell(
              `在对偶降方差模拟路径中，全 ${ctx.years} 年周期内${ctx.hasWithdrawal ? "计划提款均足额支付" : "各年末账户余额均大于零"}的路径比例`,
              { fill: IVORY }
            ),
          ],
        }),
        new TableRow({
          children: [
            makeCell("期末目标达成率", { bold: true }),
            makeCell(`${reportPercent(ctx.successRatePct)}`, { bold: true, align: AlignmentType.RIGHT }),
            makeCell(
              ctx.targetGoal > 0
                ? `期末资产净值达到或超过预设目标 ${fmtMoney(ctx.targetGoal, ctx.ccySym)} 的模拟路径比例`
                : "规划期末账户仍保持正结余的模拟路径比例",
              {}
            ),
          ],
        }),
        new TableRow({
          children: [
            makeCell("组合预期年化总回报", { bold: true, fill: IVORY }),
            makeCell(`${ctx.expectedReturnPct}%`, { bold: true, fill: IVORY, align: AlignmentType.RIGHT }),
            makeCell(`基于「${ctx.cmaLabel}」的前瞻年化中枢`, { fill: IVORY }),
          ],
        }),
        new TableRow({
          children: [
            makeCell("年化波动率 / 夏普比率", { bold: true }),
            makeCell(`${ctx.volatilityPct}% / ${ctx.sharpeRatio}`, { bold: true, align: AlignmentType.RIGHT }),
            makeCell("衡量每承担 1% 年化波动风险所换取的超额回报效率（夏普越高性价比越优）", {}),
          ],
        }),
        new TableRow({
          children: [
            makeCell("组合内生参考派息率", { bold: true, fill: IVORY }),
            makeCell(`${ctx.divYieldPct}% (${fmtMoney(ctx.annualDivFirstYear, ctx.ccySym)}/年)`, {
              bold: true,
              color: BRONZE,
              fill: IVORY,
              align: AlignmentType.RIGHT,
            }),
            makeCell("底层成分股/债首年预计自然派息现金流，优先缓冲提领压力、减少逆风卖股", { fill: IVORY }),
          ],
        }),
        new TableRow({
          children: [
            makeCell(`${ctx.years} 年中性期末净值 (P50)`, { bold: true }),
            makeCell(`${fmtMoney(ctx.p50, ctx.ccySym)}`, { bold: true, color: FOREST, align: AlignmentType.RIGHT }),
            makeCell(`全部模拟路径的中位数规划基准；按 ${ctx.inflationPct}% 年均通胀折算今日真实购买力约 ${fmtMoney(ctx.realP50, ctx.ccySym)}`, {}),
          ],
        }),
        new TableRow({
          children: [
            makeCell(`极端逆风底线 / 顺风展望 (P10 / P90)`, { bold: true, fill: IVORY }),
            makeCell(`${fmtMoney(ctx.p10, ctx.ccySym)} / ${fmtMoney(ctx.p90, ctx.ccySym)}`, {
              bold: true,
              fill: IVORY,
              align: AlignmentType.RIGHT,
            }),
            makeCell(`P10 代表 90% 概率可守住的极端尾部底线（仅最差 10% 情景低于此值）；P90 为顺风 10% 乐观情景`, { fill: IVORY }),
          ],
        }),
        new TableRow({
          children: [
            makeCell("盘中峰值回撤预算 (布朗桥校准 P50 / 极端 P10)", { bold: true }),
            makeCell(`-${ctx.intradayDdP50Pct}% (${fmtMoney(ctx.intradayDdAmount, ctx.ccySym)}) / -${ctx.intradayDdP10Pct}%`, { bold: true, color: "991B1B", align: AlignmentType.RIGHT }),
            makeCell(`年度收盘回撤口径为 -${ctx.ddP50Pct}% / -${ctx.ddP10Pct}%；盘中校准口径更贴近实盘持有期间体感波动，建议事前写入心理预算`, {}),
          ],
        }),
        ...(ctx.rebalanceComparison
          ? [
              new TableRow({
                children: [
                  makeCell("纪律年度再平衡 vs 被动死拿增益", { bold: true, fill: IVORY }),
                  makeCell(
                    `${ctx.rebalanceComparison.gain >= 0 ? "+" : ""}${fmtMoney(ctx.rebalanceComparison.gain, ctx.ccySym)} (${ctx.rebalanceComparison.irrBps >= 0 ? "+" : ""}${ctx.rebalanceComparison.irrBps} bps/年)`,
                    { bold: true, color: FOREST, fill: IVORY, align: AlignmentType.RIGHT }
                  ),
                  makeCell(
                    `年度再平衡 P50 终值 ${fmtMoney(ctx.rebalanceComparison.annualRebalanceP50, ctx.ccySym)}，对比被动买入死拿 ${fmtMoney(ctx.rebalanceComparison.buyAndHoldP50, ctx.ccySym)}`,
                    { fill: IVORY }
                  ),
                ],
              }),
            ]
          : []),
      ],
    }),

    // Chapter 03: Macro Clock & 3-Layer Allocation Plan
    makeSectionTitle("03", "宏观时钟建构思路与首期建仓清单"),
    makeBodyParagraph(narrative.macro_and_strategy),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            makeCell("代码", { bold: true, color: "FFFFFF", fill: FOREST }),
            makeCell("资产名称与战略层级", { bold: true, color: "FFFFFF", fill: FOREST }),
            makeCell("权重", { bold: true, color: "FFFFFF", fill: FOREST, align: AlignmentType.RIGHT }),
            makeCell("首期建仓金额", { bold: true, color: "FFFFFF", fill: FOREST, align: AlignmentType.RIGHT }),
            makeCell("股息率", { bold: true, color: "FFFFFF", fill: FOREST, align: AlignmentType.RIGHT }),
            makeCell("配置角色与选基逻辑", { bold: true, color: "FFFFFF", fill: FOREST }),
          ],
        }),
        ...ctx.holdings.map((h, i) => {
          const fill = i % 2 === 0 ? IVORY : "FFFFFF";
          const comment = narrative.holdings_commentary[h.isin] || h.roleRationale;
          return new TableRow({
            children: [
              makeCell(h.isin, { bold: true, color: FOREST, fill }),
              makeCell(`${h.name} [${h.assetRoleLabel} · ${h.sampleConfidenceLabel}]${h.isProxy ? ` (基准代理: ${h.proxyBenchmark})` : ""}`, { fill }),
              makeCell(`${h.weightPct.toFixed(1)}%`, { bold: true, fill, align: AlignmentType.RIGHT }),
              makeCell(fmtMoney(h.amount, ctx.ccySym), { bold: true, fill, align: AlignmentType.RIGHT }),
              makeCell(h.divYieldPct > 0 ? `${h.divYieldPct.toFixed(2)}%` : "—", { fill, align: AlignmentType.RIGHT }),
              makeCell(comment, { fill, size: 18 }),
            ],
          });
        }),
        new TableRow({
          children: [
            makeCell("合计", { bold: true, fill: SUBTLE }),
            makeCell(`共 ${ctx.holdings.length} 项跨周期核心配置标的`, { bold: true, fill: SUBTLE }),
            makeCell("100.0%", { bold: true, color: FOREST, fill: SUBTLE, align: AlignmentType.RIGHT }),
            makeCell(fmtMoney(ctx.capital, ctx.ccySym), { bold: true, color: FOREST, fill: SUBTLE, align: AlignmentType.RIGHT }),
            makeCell(`${ctx.divYieldPct.toFixed(2)}%`, { bold: true, color: BRONZE, fill: SUBTLE, align: AlignmentType.RIGHT }),
            makeCell(`首年预计产生内生派息约 ${fmtMoney(ctx.annualDivFirstYear, ctx.ccySym)}`, { fill: SUBTLE, size: 18 }),
          ],
        }),
      ],
    }),

    // Chapter 04: Cashflow & Life Milestones
    makeSectionTitle("04", "全周期现金流规划与人生关键里程碑"),
    makeBodyParagraph(narrative.cashflow_and_solvency),
    ...(ctx.milestones.length > 0
      ? [
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({
                children: [
                  makeCell("关键年份", { bold: true, color: "FFFFFF", fill: FOREST }),
                  makeCell("对应年龄", { bold: true, color: "FFFFFF", fill: FOREST, align: AlignmentType.CENTER }),
                  makeCell("悲观底线 (P10)", { bold: true, color: "FFFFFF", fill: FOREST, align: AlignmentType.RIGHT }),
                  makeCell("中性基准 (P50)", { bold: true, color: "FFFFFF", fill: FOREST, align: AlignmentType.RIGHT }),
                  makeCell("乐观展望 (P90)", { bold: true, color: "FFFFFF", fill: FOREST, align: AlignmentType.RIGHT }),
                  makeCell("阶段规划意义", { bold: true, color: "FFFFFF", fill: FOREST }),
                ],
              }),
              ...ctx.milestones.map((m, idx) => {
                const fill = idx % 2 === 0 ? IVORY : "FFFFFF";
                return new TableRow({
                  children: [
                    makeCell(`第 ${m.year} 年`, { bold: true, fill }),
                    makeCell(m.age ? `${m.age} 岁` : "—", { fill, align: AlignmentType.CENTER }),
                    makeCell(fmtMoney(m.p10, ctx.ccySym), { color: "991B1B", fill, align: AlignmentType.RIGHT }),
                    makeCell(fmtMoney(m.p50, ctx.ccySym), { bold: true, color: FOREST, fill, align: AlignmentType.RIGHT }),
                    makeCell(fmtMoney(m.p90, ctx.ccySym), { color: "166534", fill, align: AlignmentType.RIGHT }),
                    makeCell(m.note, { fill, size: 18 }),
                  ],
                });
              }),
            ],
          }),
        ]
      : []),

    // Chapter 05: Forward 4-Regime Stress Matrix + Historical Stress Replay
    makeSectionTitle("05", "前瞻宏观周期压力测试、历史危机回放与风控边界"),
    makeBodyParagraph(narrative.risk_and_stress_commentary),
    ...(ctx.regimeComparison.length > 0
      ? [
          makeBodyParagraph("前瞻四大宏观周期剧本压测矩阵（Multi-Asset Cholesky Monte Carlo）：", 60),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({
                children: [
                  makeCell("前瞻宏观剧本", { bold: true, color: "FFFFFF", fill: FOREST }),
                  makeCell("中位终值 (P50)", { bold: true, color: "FFFFFF", fill: FOREST, align: AlignmentType.RIGHT }),
                  makeCell("今日购买力", { bold: true, color: "FFFFFF", fill: FOREST, align: AlignmentType.RIGHT }),
                  makeCell("安全底线 (P10)", { bold: true, color: "FFFFFF", fill: FOREST, align: AlignmentType.RIGHT }),
                  makeCell("中位 IRR", { bold: true, color: "FFFFFF", fill: FOREST, align: AlignmentType.RIGHT }),
                  makeCell("盘中峰值回撤", { bold: true, color: "FFFFFF", fill: FOREST, align: AlignmentType.RIGHT }),
                ],
              }),
              ...ctx.regimeComparison.map((rg, i) => {
                const fill = i % 2 === 0 ? IVORY : "FFFFFF";
                return new TableRow({
                  children: [
                    makeCell(rg.labelZh, { bold: true, fill }),
                    makeCell(fmtMoney(rg.terminalP50, ctx.ccySym), { bold: true, color: FOREST, fill, align: AlignmentType.RIGHT }),
                    makeCell(fmtMoney(rg.terminalRealP50, ctx.ccySym), { fill, align: AlignmentType.RIGHT }),
                    makeCell(fmtMoney(rg.terminalP10, ctx.ccySym), { color: "28547A", fill, align: AlignmentType.RIGHT }),
                    makeCell(`${rg.irrP50Pct}%`, { fill, align: AlignmentType.RIGHT }),
                    makeCell(`-${rg.intradayDdP50Pct}%`, { bold: true, color: "991B1B", fill, align: AlignmentType.RIGHT }),
                  ],
                });
              }),
            ],
          }),
        ]
      : []),
    ...(ctx.stressScenarios.length > 0
      ? [
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({
                children: [
                  makeCell("历史极端市场危机窗口", { bold: true, color: "FFFFFF", fill: FOREST }),
                  makeCell("组合区间累积回报", { bold: true, color: "FFFFFF", fill: FOREST, align: AlignmentType.RIGHT }),
                  makeCell("组合区间最大回撤", { bold: true, color: "FFFFFF", fill: FOREST, align: AlignmentType.RIGHT }),
                ],
              }),
              ...ctx.stressScenarios.map((sc, i) => {
                const fill = i % 2 === 0 ? IVORY : "FFFFFF";
                return new TableRow({
                  children: [
                    makeCell(sc.label, { bold: true, fill }),
                    makeCell(
                      sc.total_return_pct != null ? `${sc.total_return_pct >= 0 ? "+" : ""}${sc.total_return_pct}%` : "—",
                      {
                        bold: true,
                        color: (sc.total_return_pct || 0) >= 0 ? "166534" : "991B1B",
                        fill,
                        align: AlignmentType.RIGHT,
                      }
                    ),
                    makeCell(
                      sc.max_drawdown_pct != null ? `${sc.max_drawdown_pct}%` : "—",
                      { bold: true, color: "991B1B", fill, align: AlignmentType.RIGHT }
                    ),
                  ],
                });
              }),
            ],
          }),
        ]
      : []),

    // Chapter 06: Governance & Disclaimers
    makeSectionTitle("06", "后续陪伴纪律与重要合规声明"),
    makeBodyParagraph(
      `• 再平衡走廊纪律：严格执行年度或 ±5% 权益偏离逆向再平衡${ctx.rebalanceComparison && ctx.rebalanceComparison.gain > 0 ? `（预计较被动死拿额外增厚 ${fmtMoney(ctx.rebalanceComparison.gain, ctx.ccySym)} / +${ctx.rebalanceComparison.irrBps} bps/yr）` : ""}。\n` +
        `• 利率与通胀切换守则：${ctx.macroClockSummary} 若降息启动，中久期美债与 TIPS 释放资本利得而超短债票息随之下行；若通胀反复，则依托 TIPS 与实物/红利仓位维持购买力。\n` +
        `• 盘中深蹲事前契约：组合常态盘中峰值回撤预算约 -${ctx.intradayDdP50Pct}%（约 ${fmtMoney(ctx.intradayDdAmount, ctx.ccySym)}），极端市况优先动用货币/超短债票息及内生派息垫支取款，严禁在左侧情绪性止损。\n` +
        `• 顾问联系：${ctx.advisorName} 将持续为您跟踪组合漂移与宏观估值时钟变化。`
    ),
    new Paragraph({
      spacing: { before: 160 },
      shading: { type: ShadingType.CLEAR, color: "auto", fill: SUBTLE },
      children: [
        new TextRun({
          text:
            "重要合规提示：本建议书所载量化模拟与压力测试数据基于历史样本与前瞻资本市场假设推演，仅供资产配置研究与规划探讨之用，不构成任何证券买卖要约、保本承诺或监管牌照项下正式投资建议。市场有风险，过往表现不预示未来回报。",
          color: SLATE,
          size: 17,
        }),
      ],
    }),
  ];

  const doc = new Document({
    sections: [
      {
        properties: {},
        children,
      },
    ],
  });

  const buffer = await Packer.toBuffer(doc);
  return new Uint8Array(buffer);
}
