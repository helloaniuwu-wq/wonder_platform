import { HttpError } from "../../utils/auth";
import { getDividendMetrics, getHistoricalSeries, getMarketData } from "./dataProvider";
import {
  buildBenchmarkProxySeries,
  convertSeriesCurrency,
  getQuantBenchmarkSeries,
  resolveQuantFund,
} from "../quantStore";
import { getLatestMacroSnapshot } from "../macroStore";

export type MacroRegimeId = "baseline" | "rate_cut" | "stagflation" | "early_bear";
export type RebalanceMode = "annual" | "corridor" | "none";
export type AssetRoleKey =
  | "core"
  | "value_income"
  | "growth_satellite"
  | "stabilizer"
  | "cash_buffer"
  | "real_asset";

export interface OptimizationResult {
  allocations: Record<string, number>;
  expected_return: number;
  volatility: number;
  sharpe_ratio: number;
  dividend_yield: number;
  backtest: Array<{ date: string; value: number }>;
}

export interface MonteCarloSettings {
  capital: number;
  years: number;
  contribution?: number;
  contribution_start?: number;
  contribution_years?: number;
  withdrawal?: number;
  withdrawal_start?: number;
  withdrawal_end?: number;
  withdrawal_inflation?: boolean;
  withdrawal_2?: number;
  withdrawal_start_2?: number;
  withdrawal_end_2?: number;
  target?: number;
  inflation?: number;
  stress?: boolean;
  insurance_plan?: any[];
  insurance_alpha_low?: number;
  insurance_alpha_high?: number;
  cma_mode?: "forward_looking" | "shrunk" | "ltcma" | "raw";
  rebalance_mode?: RebalanceMode;
  regime_scenario?: MacroRegimeId;
  seed?: number;
}

export interface StrategyLabAnalysisResult {
  max_sharpe: OptimizationResult;
  min_volatility: OptimizationResult;
  risk_parity: OptimizationResult;
  all_regime?: OptimizationResult;
  custom_portfolio?: OptimizationResult;
  benchmark_history: Array<{ date: string; value: number }>;
  correlation_matrix: Array<{ asset1: string; asset2: string; value: number }>;
  asset_stats: Record<
    string,
    {
      expected_return: number;
      volatility: number;
      dividend_yield: number;
      name: string;
      asset_class?: string;
      raw_return?: number;
      raw_volatility?: number;
      slug?: string;
      code?: string;
      aia_code?: string | null;
      currency?: string;
      fee_pct?: number | null;
      data_tier?: string;
      ilas_platform?: string | null;
      is_proxy?: boolean;
      proxy_benchmark?: string | null;
      real_start_date?: string | null;
      backstitched_from?: string | null;
      real_years?: number;
      sample_confidence?: "high" | "medium" | "low";
      sample_confidence_label?: string;
      effective_history_weight?: number;
      asset_role?: AssetRoleKey;
      prior_category?: string;
      duration_years?: number;
    }
  >;
  valid_assets: string[];
  data_points: number;
  data_warnings: string[];
  sample_window?: {
    start_date: string;
    end_date: string;
    trading_days: number;
  };
  cma_mode?: "forward_looking" | "shrunk" | "ltcma" | "raw";
  base_currency?: string;
  macro_snapshot?: {
    as_of_date: string;
    us10y_yield: number | null;
    us3m_yield: number | null;
    spy_pe_pctile: number | null;
    spy_erp: number | null;
    gold_price: number | null;
    wti_oil_price: number | null;
    copper_gold_ratio: number | null;
    regime_flags: string[];
    source: string;
  };
  efficient_frontier?: Array<{
    vol: number;
    ret: number;
    sharpe: number;
    allocations?: Record<string, number>;
  }>;
  portfolio_diagnostics?: {
    max_drawdown: number;
    sortino_ratio: number;
    calmar_ratio: number;
    weighted_fee_pct: number | null;
    base_currency: string;
  };
  optimizer_diagnostics?: {
    recommended_mode: "all_regime";
    short_sample_assets: string[];
    proxy_assets: string[];
    rate_regime_note: string;
    weight_rationale: string[];
  };
  risk_contributions?: Record<string, number>;
  mc_target_label?: string;
  monte_carlo: {
    chart: Array<{
      year: number;
      p10: number;
      p25?: number;
      p50: number;
      p75?: number;
      p90: number;
      real_p50?: number | null;
      actual_draw_p10?: number;
      actual_draw_p50?: number;
      actual_draw_p90?: number;
      div_generated?: number;
      div_offset?: number;
      div_reinvested?: number;
      ins_cv_p50?: number;
      ins_cv_low?: number;
      ins_cv_high?: number;
      combined_p10?: number;
      combined_p50?: number;
      combined_p90?: number;
      combined_real_p50?: number;
    }>;
    success_rate: number | null;
    solvency_rate?: number | null;
    payment_rate: number | null;
    balance_drawdown: { p10: number; p50: number; p90: number };
    drawdown: { p10: number; p50: number; p90: number };
    intraday_drawdown?: {
      p10: number;
      p50: number;
      p90: number;
      p50_amount: number;
      p90_amount: number;
    };
    combined_drawdown?: { p10: number; p50: number; p90: number } | null;
    irr: { p10: number; p50: number; p90: number };
    insurance_stats?: {
      total_insurance_withdrawal: number;
      total_target_withdrawal: number;
      withdrawal_coverage_pct: number;
      avg_cv_at_year_end: { low: number; mid: number; high: number };
    } | null;
    stressed_volatility: number | null;
    active_regime?: MacroRegimeId;
    active_rebalance_mode?: RebalanceMode;
    rebalance_comparison?: {
      buy_and_hold_p50: number;
      annual_rebalance_p50: number;
      corridor_rebalance_p50: number;
      annual_vs_hold_gain: number;
      annual_vs_hold_irr_bps: number;
      buy_and_hold_p50_series: number[];
    };
    regime_comparison?: Array<{
      id: MacroRegimeId;
      label_zh: string;
      label_en: string;
      terminal_p50: number;
      terminal_real_p50: number;
      terminal_p10: number;
      irr_p50: number;
      intraday_dd_p50: number;
      success_rate: number | null;
    }>;
  };
}

export interface AssetClassPrior {
  class_key: string;
  class_name: string;
  expected_total_return: number; // 长期预期总收益率 (名义)
  expected_volatility: number;   // 长期预期年化波动率
  typical_dividend_yield: number;// 典型年化股息率
  asset_role: AssetRoleKey;
  duration_years: number;
}

export const CMA_PRIORS: Record<string, AssetClassPrior> = {
  US_TECH_GROWTH: {
    class_key: "US_TECH_GROWTH",
    class_name: "科技与成长股票",
    expected_total_return: 0.110, // 11.0%
    expected_volatility: 0.210,
    typical_dividend_yield: 0.007,
    asset_role: "growth_satellite",
    duration_years: 0,
  },
  US_BROAD_EQUITY: {
    class_key: "US_BROAD_EQUITY",
    class_name: "美股大盘宽基",
    expected_total_return: 0.098, // 9.8% (标普百年名义中枢)
    expected_volatility: 0.155,
    typical_dividend_yield: 0.015,
    asset_role: "core",
    duration_years: 0,
  },
  GLOBAL_VALUE_EQUITY: {
    class_key: "GLOBAL_VALUE_EQUITY",
    class_name: "全球价值因子股票",
    expected_total_return: 0.088, // 8.8%
    expected_volatility: 0.155,
    typical_dividend_yield: 0.026,
    asset_role: "core",
    duration_years: 0,
  },
  US_DIVIDEND_VALUE: {
    class_key: "US_DIVIDEND_VALUE",
    class_name: "美股高股息与价值",
    expected_total_return: 0.088, // 8.8%
    expected_volatility: 0.140,
    typical_dividend_yield: 0.033,
    asset_role: "value_income",
    duration_years: 0,
  },
  COVERED_CALL_INCOME: {
    class_key: "COVERED_CALL_INCOME",
    class_name: "备兑期权高现金流策略",
    expected_total_return: 0.082, // 8.2% (长期总回报略低于标的指数，高分红低资本利得)
    expected_volatility: 0.125,
    typical_dividend_yield: 0.080,
    asset_role: "value_income",
    duration_years: 0,
  },
  GLOBAL_DEVELOPED_EQUITY: {
    class_key: "GLOBAL_DEVELOPED_EQUITY",
    class_name: "成熟市场股票 (非美/欧日)",
    expected_total_return: 0.078, // 7.8%
    expected_volatility: 0.165,
    typical_dividend_yield: 0.032,
    asset_role: "core",
    duration_years: 0,
  },
  EMERGING_MARKETS_EQUITY: {
    class_key: "EMERGING_MARKETS_EQUITY",
    class_name: "新兴市场股票",
    expected_total_return: 0.085, // 8.5%
    expected_volatility: 0.205,
    typical_dividend_yield: 0.026,
    asset_role: "growth_satellite",
    duration_years: 0,
  },
  CHINA_EQUITY: {
    class_key: "CHINA_EQUITY",
    class_name: "中国核心资产 (A股/港股)",
    expected_total_return: 0.075, // 7.5%
    expected_volatility: 0.190,
    typical_dividend_yield: 0.035,
    asset_role: "value_income",
    duration_years: 0,
  },
  REITS_REAL_ESTATE: {
    class_key: "REITS_REAL_ESTATE",
    class_name: "房地产信托 (REITs)",
    expected_total_return: 0.080, // 8.0%
    expected_volatility: 0.180,
    typical_dividend_yield: 0.038,
    asset_role: "real_asset",
    duration_years: 0,
  },
  GOLD_COMMODITIES: {
    class_key: "GOLD_COMMODITIES",
    class_name: "实物黄金与大宗商品",
    expected_total_return: 0.058, // 5.8%
    expected_volatility: 0.155,
    typical_dividend_yield: 0.000,
    asset_role: "real_asset",
    duration_years: 0,
  },
  HIGH_YIELD_CREDIT: {
    class_key: "HIGH_YIELD_CREDIT",
    class_name: "高收益信用债",
    expected_total_return: 0.062, // 6.2%
    expected_volatility: 0.095,
    typical_dividend_yield: 0.060,
    asset_role: "value_income",
    duration_years: 3.8,
  },
  TIPS_INFLATION_BONDS: {
    class_key: "TIPS_INFLATION_BONDS",
    class_name: "通胀保值美债 (TIPS)",
    expected_total_return: 0.048, // 4.8%
    expected_volatility: 0.062,
    typical_dividend_yield: 0.024,
    asset_role: "stabilizer",
    duration_years: 6.8,
  },
  LONG_TREASURY: {
    class_key: "LONG_TREASURY",
    class_name: "超长期主权国债 (20Y+)",
    expected_total_return: 0.049, // 4.9%
    expected_volatility: 0.145,
    typical_dividend_yield: 0.038,
    asset_role: "stabilizer",
    duration_years: 16.5,
  },
  BROAD_BONDS: {
    class_key: "BROAD_BONDS",
    class_name: "综合投资级债券",
    expected_total_return: 0.045, // 4.5%
    expected_volatility: 0.058,
    typical_dividend_yield: 0.038,
    asset_role: "stabilizer",
    duration_years: 6.2,
  },
  CASH_EQUIVALENTS: {
    class_key: "CASH_EQUIVALENTS",
    class_name: "现金及货币市场",
    expected_total_return: 0.034, // 3.4% 跨周期中性短端收益锚
    expected_volatility: 0.015,
    typical_dividend_yield: 0.034,
    asset_role: "cash_buffer",
    duration_years: 0.4,
  },
  GLOBAL_EQUITY_GENERAL: {
    class_key: "GLOBAL_EQUITY_GENERAL",
    class_name: "全球通用权益资产",
    expected_total_return: 0.088,
    expected_volatility: 0.165,
    typical_dividend_yield: 0.020,
    asset_role: "core",
    duration_years: 0,
  },
};

export function createPrng(seed: number = 42) {
  let s = (seed >>> 0) || 42;
  return function next(): number {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function classifyAsset(isin: string, name?: string, meta?: any): AssetClassPrior {
  const upper = String(isin || "").toUpperCase().trim();
  const baseUpper = upper.replace(/\.(L|DE|AS|PA|SW|MI|TO|AX)$/, "");
  const rawName = String(meta?.name || name || "");
  const nameUpper = rawName.toUpperCase().trim();
  const metaClass = String(meta?.asset_class || "").toLowerCase().trim();

  // 1. 结构化类别优先：超短债 / 现金货币市场（必须在泛债券之前拦截，避免 IB01 被误归入中长债）
  if (
    metaClass === "cash" ||
    metaClass.includes("货币") ||
    metaClass.includes("现金") ||
    upper.startsWith("CASH_") ||
    ["BIL", "SGOV", "SHV", "ICSH", "GBIL", "BOXX", "USFR", "TFLO", "IB01", "IB0D", "IBTU", "TBIL", "CSH2", "XEON"].includes(baseUpper) ||
    nameUpper.includes("0-1YR") ||
    nameUpper.includes("0-3 MONTH") ||
    nameUpper.includes("1-3 MONTH") ||
    nameUpper.includes("MONEY MARKET") ||
    rawName.includes("美元现金") ||
    rawName.includes("美元現金") ||
    rawName.includes("货币") ||
    rawName.includes("超短债")
  ) {
    return CMA_PRIORS.CASH_EQUIVALENTS;
  }
  if (metaClass === "reit" || ["VNQ", "SCHH", "IYR", "XLRE", "REM"].includes(baseUpper) || nameUpper.includes("REIT") || rawName.includes("房地产")) {
    return CMA_PRIORS.REITS_REAL_ESTATE;
  }
  if (
    metaClass === "commodity" ||
    metaClass.includes("商品") ||
    metaClass.includes("黄金") ||
    ["GLD", "IAU", "SGOL", "BAR", "GLDM", "SGLD", "IGLN", "PHAU", "XGDU", "DBC"].includes(baseUpper) ||
    nameUpper.includes("GOLD") ||
    nameUpper.includes("COMMODIT") ||
    rawName.includes("黄金") ||
    rawName.includes("商品")
  ) {
    return CMA_PRIORS.GOLD_COMMODITIES;
  }
  if (
    ["JEPI", "JEPQ", "DIVO", "XYLD", "QYLD", "RYLD", "GPIQ", "GPIX", "SVOL", "SPYI", "QQQI", "JEPG"].includes(baseUpper) ||
    nameUpper.includes("PREMIUM INCOME") ||
    nameUpper.includes("COVERED CALL") ||
    rawName.includes("备兑") ||
    rawName.includes("收益及增长")
  ) {
    return CMA_PRIORS.COVERED_CALL_INCOME;
  }

  // 2. 债券 / 固收资产（区分高收益信用、TIPS 通胀保值、超长久期国债、综合/中久期投资级债）
  const isHighYield =
    ["HYG", "JNK", "USHY", "BKLN", "FALN", "ANGL", "IHYU"].includes(baseUpper) ||
    nameUpper.includes("HIGH YIELD") ||
    nameUpper.includes("JUNK") ||
    rawName.includes("高收益") ||
    rawName.includes("高息");
  if (isHighYield) return CMA_PRIORS.HIGH_YIELD_CREDIT;

  const isTips =
    ["IDTP", "ITPS", "TIP", "SCHP", "VTIP", "STIP"].includes(baseUpper) ||
    nameUpper.includes("TIPS") ||
    nameUpper.includes("INFLATION") ||
    rawName.includes("通胀保值") ||
    rawName.includes("抗通胀债");
  if (isTips) return CMA_PRIORS.TIPS_INFLATION_BONDS;

  const isLongTreasury =
    ["DTLA", "IDTL", "TLT", "EDV", "ZROZ"].includes(baseUpper) ||
    nameUpper.includes("20+YR") ||
    nameUpper.includes("20+") ||
    rawName.includes("超长期");
  if (isLongTreasury) return CMA_PRIORS.LONG_TREASURY;

  const isBondType =
    metaClass.includes("bond") ||
    metaClass.includes("fixed_income") ||
    metaClass.includes("fixed income") ||
    metaClass.includes("固定收益") ||
    metaClass.includes("债") ||
    nameUpper.includes("BOND") ||
    nameUpper.includes("TREASURY") ||
    nameUpper.includes("FIXED INCOME") ||
    nameUpper.includes("INCOME ETF") ||
    nameUpper.includes("GILT") ||
    nameUpper.includes("SOVEREIGN") ||
    rawName.includes("债券") ||
    rawName.includes("債券") ||
    rawName.includes("国债") ||
    rawName.includes("信用债") ||
    rawName.includes("固收") ||
    rawName.includes("固定收益");

  if (
    isBondType ||
    ["BND", "AGG", "IEF", "BNDX", "VGIT", "VTEB", "LQD", "GOVT", "SHY", "VDTA", "VDTY", "CBU0", "CBU7", "IDTM", "IBTM", "IBTA", "IBTS", "IDBT", "AGGU", "AGGG", "VAGU", "LQDE", "LQDA", "CORP"].includes(baseUpper)
  ) {
    return CMA_PRIORS.BROAD_BONDS;
  }

  // 3. 中国与香港市场资产（A股 / 港股 / 中概）
  if (
    upper.endsWith(".SZ") ||
    upper.endsWith(".SS") ||
    upper.endsWith(".HK") ||
    ["ASHR", "FXI", "KWEB", "MCHI", "CQQQ", "YINN"].includes(baseUpper) ||
    nameUpper.includes("CHINA") ||
    nameUpper.includes("HANG SENG") ||
    nameUpper.includes("CSI") ||
    nameUpper.includes("HK STOCK CONNECT") ||
    rawName.includes("中国") ||
    rawName.includes("恒生") ||
    rawName.includes("中证") ||
    rawName.includes("沪深") ||
    rawName.includes("A股") ||
    rawName.includes("港股")
  ) {
    return CMA_PRIORS.CHINA_EQUITY;
  }

  // 4. 科技与成长股票
  if (
    ["QQQ", "QQQM", "VUG", "XLK", "IYW", "SMH", "SOXX", "ARKK", "QTEC", "FDN", "IGV", "IWF", "CNDX", "EQAC", "EQQQ", "EQQU", "IUIT", "XNAS", "ANAU"].includes(baseUpper) ||
    nameUpper.includes("TECH") ||
    nameUpper.includes("NASDAQ") ||
    nameUpper.includes("GROWTH") ||
    nameUpper.includes("SEMICONDUCTOR") ||
    rawName.includes("科技") ||
    rawName.includes("纳斯达克") ||
    rawName.includes("半导体")
  ) {
    return CMA_PRIORS.US_TECH_GROWTH;
  }

  // 5. 全球价值因子（与港股/美股红利显式区隔，避免 IWVL 误加 HK_DEEP_VALUE）
  if (
    ["IWVL", "VHYA", "VHYL", "FUSD"].includes(baseUpper) ||
    nameUpper.includes("WORLD VALUE") ||
    nameUpper.includes("GLOBAL HIGH DIVIDEND") ||
    rawName.includes("全球价值")
  ) {
    return CMA_PRIORS.GLOBAL_VALUE_EQUITY;
  }

  // 6. 美股高股息与价值
  if (
    ["SCHD", "VYM", "VIG", "DGRO", "NOBL", "DVY", "HDV", "COWZ", "SDY", "IWD", "USSC", "ZPRV"].includes(baseUpper) ||
    nameUpper.includes("DIVIDEND") ||
    nameUpper.includes("VALUE") ||
    nameUpper.includes("EQUITY INCOME") ||
    rawName.includes("红利") ||
    rawName.includes("高股息") ||
    rawName.includes("价值")
  ) {
    return CMA_PRIORS.US_DIVIDEND_VALUE;
  }

  // 7. 美股宽基（优先于发达市场判定，避免 .L 后缀的爱尔兰 S&P 500 UCITS ETF 被误归为全球发达市场）
  if (
    [
      "SPY",
      "VOO",
      "IVV",
      "VTI",
      "ITOT",
      "DIA",
      "IWM",
      "RSP",
      "SCHX",
      "CSPX",
      "VUAA",
      "SPYL",
      "VUSD",
      "IUSA",
      "IDUS",
    ].includes(baseUpper) ||
    nameUpper.includes("S&P 500") ||
    nameUpper.includes("TOTAL STOCK") ||
    nameUpper.includes("RUSSELL") ||
    rawName.includes("标普500")
  ) {
    return CMA_PRIORS.US_BROAD_EQUITY;
  }

  // 8. 新兴市场与成熟市场
  if (["VWO", "EEM", "IEMG", "VFEA", "VFEM"].includes(baseUpper) || nameUpper.includes("EMERGING") || rawName.includes("新兴市场")) {
    return CMA_PRIORS.EMERGING_MARKETS_EQUITY;
  }
  if (
    ["EFV", "EFA", "VEA", "IEFA", "SCZ", "IWDA", "URTH", "EIMI", "VWRA", "VWRL"].includes(baseUpper) ||
    upper.endsWith(".T") ||
    nameUpper.includes("EAFE") ||
    nameUpper.includes("MSCI WORLD") ||
    nameUpper.includes("DEVELOPED") ||
    nameUpper.includes("EUROPE") ||
    rawName.includes("发达市场") ||
    rawName.includes("欧洲")
  ) {
    return CMA_PRIORS.GLOBAL_DEVELOPED_EQUITY;
  }

  return CMA_PRIORS.GLOBAL_EQUITY_GENERAL;
}

function calculateIrr(cashFlows: number[], years: number): number {
  if (!cashFlows || cashFlows.length === 0 || cashFlows.every((v) => v === 0)) return 0.0;
  const npv = (r: number) => {
    let total = 0;
    for (let i = 0; i < cashFlows.length; i++) {
      total += cashFlows[i] / Math.pow(1 + r, i);
    }
    return total;
  };

  let low = -0.99;
  let high = 2.0;
  for (let iter = 0; iter < 60; iter++) {
    const mid = (low + high) / 2;
    const val = npv(mid);
    if (Math.abs(val) < 1e-4) return mid;
    if (val > 0) {
      low = mid;
    } else {
      high = mid;
    }
  }
  return (low + high) / 2;
}

const EQUITY_PRIOR_KEYS = new Set([
  "US_TECH_GROWTH",
  "US_BROAD_EQUITY",
  "GLOBAL_VALUE_EQUITY",
  "US_DIVIDEND_VALUE",
  "COVERED_CALL_INCOME",
  "GLOBAL_DEVELOPED_EQUITY",
  "EMERGING_MARKETS_EQUITY",
  "CHINA_EQUITY",
  "REITS_REAL_ESTATE",
  "GLOBAL_EQUITY_GENERAL",
]);

const SOVEREIGN_BOND_PRIOR_KEYS = new Set([
  "BROAD_BONDS",
  "LONG_TREASURY",
  "TIPS_INFLATION_BONDS",
]);

const DEFENSIVE_PRIOR_KEYS = new Set([
  "CASH_EQUIVALENTS",
  "BROAD_BONDS",
  "LONG_TREASURY",
  "TIPS_INFLATION_BONDS",
  "GOLD_COMMODITIES",
]);

export function getStructuralPriorCorrelation(pA: AssetClassPrior, pB: AssetClassPrior): number {
  const kA = pA.class_key;
  const kB = pB.class_key;
  if (kA === kB) return 0.88;
  const eqA = EQUITY_PRIOR_KEYS.has(kA);
  const eqB = EQUITY_PRIOR_KEYS.has(kB);
  const sovA = SOVEREIGN_BOND_PRIOR_KEYS.has(kA);
  const sovB = SOVEREIGN_BOND_PRIOR_KEYS.has(kB);
  const cashA = kA === "CASH_EQUIVALENTS";
  const cashB = kB === "CASH_EQUIVALENTS";
  const goldA = kA === "GOLD_COMMODITIES";
  const goldB = kB === "GOLD_COMMODITIES";
  const hyA = kA === "HIGH_YIELD_CREDIT";
  const hyB = kB === "HIGH_YIELD_CREDIT";

  if (eqA && eqB) {
    const usA = kA.startsWith("US_");
    const usB = kB.startsWith("US_");
    if (usA && usB) return 0.84;
    if (kA === "CHINA_EQUITY" || kB === "CHINA_EQUITY") return 0.42;
    if (kA === "REITS_REAL_ESTATE" || kB === "REITS_REAL_ESTATE") return 0.62;
    return 0.72;
  }
  if ((eqA && sovB) || (eqB && sovA)) return -0.15;
  if ((eqA && cashB) || (eqB && cashA)) return 0.0;
  if ((eqA && goldB) || (eqB && goldA)) return 0.05;
  if ((eqA && hyB) || (eqB && hyA)) return 0.55;
  if (sovA && sovB) return 0.72;
  if ((sovA && cashB) || (sovB && cashA)) return 0.25;
  if ((sovA && goldB) || (sovB && goldA)) return 0.15;
  if ((hyA && sovB) || (hyB && sovA)) return 0.45;
  return 0.15;
}

interface RegimeAdjustedInputs {
  mu: Float64Array;
  cov: Float64Array;
  rf: number;
  earlyBearShock: boolean;
}

function buildRegimeInputs(
  regime: MacroRegimeId,
  baseMu: Float64Array,
  baseCov: Float64Array,
  priors: AssetClassPrior[],
  baseRf: number
): RegimeAdjustedInputs {
  const n = priors.length;
  const mu = baseMu.slice();
  const cov = baseCov.slice();
  if (regime === "baseline") {
    return { mu, cov, rf: baseRf, earlyBearShock: false };
  }

  let rf = baseRf;
  let covMult = 1.0;
  let sovEqCorrShift = 0;

  if (regime === "rate_cut") {
    rf = Math.max(0.012, baseRf - 0.015);
    sovEqCorrShift = -0.08;
    for (let i = 0; i < n; i++) {
      const k = priors[i].class_key;
      if (k === "LONG_TREASURY") mu[i] += 0.026;
      else if (k === "BROAD_BONDS") mu[i] += 0.016;
      else if (k === "TIPS_INFLATION_BONDS") mu[i] += 0.011;
      else if (k === "CASH_EQUIVALENTS") mu[i] = Math.max(0.015, mu[i] - 0.012);
      else if (k === "REITS_REAL_ESTATE") mu[i] += 0.010;
      else if (k === "GOLD_COMMODITIES") mu[i] += 0.008;
      else if (k === "US_TECH_GROWTH") mu[i] += 0.003;
      else if (k === "US_DIVIDEND_VALUE" || k === "GLOBAL_VALUE_EQUITY") mu[i] -= 0.006;
      else if (EQUITY_PRIOR_KEYS.has(k)) mu[i] -= 0.004;
    }
  } else if (regime === "stagflation") {
    rf = baseRf + 0.008;
    covMult = 1.18 * 1.18;
    for (let i = 0; i < n; i++) {
      const k = priors[i].class_key;
      if (k === "TIPS_INFLATION_BONDS") mu[i] += 0.012;
      else if (k === "GOLD_COMMODITIES") mu[i] += 0.024;
      else if (k === "CASH_EQUIVALENTS") mu[i] += 0.008;
      else if (k === "LONG_TREASURY") mu[i] -= 0.022;
      else if (k === "BROAD_BONDS") mu[i] -= 0.010;
      else if (k === "US_TECH_GROWTH") mu[i] -= 0.024;
      else if (k === "US_BROAD_EQUITY" || k === "GLOBAL_DEVELOPED_EQUITY" || k === "GLOBAL_EQUITY_GENERAL") mu[i] -= 0.015;
      else if (k === "REITS_REAL_ESTATE") mu[i] -= 0.012;
      else if (k === "US_DIVIDEND_VALUE" || k === "GLOBAL_VALUE_EQUITY" || k === "CHINA_EQUITY") mu[i] -= 0.004;
    }
  } else if (regime === "early_bear") {
    covMult = 1.15 * 1.15;
    for (let i = 0; i < n; i++) {
      const k = priors[i].class_key;
      if (k === "BROAD_BONDS" || k === "LONG_TREASURY" || k === "TIPS_INFLATION_BONDS" || k === "GOLD_COMMODITIES") {
        mu[i] += 0.008;
      } else if (EQUITY_PRIOR_KEYS.has(k) || k === "HIGH_YIELD_CREDIT") {
        mu[i] -= 0.028;
      }
    }
  }

  if (covMult !== 1.0) {
    for (let idx = 0; idx < cov.length; idx++) cov[idx] *= covMult;
  }
  if (sovEqCorrShift !== 0) {
    for (let i = 0; i < n; i++) {
      const sI = Math.sqrt(Math.max(1e-6, cov[i * n + i]));
      for (let j = i + 1; j < n; j++) {
        const kI = priors[i].class_key;
        const kJ = priors[j].class_key;
        if ((EQUITY_PRIOR_KEYS.has(kI) && SOVEREIGN_BOND_PRIOR_KEYS.has(kJ)) ||
            (EQUITY_PRIOR_KEYS.has(kJ) && SOVEREIGN_BOND_PRIOR_KEYS.has(kI))) {
          const sJ = Math.sqrt(Math.max(1e-6, cov[j * n + j]));
          const oldCorr = cov[i * n + j] / (sI * sJ);
          const nextCorr = Math.max(-0.55, Math.min(0.85, oldCorr + sovEqCorrShift));
          const nv = nextCorr * sI * sJ;
          cov[i * n + j] = nv;
          cov[j * n + i] = nv;
        }
      }
    }
  }
  return { mu, cov, rf, earlyBearShock: regime === "early_bear" };
}

function choleskyDecompose(covFlat: Float64Array, k: number): Float64Array {
  const L = new Float64Array(k * k);
  let maxDiag = 0;
  for (let i = 0; i < k; i++) {
    if (covFlat[i * k + i] > maxDiag) maxDiag = covFlat[i * k + i];
  }
  if (maxDiag <= 1e-12) {
    return L; // 零波动率确定性场景（例如单元测试 flat portfolio），保持精确 L=0
  }
  let jitter = 0;
  for (let attempt = 0; attempt < 4; attempt++) {
    L.fill(0);
    let ok = true;
    for (let i = 0; i < k; i++) {
      for (let j = 0; j <= i; j++) {
        let sum = covFlat[i * k + j] + (i === j ? jitter : 0);
        for (let m = 0; m < j; m++) {
          sum -= L[i * k + m] * L[j * k + m];
        }
        if (i === j) {
          if (sum < 0) {
            if (Math.abs(sum) < 1e-12 && covFlat[i * k + i] <= 1e-12) {
              L[i * k + j] = 0;
            } else {
              ok = false;
              break;
            }
          } else {
            L[i * k + j] = Math.sqrt(sum);
          }
        } else {
          L[i * k + j] = L[j * k + j] > 1e-9 ? sum / L[j * k + j] : 0;
        }
      }
      if (!ok) break;
    }
    if (ok) return L;
    jitter = jitter === 0 ? 1e-5 : jitter * 10;
  }
  // 极端退化情况安全退回对角标准差阵
  L.fill(0);
  for (let i = 0; i < k; i++) {
    L[i * k + i] = Math.sqrt(Math.max(0, covFlat[i * k + i]));
  }
  return L;
}

export class StrategyLab {
  db: D1Database;

  constructor(db: D1Database) {
    this.db = db;
  }

  async runAnalysis(
    isins: string[],
    daysBack: number = 1825,
    maxWeight: number = 0.35,
    customWeights?: Record<string, number>,
    mcSettings?: MonteCarloSettings,
    riskFreeRate?: number,
    cmaMode: "forward_looking" | "shrunk" | "ltcma" | "raw" = "forward_looking",
    baseCurrency: string = "USD"
  ): Promise<StrategyLabAnalysisResult> {
    if (!isins.length || new Set(isins).size !== isins.length) throw new HttpError(400, "请选择不重复的资产");
    if (customWeights) {
      const weights = isins.map(id => Number(customWeights?.[id] ?? 0));
      const sum = weights.reduce((s,v) => s + v, 0);
      if (Object.keys(customWeights).some(id => !isins.includes(id)) ||
          weights.some(v => !Number.isFinite(v) || v < 0) ||
          (Math.abs(sum - 1) > 1e-6 && Math.abs(sum - 100) > 1e-6)) {
        throw new HttpError(400, "请核对资产及权重，合计须为 100%");
      }
      customWeights = Object.fromEntries(isins.map((id,i) => [id, weights[i] / sum]));
    }
    if (!Number.isFinite(maxWeight) || maxWeight > 1 || maxWeight * isins.length < 1 - 1e-9) {
      throw new HttpError(400, "当前基金数量与单只权重上限无法组成 100%，请增加基金或调整上限");
    }
    const warnings: string[] = [];
    const targetCcy = String(baseCurrency || "USD").toUpperCase();
    const macroSnap = await getLatestMacroSnapshot(this.db);
    const liveRfRate =
      riskFreeRate != null && Number.isFinite(riskFreeRate) && riskFreeRate > 0
        ? riskFreeRate
        : (macroSnap.us3m_yield ?? 4.25) / 100;
    // 动态美股估值拖拽：结合实盘 PE 分位与 ERP 水平调整前瞻预期收益
    const spyPctile = macroSnap.spy_pe_pctile ?? 75;
    const usValuationAdj =
      spyPctile >= 85 ? -0.015 : spyPctile >= 75 ? -0.01 : spyPctile >= 60 ? -0.005 : spyPctile <= 30 ? 0.005 : 0.0;
    const macroCashFloor = Math.max(0.015, Math.min(0.06, (macroSnap.us3m_yield ?? 4.0) / 100));
    // 去重 + 去空：前端允许重复添加同一 ISIN，重复会让权重字典塌缩成负权重
    isins = Array.from(
      new Set((isins || []).map((s) => String(s || "").trim()).filter((s) => s.length > 0))
    );
    if (!isins || isins.length === 0) {
      throw new Error("请选择至少一项资产进行分析");
    }

    // 1. 获取各资产的总回报历史日线数据（优先 D1 压缩时序，并统一换算至目标基准币种）
    const rawSeriesMap: Record<string, Record<string, number>> = {};
    const quantMetaMap: Record<string, any> = {};
    const proxyMetaMap: Record<string, { proxyLabel: string; feeDragPct: number }> = {};

    await Promise.all(
      isins.map(async (isin) => {
        try {
          const qFund = await resolveQuantFund(this.db, isin);
          if (qFund) quantMetaMap[isin] = qFund;
          let series = await getHistoricalSeries(this.db, isin, daysBack, true);
          if (series && Object.keys(series).length >= 20) {
            const srcCcy = qFund?.currency || "USD";
            if (srcCcy !== targetCcy && targetCcy !== "NATIVE") {
              series = await convertSeriesCurrency(this.db, series, srcCcy, targetCcy);
            }
            rawSeriesMap[isin] = series;
          } else {
            // 对标基准指数代理补齐（避免将 Tier U / 离岸基金从组合中剔除导致权重失真）
            const proxy = await buildBenchmarkProxySeries(
              this.db,
              qFund || { code: isin, name: isin },
              daysBack,
              targetCcy
            );
            if (proxy && Object.keys(proxy.series).length >= 20) {
              rawSeriesMap[isin] = proxy.series;
              proxyMetaMap[isin] = { proxyLabel: proxy.proxyLabel, feeDragPct: proxy.feeDragPct };
              warnings.push(
                `资产 ${qFund ? `${qFund.code} (${qFund.name})` : isin} 暂无直连日线数据，已自动采用对标基准 [${proxy.proxyLabel}]${proxy.feeDragPct > 0 ? `（含 ${proxy.feeDragPct}% 年费率校准）` : ""}代理补齐历史序列，保留其组合权重。`
              );
            } else {
              warnings.push(`资产 ${qFund ? `${qFund.code} (${qFund.name})` : isin} 历史数据不足（少于 20 个交易日），已从组合中剔除。`);
            }
          }
        } catch (e: any) {
          warnings.push(`获取资产 ${isin} 历史数据失败: ${e.message}`);
        }
      })
    );

    const validIsins = isins.filter((id) => Boolean(rawSeriesMap[id]));

    if (validIsins.length !== isins.length) {
      const missing = isins.filter(id => !rawSeriesMap[id]);
      throw new HttpError(422, "以下资产历史数据不足或暂不可用，请重试或手动移除后重新测算：" + missing.join(", "));
    }

    // 1.5 消除「木桶短板截断效应」：若个别次新基金成立时间显著晚于组合其他资产（>90天），
    // 在其成立日前按同赛道基准收益率无缝回溯拼接，保留 100% 真实存续期行情
    const sortedDatesByIsin: Record<string, string[]> = {};
    let earliestStart = "9999-12-31";
    for (const isin of validIsins) {
      const ds = Object.keys(rawSeriesMap[isin] || {}).sort();
      sortedDatesByIsin[isin] = ds;
      if (ds.length > 0 && ds[0] < earliestStart) {
        earliestStart = ds[0];
      }
    }
    const earliestMs = Date.parse(`${earliestStart}T00:00:00Z`);
    const backstitchMetaMap: Record<string, { realStartDate: string; proxyLabel: string }> = {};

    await Promise.all(
      validIsins.map(async (isin) => {
        if (proxyMetaMap[isin]) return; // 已是全段代理，无需再拼
        const ds = sortedDatesByIsin[isin];
        if (!ds || ds.length === 0) return;
        const firstRealDate = ds[0];
        const firstRealMs = Date.parse(`${firstRealDate}T00:00:00Z`);
        if (!Number.isFinite(earliestMs) || !Number.isFinite(firstRealMs)) return;
        if (firstRealMs - earliestMs <= 90 * 86400 * 1000) return;

        const qFund = quantMetaMap[isin];
        try {
          const proxy = await buildBenchmarkProxySeries(
            this.db,
            qFund || { code: isin, name: isin },
            daysBack,
            targetCcy
          );
          if (!proxy || Object.keys(proxy.series).length < 20) return;
          const proxyDates = Object.keys(proxy.series).sort();
          if (proxyDates[0] >= firstRealDate) return;

          // 查找首个重叠锚点（优先 real 首日起的重叠日，其次代理末个 <= firstRealDate 的点）
          let anchorReal = rawSeriesMap[isin][firstRealDate];
          let anchorProxy = proxy.series[firstRealDate];
          if (!(anchorProxy > 0)) {
            for (const d of ds) {
              if (proxy.series[d] && proxy.series[d] > 0) {
                anchorReal = rawSeriesMap[isin][d];
                anchorProxy = proxy.series[d];
                break;
              }
            }
          }
          if (!(anchorProxy > 0)) {
            for (let k = proxyDates.length - 1; k >= 0; k--) {
              const d = proxyDates[k];
              if (d <= firstRealDate && proxy.series[d] > 0) {
                anchorProxy = proxy.series[d];
                break;
              }
            }
          }
          if (!(anchorReal > 0) || !(anchorProxy > 0)) return;

          const scale = anchorReal / anchorProxy;
          let addedCount = 0;
          for (const d of proxyDates) {
            if (d >= firstRealDate) break;
            if (d < earliestStart) continue;
            const pv = proxy.series[d];
            if (pv > 0) {
              rawSeriesMap[isin][d] = Math.round(pv * scale * 1e6) / 1e6;
              addedCount++;
            }
          }
          if (addedCount >= 20) {
            backstitchMetaMap[isin] = { realStartDate: firstRealDate, proxyLabel: proxy.proxyLabel };
            const label = qFund ? `${qFund.code} (${qFund.name})` : isin;
            warnings.push(
              `资产 ${label} 成立于 ${firstRealDate}，为避免截断组合跨周期样本，其成立前区间已按对标基准 [${proxy.proxyLabel}]${proxy.feeDragPct > 0 ? `（含 ${proxy.feeDragPct}% 年费率校准）` : ""} 无缝回溯拼接（保留 ${firstRealDate} 后 100% 真实行情）。`
            );
          }
        } catch {
          // ignore backstitch error and fall back gracefully
        }
      })
    );

    // 2. 日期求交集对齐
    let commonDates = Object.keys(rawSeriesMap[validIsins[0]] || {});
    for (let i = 1; i < validIsins.length; i++) {
      const datesSet = new Set(Object.keys(rawSeriesMap[validIsins[i]] || {}));
      commonDates = commonDates.filter((d) => datesSet.has(d));
    }
    commonDates.sort();

    if (commonDates.length < 30) {
      // 若强交集过短，退化为拥有最长交易日资产的日期列表，其余资产采用最近有效值填充 (ffill)
      let longestIsin = validIsins[0];
      for (const isin of validIsins) {
        if (
          Object.keys(rawSeriesMap[isin] || {}).length >
          Object.keys(rawSeriesMap[longestIsin] || {}).length
        ) {
          longestIsin = isin;
        }
      }
      commonDates = Object.keys(rawSeriesMap[longestIsin] || {}).sort();
    }

    const alignedPrices: Record<string, number[]> = {};
    for (const isin of validIsins) {
      const s = rawSeriesMap[isin];
      let lastPrice = 0;
      alignedPrices[isin] = commonDates.map((d) => {
        if (s[d] && s[d] > 0) {
          lastPrice = s[d];
        }
        return lastPrice;
      });
    }

    const numDays = commonDates.length;
    const returnsMatrix: Record<string, number[]> = {};
    for (const isin of validIsins) {
      const p = alignedPrices[isin];
      const rets: number[] = [];
      for (let i = 1; i < p.length; i++) {
        rets.push(p[i - 1] > 0 ? (p[i] - p[i - 1]) / p[i - 1] : 0);
      }
      returnsMatrix[isin] = rets;
    }

    const tradingDays = Math.max(1, numDays - 1);

    // 3. 计算单资产均值、波动率与协方差矩阵（结合大类资产长期基准进行收缩校准）
    // 默认采用 forward_looking 模式：前瞻宏观利率与估值时钟校准
    const effectiveCmaMode = mcSettings?.cma_mode || cmaMode || "forward_looking";
    const meanReturns: Record<string, number> = {};
    const vols: Record<string, number> = {};
    const assetStats: Record<string, any> = {};

    // 并行预取各资产名称与分红率：命中量化库静态元数据或已知不派息基金时直接短路，避免串行触发 Yahoo / D1 重复查询
    const assetDividendInfoList = await Promise.all(
      validIsins.map(async (isin) => {
        const qMeta = quantMetaMap[isin];
        let assetName = qMeta?.name || isin;
        let divYield = 0;
        const isNonDistributing =
          ["BOXX"].includes(isin.toUpperCase()) ||
          (qMeta &&
            (qMeta.is_distributing === false || qMeta.is_distributing === 0) &&
            /(Acc|Accumulat|累積|累积|不派息)/i.test(
              `${qMeta.name || ""} ${qMeta.commentary || ""} ${(qMeta.tags || []).join(" ")}`
            ));

        if (isNonDistributing) {
          return { isin, assetName, divYield: 0 };
        }
        if (
          qMeta &&
          typeof qMeta.div_yield_ttm === "number" &&
          qMeta.div_yield_ttm > 0 &&
          qMeta.div_yield_ttm < 0.2
        ) {
          return { isin, assetName, divYield: Math.min(0.18, qMeta.div_yield_ttm) };
        }
        if (qMeta && qMeta.latest_nav && qMeta.latest_nav > 0) {
          try {
            const dm = await getDividendMetrics(this.db, isin);
            divYield = Math.max(0, Math.min(0.18, (dm.trailing_sum || 0) / qMeta.latest_nav));
          } catch {
            // ignore
          }
          return { isin, assetName, divYield };
        }

        try {
          const md = await getMarketData(this.db, isin);
          if (md && md.name) assetName = md.name;
          if (md && md.price > 0) {
            const dm = await getDividendMetrics(this.db, isin);
            divYield = Math.max(0, Math.min(0.18, (dm.trailing_sum || 0) / md.price));
          }
        } catch {
          // ignore
        }

        if (divYield === 0 && qMeta && typeof qMeta.div_yield_ttm === "number" && qMeta.div_yield_ttm > 0) {
          divYield = Math.max(0, Math.min(0.18, qMeta.div_yield_ttm));
        }
        return { isin, assetName, divYield };
      })
    );
    const assetDividendInfoMap = new Map(assetDividendInfoList.map((item) => [item.isin, item]));

    const priorMap: Record<string, AssetClassPrior> = {};
    const shortSampleAssets: string[] = [];
    const proxyAssetsList: string[] = [];
    const live3mYield = Math.max(0.005, Math.min(0.08, (macroSnap.us3m_yield ?? 4.0) / 100));
    const live10yYield = Math.max(0.01, Math.min(0.08, (macroSnap.us10y_yield ?? 4.2) / 100));
    const rShortNeutral = 0.0325;
    const r10yNeutral = 0.0385;

    for (const isin of validIsins) {
      const r = returnsMatrix[isin];
      const meanDaily = r.reduce((a, b) => a + b, 0) / tradingDays;
      const sampleAnnualReturn = meanDaily * 252;
      const varianceDaily =
        r.reduce((acc, v) => acc + Math.pow(v - meanDaily, 2), 0) / Math.max(1, tradingDays - 1);
      const sampleAnnualVol = Math.sqrt(varianceDaily * 252);

      const qMeta = quantMetaMap[isin];
      const divInfo = assetDividendInfoMap.get(isin);
      const assetName = divInfo?.assetName || qMeta?.name || isin;
      const divYield = divInfo?.divYield || 0;

      // 获取资产大类基准先验 (CMA Prior) 与真实样本年限
      const prior = classifyAsset(isin, assetName, qMeta);
      priorMap[isin] = prior;

      const isFullProxy = Boolean(proxyMetaMap[isin]);
      const realPoints = isFullProxy ? 0 : sortedDatesByIsin[isin]?.length || tradingDays;
      const realYears = Math.round((realPoints / 252) * 100) / 100;
      const sampleConfidence: "high" | "medium" | "low" =
        isFullProxy || realYears < 3 ? "low" : realYears >= 10 ? "high" : "medium";
      const sampleConfidenceLabel =
        sampleConfidence === "high"
          ? `跨周期实盘 (${realYears}年)`
          : sampleConfidence === "medium"
            ? `单周期校准 (${realYears}年)`
            : isFullProxy
              ? "代理基准序列"
              : `短样本锚定 (${realYears}年)`;

      if (isFullProxy) proxyAssetsList.push(qMeta?.code || isin);
      else if (realYears < 7) shortSampleAssets.push(`${qMeta?.code || isin}(${realYears.toFixed(1)}年)`);

      const feePctNum = typeof qMeta?.fee_pct === "number" ? Number(qMeta.fee_pct) : 0;
      const excessFeeDrag = Math.max(0, feePctNum / 100 - 0.0015);
      const isSovereignOrCash =
        prior.class_key === "CASH_EQUIVALENTS" || SOVEREIGN_BOND_PRIOR_KEYS.has(prior.class_key);
      const isBondOrCash = isSovereignOrCash || prior.class_key === "HIGH_YIELD_CREDIT";

      // 1. 计算跨周期 + 利率估值前瞻先验收益 (macroPriorReturn)
      let macroPriorReturn = prior.expected_total_return - excessFeeDrag;
      if (effectiveCmaMode === "forward_looking") {
        if (prior.class_key === "CASH_EQUIVALENTS") {
          // 超短债/货币存在降息再投资衰减：锚定 35% 当期短端利率 + 65% 中性短端利率
          macroPriorReturn = 0.35 * live3mYield + 0.65 * rShortNeutral - excessFeeDrag;
        } else if (prior.class_key === "BROAD_BONDS") {
          // 中久期国债/综合债：反映 10Y 票息、久期滚降 (+25bps) 与向中性利率回归增益
          const structuralBondYield =
            live10yYield + 0.0025 + 0.35 * (live10yYield - r10yNeutral) - excessFeeDrag;
          macroPriorReturn =
            divYield > 0.02 ? 0.8 * structuralBondYield + 0.2 * Math.min(0.075, divYield) : structuralBondYield;
        } else if (prior.class_key === "LONG_TREASURY") {
          macroPriorReturn =
            live10yYield + 0.0035 + 0.60 * (live10yYield - r10yNeutral) - excessFeeDrag;
        } else if (prior.class_key === "TIPS_INFLATION_BONDS") {
          const realAnchor = Math.max(0.015, live10yYield - 0.0235);
          macroPriorReturn =
            realAnchor + 0.0235 + 0.30 * (live10yYield - r10yNeutral) - excessFeeDrag;
        } else if (prior.class_key === "HIGH_YIELD_CREDIT") {
          const hyAnchor = Math.max(
            prior.expected_total_return,
            live10yYield + 0.012 + 0.25 * (live10yYield - r10yNeutral)
          );
          macroPriorReturn =
            (divYield > 0.03 ? 0.7 * hyAnchor + 0.3 * Math.min(0.085, divYield) : hyAnchor) - excessFeeDrag;
        } else if (prior.class_key === "US_TECH_GROWTH" || prior.class_key === "US_BROAD_EQUITY") {
          macroPriorReturn = prior.expected_total_return + usValuationAdj - excessFeeDrag;
        } else if (prior.class_key === "GLOBAL_VALUE_EQUITY" || prior.class_key === "US_DIVIDEND_VALUE") {
          macroPriorReturn =
            prior.expected_total_return + (spyPctile >= 75 ? 0.004 : 0) - excessFeeDrag;
        } else if (prior.class_key === "CHINA_EQUITY") {
          const hkLift = macroSnap.regime_flags.includes("HK_DEEP_VALUE") ? 0.012 : 0;
          macroPriorReturn = prior.expected_total_return + hkLift - excessFeeDrag;
        }
      }

      // 2. 动态决定历史样本权重 wHist + 短样本幸存者偏差 Alpha 折扣
      let effectiveHistWeight = 0;
      if (effectiveCmaMode === "raw") {
        effectiveHistWeight = 1.0;
      } else if (effectiveCmaMode === "ltcma") {
        effectiveHistWeight = 0.0;
      } else if (isFullProxy || realYears < 3) {
        effectiveHistWeight = 0.0;
      } else if (effectiveCmaMode === "forward_looking") {
        if (isSovereignOrCash) {
          // 过去5年包含40年罕见急加息冲击，主权/短债严禁以负价格趋势外推，历史权重封顶12%
          effectiveHistWeight = Math.min(0.12, 0.03 + 0.09 * Math.min(1, (realYears - 3) / 9));
        } else {
          effectiveHistWeight = Math.min(0.30, 0.08 + 0.22 * Math.min(1, (realYears - 3) / 9));
        }
      } else {
        // shrunk
        effectiveHistWeight = Math.min(0.45, 0.15 + 0.30 * Math.min(1, (realYears - 3) / 9));
      }

      let adjustedSampleReturn = sampleAnnualReturn;
      if (
        effectiveHistWeight > 0 &&
        effectiveCmaMode !== "raw" &&
        realYears < 7 &&
        sampleAnnualReturn > macroPriorReturn
      ) {
        // 幸存者/顺风周期正 Alpha 折扣：未经历完整衰退/加息检验的短样本超额收益打45折
        adjustedSampleReturn = macroPriorReturn + 0.45 * (sampleAnnualReturn - macroPriorReturn);
      }

      let finalAnnualReturn =
        effectiveHistWeight * adjustedSampleReturn + (1 - effectiveHistWeight) * macroPriorReturn;

      let finalAnnualVol = sampleAnnualVol;
      if (effectiveCmaMode === "raw") {
        finalAnnualVol = sampleAnnualVol;
      } else if (effectiveCmaMode === "ltcma") {
        finalAnnualVol = prior.expected_volatility;
      } else {
        const wVol = isFullProxy || realYears < 3 ? 0.25 : isBondOrCash ? 0.45 : 0.65;
        finalAnnualVol = Math.sqrt(
          wVol * sampleAnnualVol * sampleAnnualVol +
            (1 - wVol) * prior.expected_volatility * prior.expected_volatility
        );
      }

      // 合理性走廊约束，避免个别异常资产产生崩塌
      finalAnnualReturn = Math.max(-0.15, Math.min(0.25, finalAnnualReturn));
      finalAnnualVol = Math.max(0.01, Math.min(0.50, finalAnnualVol));

      meanReturns[isin] = finalAnnualReturn;
      vols[isin] = finalAnnualVol;

      assetStats[isin] = {
        expected_return: Math.round(finalAnnualReturn * 10000) / 10000,
        volatility: Math.round(finalAnnualVol * 10000) / 10000,
        dividend_yield: Math.round(divYield * 10000) / 10000,
        name: qMeta?.name || assetName,
        asset_class: qMeta?.asset_class || prior.class_name,
        raw_return: Math.round(sampleAnnualReturn * 10000) / 10000,
        raw_volatility: Math.round(sampleAnnualVol * 10000) / 10000,
        ...(qMeta
          ? {
              slug: qMeta.slug,
              code: qMeta.code,
              aia_code: qMeta.aia_code,
              currency: qMeta.currency,
              fee_pct: qMeta.fee_pct,
              data_tier: qMeta.data_tier,
              ilas_platform: qMeta.ilas_platform,
            }
          : {}),
        is_proxy: isFullProxy,
        proxy_benchmark: proxyMetaMap[isin]?.proxyLabel || backstitchMetaMap[isin]?.proxyLabel || null,
        real_start_date: sortedDatesByIsin[isin]?.[0] || commonDates[0] || null,
        backstitched_from: backstitchMetaMap[isin]?.realStartDate || null,
        real_years: realYears,
        sample_confidence: sampleConfidence,
        sample_confidence_label: sampleConfidenceLabel,
        effective_history_weight: Math.round(effectiveHistWeight * 1000) / 1000,
        asset_role: prior.asset_role,
        prior_category: prior.class_key,
        duration_years: prior.duration_years,
      };
    }

    // 协方差与相关系数矩阵（Ledoit-Wolf 跨周期结构先验收缩，消除 2022 股债同跌相关性扭曲）
    const covMatrix: Record<string, Record<string, number>> = {};
    const corrList: Array<{ asset1: string; asset2: string; value: number }> = [];
    const nAssets = validIsins.length;
    const dailyMeans = new Float64Array(nAssets);
    const sumSqDevs = new Float64Array(nAssets);
    const returnsArrs = validIsins.map((isin) => returnsMatrix[isin]);
    for (let i = 0; i < nAssets; i++) {
      covMatrix[validIsins[i]] = {};
      const rI = returnsArrs[i];
      let s = 0;
      for (let t = 0; t < tradingDays; t++) s += rI[t];
      const m = s / tradingDays;
      dailyMeans[i] = m;
      let ss = 0;
      for (let t = 0; t < tradingDays; t++) {
        const d = rI[t] - m;
        ss += d * d;
      }
      sumSqDevs[i] = ss;
    }

    const corrGrid = new Float64Array(nAssets * nAssets);
    const dof = Math.max(1, tradingDays - 1);
    for (let i = 0; i < nAssets; i++) {
      const a = validIsins[i];
      const rA = returnsArrs[i];
      const mA = dailyMeans[i];
      const varA = sumSqDevs[i];
      const lowConfA = assetStats[a]?.sample_confidence === "low";
      for (let j = i; j < nAssets; j++) {
        const b = validIsins[j];
        let effectiveCorr = 1.0;
        if (i !== j) {
          const rB = returnsArrs[j];
          const mB = dailyMeans[j];
          const varB = sumSqDevs[j];
          let covSum = 0;
          for (let t = 0; t < tradingDays; t++) {
            covSum += (rA[t] - mA) * (rB[t] - mB);
          }
          const covDaily = covSum / dof;
          const denom = Math.sqrt(varA * varB);
          const corrVal =
            denom > 0 ? covDaily / (Math.sqrt(varA / dof) * Math.sqrt(varB / dof)) : 1.0;
          const sampleCorr = Math.min(1.0, Math.max(-1.0, corrVal));
          const priorCorr = getStructuralPriorCorrelation(priorMap[a], priorMap[b]);
          const lowConfPair = lowConfA || assetStats[b]?.sample_confidence === "low";
          const wPriorCorr =
            effectiveCmaMode === "raw"
              ? 0.0
              : effectiveCmaMode === "ltcma"
                ? 1.0
                : lowConfPair
                  ? 0.65
                  : 0.40;
          effectiveCorr = Math.min(0.98, Math.max(-0.90, (1 - wPriorCorr) * sampleCorr + wPriorCorr * priorCorr));
        }
        corrGrid[i * nAssets + j] = effectiveCorr;
        corrGrid[j * nAssets + i] = effectiveCorr;
        const covVal = effectiveCorr * vols[a] * vols[b];
        covMatrix[a][b] = covVal;
        covMatrix[b][a] = covVal;
      }
    }
    for (let i = 0; i < nAssets; i++) {
      const a = validIsins[i];
      for (let j = 0; j < nAssets; j++) {
        corrList.push({
          asset1: a,
          asset2: validIsins[j],
          value: Math.round(corrGrid[i * nAssets + j] * 100) / 100,
        });
      }
    }

    // 4. 辅助函数：计算组合收益、波动率与回测净值曲线
    const evaluatePortfolio = (weights: Record<string, number>) => {
      const wArr = new Float64Array(nAssets);
      let pRet = 0;
      let pDivYield = 0;
      for (let i = 0; i < nAssets; i++) {
        const isin = validIsins[i];
        const wi = weights[isin] || 0;
        wArr[i] = wi;
        pRet += wi * meanReturns[isin];
        pDivYield += wi * (assetStats[isin]?.dividend_yield || 0);
      }

      let pVar = 0;
      for (let i = 0; i < nAssets; i++) {
        const wi = wArr[i];
        const rowA = covMatrix[validIsins[i]];
        let rowSum = 0;
        for (let j = 0; j < nAssets; j++) {
          rowSum += wArr[j] * rowA[validIsins[j]];
        }
        pVar += wi * rowSum;
      }
      const pVol = Math.sqrt(Math.max(1e-6, pVar));
      const sharpe = (pRet - liveRfRate) / pVol;

      // 历史回测曲线（基准 10,000，预分配数组避免 hash lookup 与动态扩容）
      const backtest: Array<{ date: string; value: number }> =
        commonDates.length > 0 ? new Array(commonDates.length) : [];
      let nav = 10000;
      if (commonDates.length > 0) {
        backtest[0] = { date: commonDates[0], value: nav };
        for (let t = 0; t < tradingDays; t++) {
          let dayRet = 0;
          for (let i = 0; i < nAssets; i++) {
            dayRet += wArr[i] * returnsArrs[i][t];
          }
          nav *= 1 + dayRet;
          backtest[t + 1] = {
            date: commonDates[t + 1],
            value: Math.round(nav * 100) / 100,
          };
        }
      }

      return {
        allocations: weights,
        expected_return: Math.round(pRet * 10000) / 10000,
        volatility: Math.round(pVol * 10000) / 10000,
        sharpe_ratio: Math.round(sharpe * 100) / 100,
        dividend_yield: Math.round(Math.max(0, Math.min(0.15, pDivYield)) * 10000) / 10000,
        backtest,
      };
    };

    // 5. 组合优化搜索 (Float64Array 向量化 Monte Carlo Dirichlet sampling + All-Regime 全周期稳健优化)
    let bestSharpeVal = -999;
    let minVolVal = 999;
    let bestAllRegimeVal = -999;
    const bestSharpeVec = new Float64Array(nAssets);
    const minVolVec = new Float64Array(nAssets);
    const bestAllRegimeVec = new Float64Array(nAssets);

    const trials = Math.min(1200, Math.max(700, nAssets * 150));
    const maxBound = Math.min(1.0, Math.max(1.0 / nAssets, maxWeight));
    // 上限若不可行（n × cap < 1），退化为等权
    const feasibleCap = maxBound * nAssets >= 1 - 1e-9 ? maxBound : 1.0;

    const muArr = new Float64Array(nAssets);
    const covFlat = new Float64Array(nAssets * nAssets);
    const priorsArr: AssetClassPrior[] = new Array(nAssets);
    const isDefensiveMask = new Uint8Array(nAssets);
    const isEquityMask = new Uint8Array(nAssets);
    const isSovereignMask = new Uint8Array(nAssets);
    let defensiveCount = 0;
    let equityCount = 0;
    for (let i = 0; i < nAssets; i++) {
      const a = validIsins[i];
      muArr[i] = meanReturns[a];
      priorsArr[i] = priorMap[a];
      if (DEFENSIVE_PRIOR_KEYS.has(priorsArr[i].class_key)) {
        isDefensiveMask[i] = 1;
        defensiveCount++;
      }
      if (EQUITY_PRIOR_KEYS.has(priorsArr[i].class_key)) {
        isEquityMask[i] = 1;
        equityCount++;
      }
      if (SOVEREIGN_BOND_PRIOR_KEYS.has(priorsArr[i].class_key)) {
        isSovereignMask[i] = 1;
      }
      for (let j = 0; j < nAssets; j++) {
        covFlat[i * nAssets + j] = covMatrix[a][validIsins[j]];
      }
    }

    const defFloor =
      defensiveCount > 0 && equityCount > 0
        ? Math.min(0.20, defensiveCount * feasibleCap * 0.8)
        : 0;
    const regimeRateCut = buildRegimeInputs("rate_cut", muArr, covFlat, priorsArr, liveRfRate);
    const regimeStag = buildRegimeInputs("stagflation", muArr, covFlat, priorsArr, liveRfRate);
    const regimeEarlyBear = buildRegimeInputs("early_bear", muArr, covFlat, priorsArr, liveRfRate);

    /**
     * 把任意权重向量原地投影到 { w: Σw = 1, 0 ≤ w_i ≤ cap } 上，零堆对象分配。
     */
    const projectToCappedSimplexInPlace = (w: Float64Array, capped: Uint8Array, cap: number): void => {
      capped.fill(0);
      for (let iter = 0; iter < nAssets + 2; iter++) {
        let excess = 0;
        for (let i = 0; i < nAssets; i++) {
          if (!capped[i] && w[i] > cap + 1e-12) {
            excess += w[i] - cap;
            w[i] = cap;
            capped[i] = 1;
          }
        }
        if (excess <= 1e-12) break;

        let freeSum = 0;
        let freeCnt = 0;
        for (let i = 0; i < nAssets; i++) {
          if (!capped[i]) {
            freeSum += w[i];
            freeCnt++;
          }
        }
        if (freeCnt === 0) break;
        if (freeSum <= 1e-12) {
          const add = excess / freeCnt;
          for (let i = 0; i < nAssets; i++) {
            if (!capped[i]) w[i] += add;
          }
        } else {
          const ratio = excess / freeSum;
          for (let i = 0; i < nAssets; i++) {
            if (!capped[i]) w[i] += w[i] * ratio;
          }
        }
      }
      let total = 0;
      for (let i = 0; i < nAssets; i++) total += w[i];
      if (total > 0) {
        const inv = 1 / total;
        for (let i = 0; i < nAssets; i++) w[i] *= inv;
      } else {
        const eq = 1 / nAssets;
        for (let i = 0; i < nAssets; i++) w[i] = eq;
      }
    };

    const projectToCappedSimplex = (raw: number[], cap: number): Record<string, number> => {
      const w = Float64Array.from(raw);
      const capped = new Uint8Array(nAssets);
      projectToCappedSimplexInPlace(w, capped, cap);
      const out: Record<string, number> = {};
      for (let i = 0; i < nAssets; i++) out[validIsins[i]] = w[i];
      return out;
    };

    const vecToRecord = (w: Float64Array): Record<string, number> => {
      const out: Record<string, number> = {};
      for (let i = 0; i < nAssets; i++) out[validIsins[i]] = w[i];
      return out;
    };

    // 格式化百分比分配
    const cleanWeights = (w: Record<string, number>) => {
      const res: Record<string, number> = {};
      let sum = 0;
      for (const isin of validIsins) {
        const val = Math.round((w[isin] || 0) * 1000) / 1000;
        res[isin] = val;
        sum += val;
      }
      // 调整舍入漂移，使总和严格等于 1.0；
      // 漂移补给当前权重最小、且加完不越界的那一项，避免把某只资产顶过 max_weight。
      const drift = Math.round((1.0 - sum) * 1000) / 1000;
      if (validIsins.length > 0 && Math.abs(drift) > 0) {
        const sorted = [...validIsins].sort((a, b) => res[a] - res[b]);
        const target = sorted.find((isin) => res[isin] + drift <= feasibleCap + 1e-9) || sorted[0];
        res[target] = Math.round((res[target] + drift) * 1000) / 1000;
      }
      return res;
    };

    const scoreWeightsVec = (
      w: Float64Array
    ): { vol: number; ret: number; sharpe: number; allRegimeScore: number } => {
      let pRet = 0;
      let pRetCut = 0;
      let pRetStag = 0;
      let pRetBear = 0;
      let pVar = 0;
      let wSq = 0;
      let defW = 0;
      let wEq = 0;
      let wSov = 0;
      for (let i = 0; i < nAssets; i++) {
        const wi = w[i];
        wSq += wi * wi;
        if (isDefensiveMask[i]) defW += wi;
        if (isEquityMask[i]) wEq += wi;
        else if (isSovereignMask[i]) wSov += wi;
        pRet += wi * muArr[i];
        pRetCut += wi * regimeRateCut.mu[i];
        pRetStag += wi * regimeStag.mu[i];
        pRetBear += wi * regimeEarlyBear.mu[i];
        const rowOff = i * nAssets;
        let rowSum = 0;
        for (let j = 0; j < nAssets; j++) {
          rowSum += w[j] * covFlat[rowOff + j];
        }
        pVar += wi * rowSum;
      }
      const pVol = Math.sqrt(Math.max(1e-6, pVar));
      const sharpe = (pRet - liveRfRate) / pVol;
      // 解析近似各剧本组合波动率（避免每次试验重算 3 次 N×N 矩阵乘法）
      const cutVarAdj = Math.max(1e-6, pVar - 0.003 * wEq * wSov);
      const srCut = (pRetCut - regimeRateCut.rf) / Math.sqrt(cutVarAdj);
      const srStag = (pRetStag - regimeStag.rf) / (pVol * 1.18);
      const srBear = (pRetBear - regimeEarlyBear.rf) / (pVol * 1.15);
      const defPenalty = defFloor > 0 && defW < defFloor ? 12 * (defFloor - defW) : 0;
      const allRegimeScore =
        0.45 * sharpe + 0.25 * srCut + 0.15 * srStag + 0.15 * srBear - 0.22 * wSq - defPenalty;
      return { vol: pVol, ret: pRet, sharpe, allRegimeScore };
    };

    // 同步采样有效前沿候选点（仅存储 Float64Array，最终 <=20 个前沿点才转为字典）
    const frontierCandidates: Array<{
      vol: number;
      ret: number;
      sharpe: number;
      vec: Float64Array;
    }> = [];

    const workW = new Float64Array(nAssets);
    const workCapped = new Uint8Array(nAssets);

    for (let t = 0; t < trials; t++) {
      // Dirichlet(1,...,1) 随机分配
      let sumRaw = 0;
      for (let i = 0; i < nAssets; i++) {
        const v = -Math.log(Math.random() + 1e-12);
        workW[i] = v;
        sumRaw += v;
      }
      const invSum = 1 / sumRaw;
      for (let i = 0; i < nAssets; i++) workW[i] *= invSum;
      projectToCappedSimplexInPlace(workW, workCapped, feasibleCap);

      const scored = scoreWeightsVec(workW);
      if (t % 4 === 0) {
        frontierCandidates.push({ vol: scored.vol, ret: scored.ret, sharpe: scored.sharpe, vec: workW.slice() });
      }

      if (scored.sharpe > bestSharpeVal) {
        bestSharpeVal = scored.sharpe;
        bestSharpeVec.set(workW);
      }
      if (scored.vol < minVolVal) {
        minVolVal = scored.vol;
        minVolVec.set(workW);
      }
      if (scored.allRegimeScore > bestAllRegimeVal) {
        bestAllRegimeVal = scored.allRegimeScore;
        bestAllRegimeVec.set(workW);
      }
    }

    // 构造最高收益上限锚点与 MinVol → MaxSharpe → MaxRet 凸组合包络点，使前沿更平滑准确
    const sortedIndicesByRet = Array.from({ length: nAssets }, (_, i) => i).sort(
      (a, b) => muArr[b] - muArr[a]
    );
    const maxRetVec = new Float64Array(nAssets);
    let remWeight = 1.0;
    for (const idx of sortedIndicesByRet) {
      const take = Math.min(feasibleCap, remWeight);
      maxRetVec[idx] = take;
      remWeight = Math.max(0, remWeight - take);
    }

    const anchorPairs: Array<[Float64Array, Float64Array]> = [
      [minVolVec.slice(), bestSharpeVec.slice()],
      [bestSharpeVec.slice(), maxRetVec],
    ];
    for (const [wA, wB] of anchorPairs) {
      for (let step = 0; step <= 20; step++) {
        const lam = step / 20;
        const oneMinus = 1 - lam;
        for (let i = 0; i < nAssets; i++) {
          workW[i] = oneMinus * wA[i] + lam * wB[i];
        }
        projectToCappedSimplexInPlace(workW, workCapped, feasibleCap);
        const scored = scoreWeightsVec(workW);
        frontierCandidates.push({ vol: scored.vol, ret: scored.ret, sharpe: scored.sharpe, vec: workW.slice() });
        if (scored.sharpe > bestSharpeVal) {
          bestSharpeVal = scored.sharpe;
          bestSharpeVec.set(workW);
        }
        if (scored.vol < minVolVal) {
          minVolVal = scored.vol;
          minVolVec.set(workW);
        }
        if (scored.allRegimeScore > bestAllRegimeVal) {
          bestAllRegimeVal = scored.allRegimeScore;
          bestAllRegimeVec.set(workW);
        }
      }
    }

    // 提炼 20 点严格单调递增的有效前沿包络线（每点附带干净的配置比例）
    const efficientFrontier: Array<{
      vol: number;
      ret: number;
      sharpe: number;
      allocations: Record<string, number>;
    }> = [];
    if (frontierCandidates.length > 0) {
      let minV = Infinity;
      let maxV = -Infinity;
      for (const pt of frontierCandidates) {
        if (pt.vol < minV) minV = pt.vol;
        if (pt.vol > maxV) maxV = pt.vol;
      }
      const buckets = 20;
      const step = Math.max(1e-5, (maxV - minV) / buckets);
      const bestPerBucket: Array<{
        vol: number;
        ret: number;
        sharpe: number;
        vec: Float64Array;
      } | null> = new Array(buckets).fill(null);
      for (const pt of frontierCandidates) {
        const idx = Math.min(buckets - 1, Math.floor((pt.vol - minV) / step));
        if (!bestPerBucket[idx] || pt.ret > bestPerBucket[idx]!.ret) {
          bestPerBucket[idx] = pt;
        }
      }
      let runningBestRet = -Infinity;
      for (const pt of bestPerBucket) {
        if (pt && pt.ret >= runningBestRet) {
          runningBestRet = pt.ret;
          efficientFrontier.push({
            vol: Math.round(pt.vol * 10000) / 10000,
            ret: Math.round(pt.ret * 10000) / 10000,
            sharpe: Math.round(pt.sharpe * 100) / 100,
            allocations: cleanWeights(vecToRecord(pt.vec)),
          });
        }
      }
    }

    const maxSharpe = evaluatePortfolio(cleanWeights(vecToRecord(bestSharpeVec)));
    const minVol = evaluatePortfolio(cleanWeights(vecToRecord(minVolVec)));
    const allRegime = evaluatePortfolio(cleanWeights(vecToRecord(bestAllRegimeVec)));

    // 6. 风险平价 (Risk Parity) 组合
    // 逆波动率加权作为稳健风险平价近似
    const invVolAlloc: Record<string, number> = {};
    let sumInvVol = 0;
    for (const isin of validIsins) {
      const iv = 1.0 / Math.max(0.01, vols[isin]);
      invVolAlloc[isin] = iv;
      sumInvVol += iv;
    }
    for (const isin of validIsins) {
      invVolAlloc[isin] = invVolAlloc[isin] / sumInvVol;
    }
    // 风险平价同样受 max_weight 约束，否则会出现单资产 60%+ 越界配置
    const riskParity = evaluatePortfolio(
      cleanWeights(projectToCappedSimplex(validIsins.map((i) => invVolAlloc[i]), feasibleCap))
    );

    // 7. 用户自定义权重组合 (Custom Portfolio)
    let customPortfolio: OptimizationResult | undefined = undefined;
    if (customWeights && Object.keys(customWeights).length > 0) {
      const cAlloc: Record<string, number> = {};
      let cSum = 0;
      for (const isin of validIsins) {
        const rawW = Number(customWeights[isin] || 0);
        const wVal = rawW > 1.0 ? rawW / 100 : rawW;
        cAlloc[isin] = wVal;
        cSum += wVal;
      }
      if (cSum > 0) {
        for (const isin of validIsins) cAlloc[isin] = cAlloc[isin] / cSum;
      } else {
        validIsins.forEach((isin) => (cAlloc[isin] = 1.0 / validIsins.length));
      }
      customPortfolio = evaluatePortfolio(cleanWeights(cAlloc));
    }

    // 8. 标杆指数基准回测 (SPY / Benchmark)：优先复用已有 USD 序列或 D1 wq_benchmark_series，避免触发多余外部 HTTP 抓取
    const benchmarkHistory: Array<{ date: string; value: number }> = [];
    try {
      let spySeries: Record<string, number> | null =
        rawSeriesMap["SPY"] && targetCcy === "USD" ? rawSeriesMap["SPY"] : null;

      if (!spySeries) {
        const bmSpy = await getQuantBenchmarkSeries(this.db, "SPY");
        if (bmSpy && bmSpy.dates.length >= 20) {
          const cutoffDate = new Date(Date.now() - Math.max(30, daysBack) * 86400_000)
            .toISOString()
            .slice(0, 10);
          const allMap: Record<string, number> = {};
          const filteredMap: Record<string, number> = {};
          for (let i = 0; i < bmSpy.dates.length; i++) {
            const d = bmSpy.dates[i];
            const v = bmSpy.adj_close[i] ?? bmSpy.close[i];
            if (d && d > "1990-01-01" && typeof v === "number" && v > 0) {
              allMap[d] = v;
              if (d >= cutoffDate) filteredMap[d] = v;
            }
          }
          const chosen = Object.keys(filteredMap).length >= 30 ? filteredMap : allMap;
          if (Object.keys(chosen).length >= 20) {
            spySeries = chosen;
          }
        }
      }

      if (!spySeries || Object.keys(spySeries).length < 20) {
        spySeries = await getHistoricalSeries(this.db, "SPY", daysBack);
      }

      if (spySeries && Object.keys(spySeries).length > 20) {
        let spyStart = 0;
        let lastSpy = 0;
        for (const d of commonDates) {
          if (spySeries[d] && spySeries[d] > 0) lastSpy = spySeries[d];
          if (spyStart === 0 && lastSpy > 0) spyStart = lastSpy;
          benchmarkHistory.push({
            date: d,
            value: spyStart > 0 ? Math.round((10000 * lastSpy) / spyStart) : 10000,
          });
        }
      }
    } catch {
      // ignore
    }

    // 容灾兜底：若 SPY 暂缺，使用等权资产基准填充
    if (benchmarkHistory.length === 0 && commonDates.length > 0) {
      const eqWeights: Record<string, number> = {};
      validIsins.forEach((i) => (eqWeights[i] = 1.0 / validIsins.length));
      const eqEval = evaluatePortfolio(eqWeights);
      benchmarkHistory.push(...eqEval.backtest);
    }

    // 9. 蒙特卡洛多路径财富推演 (多资产 Cholesky + 均值回归阻尼 + 再平衡增益 + 四大宏观剧本)
    const targetPortfolio = customPortfolio || maxSharpe;
    const mcTargetLabel = customPortfolio ? "custom_portfolio" : "max_sharpe";

    const simulation = simulateCashFlows(targetPortfolio, validIsins, assetStats, mcSettings, {
      muByIsin: meanReturns,
      covMatrix,
      priorsByIsin: priorMap,
      riskFreeRate: liveRfRate,
    });

    const spread10y3mBps = Math.round((live10yYield - live3mYield) * 10000);
    const rateRegimeNote =
      live10yYield >= 0.04
        ? `当前 10Y 美债基准 ${(live10yYield * 100).toFixed(2)}%（3M 短端 ${(live3mYield * 100).toFixed(2)}%，利差 ${spread10y3mBps}bps）：短债面临降息再投资下行风险，中久期国债与 TIPS 具备更高跨周期锁息与降息资本利得保护。`
        : `当前 10Y 美债基准 ${(live10yYield * 100).toFixed(2)}%（3M 短端 ${(live3mYield * 100).toFixed(2)}%）：固收票息垫较薄，久期保护需严控久期错配与通胀抬头风险。`;

    const weightRationale: string[] = [];
    if (shortSampleAssets.length > 0) {
      weightRationale.push(
        `短样本校正：${shortSampleAssets.join("、")} 实盘年限不足 7 年，已自动降低历史权重并对正超额收益打 45 折，防止单边牛市历史误导。`
      );
    }
    if (proxyAssetsList.length > 0) {
      weightRationale.push(
        `代理基准校准：${proxyAssetsList.join("、")} 使用基准索引序列并强制 100% 锚定跨周期先验，剔除历史拟合噪声。`
      );
    }
    const maxSharpeCashOrBondLow =
      Object.entries(maxSharpe.allocations)
        .filter(([k]) => SOVEREIGN_BOND_PRIOR_KEYS.has(priorMap[k]?.class_key || ""))
        .reduce((s, [, w]) => s + w, 0) < 0.08 &&
      validIsins.some((k) => SOVEREIGN_BOND_PRIOR_KEYS.has(priorMap[k]?.class_key || ""));
    if (maxSharpeCashOrBondLow) {
      weightRationale.push(
        `周期警示：「最大夏普」倾向压低名义久期债券；推荐参考「全周期稳健 (All-Regime)」方案以保留降息衰退与通胀双重对冲底仓。`
      );
    } else {
      weightRationale.push(
        `跨周期平衡：「全周期稳健 (All-Regime)」联合考核常态、降息衰退、滞胀加息与前3年熊市四大剧本，避免在单一宏观环境中失衡。`
      );
    }

    const optimizerDiagnostics: StrategyLabAnalysisResult["optimizer_diagnostics"] = {
      recommended_mode: "all_regime",
      short_sample_assets: shortSampleAssets,
      proxy_assets: proxyAssetsList,
      rate_regime_note: rateRegimeNote,
      weight_rationale: weightRationale,
    };

    // 风险贡献度：RC_i = w_i · (Σw)_i / σ_p
    const riskContributions: Record<string, number> = {};
    try {
      const w = targetPortfolio.allocations;
      let totalRc = 0;
      const rawRc: Record<string, number> = {};
      for (const a of validIsins) {
        let marginal = 0;
        for (const b of validIsins) marginal += (w[b] || 0) * covMatrix[a][b];
        rawRc[a] = (w[a] || 0) * marginal;
        totalRc += rawRc[a];
      }
      for (const a of validIsins) {
        riskContributions[a] = totalRc > 0 ? Math.round((rawRc[a] / totalRc) * 1000) / 1000 : 0;
      }
    } catch {
      // ignore
    }

    // 组合级量化诊断（最大回撤、Sortino、Calmar、加权年费率）
    let portMaxDd = 0;
    let portSortino = 0;
    let portCalmar = 0;
    let weightedFeePct: number | null = null;
    try {
      let peak = 0;
      const dailyRets: number[] = [];
      for (let i = 0; i < targetPortfolio.backtest.length; i++) {
        const v = targetPortfolio.backtest[i].value;
        if (v > peak) peak = v;
        if (peak > 0) {
          const dd = (v - peak) / peak;
          if (dd < portMaxDd) portMaxDd = dd;
        }
        if (i > 0 && targetPortfolio.backtest[i - 1].value > 0) {
          dailyRets.push(v / targetPortfolio.backtest[i - 1].value - 1);
        }
      }
      if (dailyRets.length > 20) {
        const rfD = liveRfRate / 252;
        const downSq = dailyRets.reduce((acc, r) => acc + Math.pow(Math.min(0, r - rfD), 2), 0) / dailyRets.length;
        const downVol = Math.sqrt(downSq * 252);
        if (downVol > 1e-6) {
          portSortino = (targetPortfolio.expected_return - liveRfRate) / downVol;
        }
      }
      if (Math.abs(portMaxDd) > 1e-6) {
        portCalmar = targetPortfolio.expected_return / Math.abs(portMaxDd);
      }
      let feeWeightCovered = 0;
      let feeSum = 0;
      for (const isin of validIsins) {
        const fp = assetStats[isin]?.fee_pct;
        if (typeof fp === "number" && fp >= 0) {
          const w = targetPortfolio.allocations[isin] || 0;
          feeSum += w * fp;
          feeWeightCovered += w;
        }
      }
      if (feeWeightCovered > 0.25) {
        weightedFeePct = Math.round((feeSum / feeWeightCovered) * 100) / 100;
      }
    } catch {
      // ignore
    }

    return {
      max_sharpe: maxSharpe,
      min_volatility: minVol,
      risk_parity: riskParity,
      all_regime: allRegime,
      ...(customPortfolio ? { custom_portfolio: customPortfolio } : {}),
      benchmark_history: benchmarkHistory,
      correlation_matrix: corrList,
      asset_stats: assetStats,
      valid_assets: validIsins,
      data_points: tradingDays,
      data_warnings: warnings,
      sample_window: {
        start_date: commonDates[0] || "",
        end_date: commonDates[commonDates.length - 1] || "",
        trading_days: tradingDays,
      },
      cma_mode: effectiveCmaMode,
      base_currency: targetCcy,
      macro_snapshot: {
        as_of_date: macroSnap.as_of_date,
        us10y_yield: macroSnap.us10y_yield,
        us3m_yield: macroSnap.us3m_yield,
        spy_pe_pctile: macroSnap.spy_pe_pctile,
        spy_erp: macroSnap.spy_erp,
        gold_price: macroSnap.gold_price,
        wti_oil_price: macroSnap.wti_oil_price,
        copper_gold_ratio: macroSnap.copper_gold_ratio,
        regime_flags: macroSnap.regime_flags,
        source: macroSnap.source,
      },
      efficient_frontier: efficientFrontier,
      portfolio_diagnostics: {
        max_drawdown: Math.round(portMaxDd * 10000) / 10000,
        sortino_ratio: Math.round(portSortino * 100) / 100,
        calmar_ratio: Math.round(portCalmar * 100) / 100,
        weighted_fee_pct: weightedFeePct,
        base_currency: targetCcy,
      },
      optimizer_diagnostics: optimizerDiagnostics,
      risk_contributions: riskContributions,
      mc_target_label: mcTargetLabel,
      monte_carlo: simulation,
    };
  }
}

export interface SimulateCashFlowsContext {
  muByIsin?: Record<string, number>;
  covMatrix?: Record<string, Record<string, number>>;
  priorsByIsin?: Record<string, AssetClassPrior>;
  riskFreeRate?: number;
}

const REGIME_LABELS: Record<MacroRegimeId, { zh: string; en: string }> = {
  baseline: { zh: "跨周期常态基准", en: "Cross-Cycle Baseline" },
  rate_cut: { zh: "降息避险 / 增长放缓", en: "Rate-Cut / Slowdown" },
  stagflation: { zh: "二次通胀 / 滞胀加息", en: "Stagflation / Re-Hike" },
  early_bear: { zh: "前3年深度熊市冲击", en: "3-Year Early Bear" },
};

export function simulateCashFlows(
    targetPortfolio: Pick<OptimizationResult, "volatility" | "expected_return" | "allocations">,
    validIsins: string[],
    assetStats: Record<string, { dividend_yield?: number | null; expected_return?: number | null; volatility?: number | null; prior_category?: string | null }>,
    mcSettings?: MonteCarloSettings,
    multiAssetContext?: SimulateCashFlowsContext
): StrategyLabAnalysisResult["monte_carlo"] {
    const mcYears = Math.min(40, Math.max(1, Math.floor(Number(mcSettings?.years || 15))));
    const mcCapital = Number(mcSettings?.capital || 1000000);
    const mcContribution = Number(mcSettings?.contribution || 0);
    const mcContributionStart = Number(mcSettings?.contribution_start || 1);
    const mcContributionYears = Number(mcSettings?.contribution_years || 100);
    const mcWithdrawal = Number(mcSettings?.withdrawal || 0);
    const mcWithdrawalStart = Number(mcSettings?.withdrawal_start || 1);
    const mcWithdrawalEnd = Number(mcSettings?.withdrawal_end || 100);
    const mcWithdrawal2 = Number(mcSettings?.withdrawal_2 || 0);
    const mcWithdrawalStart2 = Number(mcSettings?.withdrawal_start_2 || 1);
    const mcWithdrawalEnd2 = Number(mcSettings?.withdrawal_end_2 || 100);
    const mcWithdrawalInflation = Boolean(mcSettings?.withdrawal_inflation);
    const mcTargetGoal = Number(mcSettings?.target || 0);
    const mcInflation = Math.max(0, Number(mcSettings?.inflation || 0)) / 100;
    const mcStress = Boolean(mcSettings?.stress);
    const activeRegime: MacroRegimeId = mcSettings?.regime_scenario || "baseline";
    const activeRebalanceMode: RebalanceMode = mcSettings?.rebalance_mode || "annual";

    const insurancePlan =
      Array.isArray(mcSettings?.insurance_plan) && mcSettings!.insurance_plan!.length > 0
        ? mcSettings!.insurance_plan!
        : null;
    const alphaLow = Number(mcSettings?.insurance_alpha_low ?? 0.8) || 0.8;
    const alphaHigh = Number(mcSettings?.insurance_alpha_high ?? 1.2) || 1.2;

    // 准备多资产 Cholesky 模型向量与协方差（缺省回退单资产合成口径）
    let activeIsins = validIsins.filter((isin) => (targetPortfolio.allocations[isin] || 0) > 1e-4);
    const useMultiAsset = Boolean(multiAssetContext?.muByIsin && multiAssetContext?.covMatrix && activeIsins.length > 0);
    let K = useMultiAsset ? activeIsins.length : 1;
    let weightsVec = new Float64Array(K);
    let baseMuVec = new Float64Array(K);
    let baseDivVec = new Float64Array(K);
    let baseCovFlat = new Float64Array(K * K);
    let activePriors: AssetClassPrior[] = new Array(K);

    let portfolioDivYield = 0;
    for (const isin of validIsins) {
      portfolioDivYield += (targetPortfolio.allocations[isin] || 0) * (assetStats[isin]?.dividend_yield || 0);
    }
    portfolioDivYield = Math.max(0, Math.min(0.15, portfolioDivYield));

    if (useMultiAsset && multiAssetContext?.muByIsin && multiAssetContext?.covMatrix) {
      let wSum = 0;
      for (let i = 0; i < K; i++) {
        const isin = activeIsins[i];
        weightsVec[i] = Math.max(0, targetPortfolio.allocations[isin] || 0);
        wSum += weightsVec[i];
      }
      if (wSum > 0) {
        for (let i = 0; i < K; i++) weightsVec[i] /= wSum;
      } else {
        for (let i = 0; i < K; i++) weightsVec[i] = 1 / K;
      }
      for (let i = 0; i < K; i++) {
        const a = activeIsins[i];
        baseMuVec[i] = multiAssetContext.muByIsin[a] ?? targetPortfolio.expected_return;
        baseDivVec[i] = Math.max(0, Math.min(0.18, assetStats[a]?.dividend_yield || 0));
        activePriors[i] =
          multiAssetContext.priorsByIsin?.[a] ||
          CMA_PRIORS[assetStats[a]?.prior_category || ""] ||
          classifyAsset(a);
        for (let j = 0; j < K; j++) {
          const b = activeIsins[j];
          baseCovFlat[i * K + j] =
            multiAssetContext.covMatrix[a]?.[b] ??
            (i === j ? Math.pow(targetPortfolio.volatility, 2) : 0);
        }
      }
    } else {
      activeIsins = ["PORTFOLIO"];
      K = 1;
      weightsVec = Float64Array.from([1.0]);
      baseMuVec = Float64Array.from([targetPortfolio.expected_return]);
      baseDivVec = Float64Array.from([portfolioDivYield]);
      baseCovFlat = Float64Array.from([Math.max(0, targetPortfolio.volatility * targetPortfolio.volatility)]);
      activePriors = [CMA_PRIORS.GLOBAL_EQUITY_GENERAL];
    }

    const baseRfRate = multiAssetContext?.riskFreeRate ?? 0.04;
    const numSims = 1000; // 500 组 Antithetic 对偶降方差路径（统计学方差等效 >3,000 条独立随机路径）
    const stride = mcYears + 1;
    const hasWithdrawal = mcWithdrawal > 0 || mcWithdrawal2 > 0;
    const hasDiv = portfolioDivYield > 0 || baseDivVec.some((v) => v > 0);
    const seed = typeof mcSettings?.seed === "number" ? mcSettings.seed : 42;

    const targetDrawOfYear = (y: number): number => {
      const inflFactor = mcWithdrawalInflation ? Math.pow(1 + mcInflation, y - 1) : 1.0;
      let draw = 0;
      if (y >= mcWithdrawalStart && y <= mcWithdrawalEnd) draw += mcWithdrawal * inflFactor;
      if (y >= mcWithdrawalStart2 && y <= mcWithdrawalEnd2) draw += mcWithdrawal2 * inflFactor;
      return draw;
    };

    const yearlyCont = new Float64Array(stride);
    const yearlyTargetDraw = new Float64Array(stride);
    for (let y = 1; y <= mcYears; y++) {
      yearlyCont[y] = y >= mcContributionStart && y <= mcContributionYears ? mcContribution : 0;
      yearlyTargetDraw[y] = hasWithdrawal ? targetDrawOfYear(y) : 0;
    }

    const sortedQuantile = (sorted: Float64Array, q: number): number => {
      const len = sorted.length;
      if (len === 0) return 0;
      const pos = (len - 1) * q;
      const lo = Math.floor(pos);
      const hi = Math.ceil(pos);
      if (lo === hi) return sorted[lo];
      return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
    };

    const runBatch = (
      batchSims: number,
      regime: MacroRegimeId,
      rebMode: RebalanceMode,
      batchSeed: number,
      collectFull: boolean
    ) => {
      const regInputs = buildRegimeInputs(regime, baseMuVec, baseCovFlat, activePriors, baseRfRate);
      let regPortVar = 0;
      for (let i = 0; i < K; i++) {
        let rowSum = 0;
        for (let j = 0; j < K; j++) rowSum += weightsVec[j] * regInputs.cov[i * K + j];
        regPortVar += weightsVec[i] * rowSum;
      }
      const basePortVol = Math.sqrt(Math.max(0, regPortVar));
      let stressScale = 1.0;
      let regStressedVol: number | null = null;
      if (mcStress) {
        const targetSVol = Math.max(basePortVol * 1.35, 0.22);
        stressScale = basePortVol > 1e-5 ? targetSVol / basePortVol : 1.0;
        regStressedVol = targetSVol;
      }
      const effPortVol = mcStress ? (regStressedVol as number) : basePortVol;
      const covScaled = regInputs.cov.slice();
      if (basePortVol <= 1e-6 && mcStress) {
        for (let i = 0; i < K; i++) covScaled[i * K + i] = effPortVol * effPortVol;
      } else if (stressScale !== 1.0) {
        const s2 = stressScale * stressScale;
        for (let i = 0; i < covScaled.length; i++) covScaled[i] *= s2;
      }

      const L = choleskyDecompose(covScaled, K);
      const driftHalf = new Float64Array(K);
      const dPrice = new Float64Array(K);
      const kappas = new Float64Array(K);
      const isEqOrHy = new Uint8Array(K);
      for (let k = 0; k < K; k++) {
        dPrice[k] = Math.log1p(regInputs.mu[k]) - Math.log1p(baseDivVec[k]);
        driftHalf[k] = dPrice[k] - 0.5 * covScaled[k * K + k];
        const pk = activePriors[k].class_key;
        const isBond = pk === "CASH_EQUIVALENTS" || SOVEREIGN_BOND_PRIOR_KEYS.has(pk) || pk === "HIGH_YIELD_CREDIT";
        kappas[k] = isBond ? 0.25 : 0.08;
        isEqOrHy[k] = EQUITY_PRIOR_KEYS.has(pk) || pk === "HIGH_YIELD_CREDIT" ? 1 : 0;
      }

      const pathsFlat = new Float64Array(batchSims * stride);
      const actualDrawFlat = collectFull && hasWithdrawal ? new Float64Array(batchSims * stride) : null;
      const divIncomeFlat = collectFull && hasDiv ? new Float64Array(batchSims * stride) : null;
      const divOffsetFlat = collectFull && hasWithdrawal && hasDiv ? new Float64Array(batchSims * stride) : null;
      const maxDrawdowns = new Float64Array(batchSims);
      const balanceDrawdowns = collectFull ? new Float64Array(batchSims) : null;
      const intradayDrawdowns = new Float64Array(batchSims);
      const fullyPaid = new Uint8Array(batchSims);
      let paidCount = 0;
      let solventPathsCount = 0;

      const rng = createPrng(batchSeed);
      const bal = new Float64Array(K);
      const uDev = new Float64Array(K);
      const zVec = new Float64Array(K);
      const epsPairFlat = new Float64Array(mcYears * K);
      const endP50Draws = hasWithdrawal ? new Float64Array(stride) : null;

      // 连续盘中波动校正因子（Magdon-Ismail 布朗桥离散转连续修正）
      const bridgeScale = 1 + 0.45 * Math.min(0.35, effPortVol);
      const bridgeFloor = 0.16 * effPortVol * Math.sqrt(Math.min(20, mcYears) / 10);

      // Antithetic Variates：偶数路径生成相关随机冲击并缓存，奇数路径复用负冲击 (-eps)，
      // 将 PRNG / Marsaglia / Cholesky 开销减半且蒙特卡洛方差降至 1/4
      for (let s = 0; s < batchSims; s++) {
        const baseOff = s * stride;
        const isAntithetic = (s & 1) === 1;
        pathsFlat[baseOff] = mcCapital;
        for (let k = 0; k < K; k++) {
          bal[k] = mcCapital * weightsVec[k];
          uDev[k] = 0;
        }
        let curr = mcCapital;
        let peak = mcCapital;
        let maxDd = 0.0;
        let allPositive = true;
        let paid = true;
        let unit = 1;
        let high = 1;
        let marketDd = 0;

        for (let y = 1; y <= mcYears; y++) {
          const cont = yearlyCont[y];
          const targetDraw = yearlyTargetDraw[y];

          const prev = curr;
          let divIncome = 0;
          if (hasDiv) {
            for (let k = 0; k < K; k++) divIncome += bal[k] * baseDivVec[k];
          }
          const offsetFromDiv = divIncome < targetDraw ? divIncome : targetDraw;
          const actualDraw = hasWithdrawal
            ? offsetFromDiv + Math.min(prev, Math.max(0, targetDraw - offsetFromDiv))
            : 0;

          if (actualDraw + 1e-8 < targetDraw) paid = false;
          if (actualDrawFlat) actualDrawFlat[baseOff + y] = actualDraw;
          if (divIncomeFlat) divIncomeFlat[baseOff + y] = divIncome;
          if (divOffsetFlat) divOffsetFlat[baseOff + y] = offsetFromDiv;

          const netCashInject = cont - (actualDraw - offsetFromDiv);
          const unwithdrawnDivRatio = divIncome > 1e-9 ? (divIncome - offsetFromDiv) / divIncome : 0;

          let pStartTotal = 0;
          if (prev > 1e-9) {
            const pScale = Math.max(0, (prev + netCashInject) / prev);
            for (let k = 0; k < K; k++) {
              bal[k] = bal[k] * pScale + bal[k] * baseDivVec[k] * unwithdrawnDivRatio;
              if (bal[k] < 0) bal[k] = 0;
              pStartTotal += bal[k];
            }
          } else if (netCashInject > 0) {
            for (let k = 0; k < K; k++) {
              bal[k] = netCashInject * weightsVec[k];
              pStartTotal += bal[k];
            }
          }

          const epsYrOff = (y - 1) * K;
          if (!isAntithetic) {
            for (let k = 0; k < K; k += 2) {
              let v1 = 0;
              let v2 = 0;
              let sSq = 0;
              do {
                v1 = 2.0 * rng() - 1.0;
                v2 = 2.0 * rng() - 1.0;
                sSq = v1 * v1 + v2 * v2;
              } while (sSq >= 1.0 || sSq <= 1e-12);
              const mul = Math.sqrt((-2.0 * Math.log(sSq)) / sSq);
              zVec[k] = v1 * mul;
              if (k + 1 < K) zVec[k + 1] = v2 * mul;
            }
          }

          let endTotal = 0;
          let unitPriceRetWeighted = 0;
          let unitDivWeighted = 0;

          for (let k = 0; k < K; k++) {
            let eps = 0;
            if (!isAntithetic) {
              const lOff = k * K;
              for (let m = 0; m <= k; m++) eps += L[lOff + m] * zVec[m];
              epsPairFlat[epsYrOff + k] = eps;
            } else {
              eps = -epsPairFlat[epsYrOff + k];
            }

            let trendShift = 0;
            if (regInputs.earlyBearShock && isEqOrHy[k]) {
              trendShift = y <= 3 ? -0.105 : y <= 7 ? 0.032 : 0;
            }
            const logShock = driftHalf[k] + trendShift - kappas[k] * uDev[k] + eps;
            const priceFactor = Math.exp(logShock);
            const curShare = pStartTotal > 1e-9 ? bal[k] / pStartTotal : weightsVec[k];
            unitPriceRetWeighted += curShare * (priceFactor - 1);
            unitDivWeighted += curShare * baseDivVec[k];

            uDev[k] = Math.max(-1.2, Math.min(1.2, uDev[k] + (logShock - dPrice[k])));
            bal[k] *= priceFactor;
            if (bal[k] < 0) bal[k] = 0;
            endTotal += bal[k];
          }

          // 执行再平衡纪律
          if (endTotal > 1e-9 && K > 1) {
            if (rebMode === "annual") {
              for (let k = 0; k < K; k++) bal[k] = endTotal * weightsVec[k];
            } else if (rebMode === "corridor") {
              let triggered = false;
              for (let k = 0; k < K; k++) {
                const curW = bal[k] / endTotal;
                const thresh = Math.max(0.04, 0.20 * weightsVec[k]);
                if (Math.abs(curW - weightsVec[k]) > thresh) {
                  triggered = true;
                  break;
                }
              }
              if (triggered) {
                endTotal *= 0.9996; // 4bps 调仓交易滑点
                for (let k = 0; k < K; k++) bal[k] = endTotal * weightsVec[k];
              }
            }
          }

          unit *= (1 + unitDivWeighted) * (1 + unitPriceRetWeighted);
          if (unit > high) high = unit;
          const curMktDd = high > 0 ? 1 - unit / high : 0;
          if (curMktDd > marketDd) marketDd = curMktDd;

          curr = endTotal;
          if (curr <= 0) {
            curr = 0;
            allPositive = false;
          }
          if (curr > peak) peak = curr;
          const dd = peak > 0 ? (peak - curr) / peak : 0;
          if (dd > maxDd) maxDd = dd;

          pathsFlat[baseOff + y] = curr;
        }

        if (allPositive) solventPathsCount++;
        if (paid) {
          fullyPaid[s] = 1;
          paidCount++;
        }
        if (balanceDrawdowns) balanceDrawdowns[s] = -maxDd;
        maxDrawdowns[s] = -marketDd;
        const estIntra = Math.min(0.95, Math.max(marketDd, marketDd * bridgeScale + (marketDd > 0.005 ? bridgeFloor : 0)));
        intradayDrawdowns[s] = -estIntra;
      }

      return {
        pathsFlat,
        actualDrawFlat,
        divIncomeFlat,
        divOffsetFlat,
        maxDrawdowns,
        balanceDrawdowns,
        intradayDrawdowns,
        fullyPaid,
        paidCount,
        solventPathsCount,
        stressedVol: regStressedVol,
        endP50Draws,
      };
    };

    const mainRes = runBatch(numSims, activeRegime, activeRebalanceMode, seed, true);
    const {
      pathsFlat,
      actualDrawFlat,
      divIncomeFlat,
      divOffsetFlat,
      maxDrawdowns,
      balanceDrawdowns,
      intradayDrawdowns,
      fullyPaid,
      paidCount,
      solventPathsCount,
      stressedVol,
    } = mainRes;

    const insuranceValueAt = (year: number): { low: number; mid: number; high: number } | null => {
      if (!insurancePlan || year <= 0) return null;
      const row = insurancePlan[Math.min(year, insurancePlan.length) - 1];
      if (!row) return null;
      const gcv = Number(row.guaranteed_cv || 0);
      const ng = Number(row.non_guaranteed || 0);
      return { low: gcv + ng * alphaLow, mid: gcv + ng, high: gcv + ng * alphaHigh };
    };

    const quickMedian = (arr: Float64Array, len: number): number => {
      if (len === 0) return 0;
      const selectK = (kIdx: number): number => {
        let left = 0;
        let right = len - 1;
        while (left < right) {
          const mid = (left + right) >>> 1;
          const pivot = arr[mid];
          arr[mid] = arr[right];
          arr[right] = pivot;
          let store = left;
          for (let i = left; i < right; i++) {
            if (arr[i] < pivot) {
              const tmp = arr[store];
              arr[store] = arr[i];
              arr[i] = tmp;
              store++;
            }
          }
          arr[right] = arr[store];
          arr[store] = pivot;
          if (store === kIdx) return arr[kIdx];
          if (store < kIdx) left = store + 1;
          else right = store - 1;
        }
        return arr[kIdx];
      };
      const midHi = len >>> 1;
      if ((len & 1) === 1) return selectK(midHi);
      const hiVal = selectK(midHi);
      const loVal = selectK(midHi - 1);
      return 0.5 * (loVal + hiVal);
    };

    // 统计各年份百分位数（全同值跳过排序 + 单分位中位数 O(N) Quickselect）
    const chart: Array<any> = [];
    const colBuf = new Float64Array(numSims);
    for (let y = 0; y <= mcYears; y++) {
      let allEq = true;
      const firstPathVal = pathsFlat[y];
      colBuf[0] = firstPathVal;
      for (let s = 1; s < numSims; s++) {
        const v = pathsFlat[s * stride + y];
        colBuf[s] = v;
        if (v !== firstPathVal) allEq = false;
      }
      if (!allEq) colBuf.sort();
      const p10 = allEq ? firstPathVal : sortedQuantile(colBuf, 0.1);
      const p25 = allEq ? firstPathVal : sortedQuantile(colBuf, 0.25);
      const p50 = allEq ? firstPathVal : sortedQuantile(colBuf, 0.5);
      const p75 = allEq ? firstPathVal : sortedQuantile(colBuf, 0.75);
      const p90 = allEq ? firstPathVal : sortedQuantile(colBuf, 0.9);

      const realP50 = mcInflation > 0 ? p50 / Math.pow(1 + mcInflation, y) : null;

      let actualDrawP10 = 0;
      let actualDrawP50 = 0;
      let actualDrawP90 = 0;
      if (y > 0 && actualDrawFlat) {
        const firstD = actualDrawFlat[y];
        let sameD = true;
        colBuf[0] = firstD;
        for (let s = 1; s < numSims; s++) {
          const v = actualDrawFlat[s * stride + y];
          colBuf[s] = v;
          if (v !== firstD) sameD = false;
        }
        if (sameD) {
          actualDrawP10 = actualDrawP50 = actualDrawP90 = Math.round(firstD);
        } else {
          colBuf.sort();
          actualDrawP10 = Math.round(sortedQuantile(colBuf, 0.1));
          actualDrawP50 = Math.round(sortedQuantile(colBuf, 0.5));
          actualDrawP90 = Math.round(sortedQuantile(colBuf, 0.9));
        }
      }

      let divGenerated = 0;
      if (y > 0 && divIncomeFlat) {
        for (let s = 0; s < numSims; s++) colBuf[s] = divIncomeFlat[s * stride + y];
        divGenerated = Math.round(quickMedian(colBuf, numSims));
      }

      let divOffset = 0;
      if (y > 0 && divOffsetFlat) {
        const firstO = divOffsetFlat[y];
        let sameO = true;
        colBuf[0] = firstO;
        for (let s = 1; s < numSims; s++) {
          const v = divOffsetFlat[s * stride + y];
          colBuf[s] = v;
          if (v !== firstO) sameO = false;
        }
        divOffset = Math.round(sameO ? firstO : quickMedian(colBuf, numSims));
      }

      const row: any = {
        year: y,
        p10: Math.round(p10),
        p25: Math.round(p25),
        p50: Math.round(p50),
        p75: Math.round(p75),
        p90: Math.round(p90),
        real_p50: realP50 === null ? null : Math.round(realP50),
        actual_draw_p10: actualDrawP10,
        actual_draw_p50: actualDrawP50,
        actual_draw_p90: actualDrawP90,
        div_generated: divGenerated,
        div_offset: divOffset,
      };
      row.div_reinvested = Math.max(0, row.div_generated - row.div_offset);

      const ins = insuranceValueAt(y);
      if (ins) {
        row.ins_cv_p50 = Math.round(ins.mid);
        row.ins_cv_low = Math.round(ins.low);
        row.ins_cv_high = Math.round(ins.high);
        row.ins_withdrawal = Math.round(Number(insurancePlan![Math.min(y, insurancePlan!.length) - 1]?.withdrawal || 0));
        row.combined_p50 = Math.round(p50 + ins.mid);
        row.combined_p10 = Math.round(p10 + ins.low);
        row.combined_p90 = Math.round(p90 + ins.high);
        row.combined_real_p50 =
          mcInflation > 0 ? Math.round(row.combined_p50 / Math.pow(1 + mcInflation, y)) : row.combined_p50;
      }

      chart.push(row);
    }

    const computeSuccessRateFromBatch = (
      bSims: number,
      bPaths: Float64Array,
      bPaid: Uint8Array
    ): number | null => {
      if (mcTargetGoal > 0) {
        const endIns = insuranceValueAt(mcYears);
        let successes = 0;
        if (endIns) {
          const order = Array.from({ length: bSims }, (_, i) => ({
            v: bPaths[i * stride + mcYears],
            i,
          })).sort((a, b) => a.v - b.v);
          const rank = new Int32Array(bSims);
          order.forEach((o, idx) => (rank[o.i] = idx));
          for (let i = 0; i < bSims; i++) {
            const alpha = alphaLow + (rank[i] / Math.max(1, bSims - 1)) * (alphaHigh - alphaLow);
            const insVal =
              endIns.low + ((alpha - alphaLow) / Math.max(1e-9, alphaHigh - alphaLow)) * (endIns.high - endIns.low);
            if (bPaid[i] && bPaths[i * stride + mcYears] + insVal >= mcTargetGoal) successes++;
          }
        } else {
          for (let i = 0; i < bSims; i++) {
            if (bPaid[i] && bPaths[i * stride + mcYears] >= mcTargetGoal) successes++;
          }
        }
        return Math.round((successes / bSims) * 1000) / 1000;
      }
      let solvent = 0;
      for (let i = 0; i < bSims; i++) {
        if (bPaid[i] && bPaths[i * stride + mcYears] > 0) solvent++;
      }
      return Math.round((solvent / bSims) * 1000) / 1000;
    };

    const successRate = computeSuccessRateFromBatch(numSims, pathsFlat, fullyPaid);
    const solvencyRate = Math.round((solventPathsCount / numSims) * 1000) / 1000;

    // 回撤统计
    balanceDrawdowns!.sort();
    maxDrawdowns.sort();
    intradayDrawdowns.sort();
    const drawdown = {
      p10: Math.round(sortedQuantile(maxDrawdowns, 0.1) * 1000) / 1000,
      p50: Math.round(sortedQuantile(maxDrawdowns, 0.5) * 1000) / 1000,
      p90: Math.round(sortedQuantile(maxDrawdowns, 0.9) * 1000) / 1000,
    };
    const intradayDdP10 = Math.round(sortedQuantile(intradayDrawdowns, 0.1) * 1000) / 1000;
    const intradayDdP50 = Math.round(sortedQuantile(intradayDrawdowns, 0.5) * 1000) / 1000;
    const intradayDdP90 = Math.round(sortedQuantile(intradayDrawdowns, 0.9) * 1000) / 1000;
    const intraday_drawdown = {
      p10: intradayDdP10,
      p50: intradayDdP50,
      p90: intradayDdP90,
      p50_amount: Math.round(mcCapital * Math.abs(intradayDdP50)),
      p90_amount: Math.round(mcCapital * Math.abs(intradayDdP10)),
    };

    // 合并资产（组合 + 保单现金价值）回撤
    let combinedDrawdown: { p10: number; p50: number; p90: number } | null = null;
    if (insurancePlan) {
      const insLowByYear = new Float64Array(stride);
      for (let y = 1; y <= mcYears; y++) {
        const ins = insuranceValueAt(y);
        insLowByYear[y] = ins ? ins.low : 0;
      }
      const combinedDds = new Float64Array(numSims);
      for (let s = 0; s < numSims; s++) {
        const baseOff = s * stride;
        let peakC = pathsFlat[baseOff];
        let worst = 0;
        for (let y = 1; y <= mcYears; y++) {
          const combined = pathsFlat[baseOff + y] + insLowByYear[y];
          if (combined > peakC) peakC = combined;
          const dd = peakC > 0 ? (combined - peakC) / peakC : 0;
          if (dd < worst) worst = dd;
        }
        combinedDds[s] = worst;
      }
      combinedDds.sort();
      combinedDrawdown = {
        p10: Math.round(sortedQuantile(combinedDds, 0.1) * 1000) / 1000,
        p50: Math.round(sortedQuantile(combinedDds, 0.5) * 1000) / 1000,
        p90: Math.round(sortedQuantile(combinedDds, 0.9) * 1000) / 1000,
      };
    }

    const buildCfs = (actualDraws: number[], endCapital: number) => {
      const cfs = [-mcCapital];
      for (let y = 1; y <= mcYears; y++) {
        const cont = y >= mcContributionStart && y <= mcContributionYears ? mcContribution : 0;
        const draw = actualDraws[y] ?? 0;
        cfs.push(draw - cont);
      }
      cfs[cfs.length - 1] += endCapital;
      return cfs;
    };

    const p50DrawsArr = chart.map((c) => c.actual_draw_p50 || 0);
    const irr = {
      p10: Math.round(calculateIrr(buildCfs(chart.map((c) => c.actual_draw_p10 || 0), chart[mcYears].p10), mcYears) * 1000) / 1000,
      p50: Math.round(calculateIrr(buildCfs(p50DrawsArr, chart[mcYears].p50), mcYears) * 1000) / 1000,
      p90: Math.round(calculateIrr(buildCfs(chart.map((c) => c.actual_draw_p90 || 0), chart[mcYears].p90), mcYears) * 1000) / 1000,
    };

    // 对比指标快速通道：再平衡对比 & 四大宏观剧本对照表（Antithetic N_DIAG=60 零额外请求耗时）
    const diagSims = 60;
    const diagBuf = new Float64Array(diagSims);
    const extractSeriesP50 = (bPaths: Float64Array, bSims: number): number[] => {
      const out: number[] = [];
      for (let y = 0; y <= mcYears; y++) {
        for (let s = 0; s < bSims; s++) diagBuf[s] = bPaths[s * stride + y];
        diagBuf.sort();
        out.push(Math.round(sortedQuantile(diagBuf, 0.5)));
      }
      return out;
    };

    const noneSeriesP50 =
      activeRebalanceMode === "none"
        ? chart.map((c) => c.p50)
        : extractSeriesP50(runBatch(diagSims, activeRegime, "none", seed, false).pathsFlat, diagSims);
    const annualP50End =
      activeRebalanceMode === "annual"
        ? chart[mcYears].p50
        : (() => {
            const b = runBatch(diagSims, activeRegime, "annual", seed, false);
            for (let s = 0; s < diagSims; s++) diagBuf[s] = b.pathsFlat[s * stride + mcYears];
            diagBuf.sort();
            return Math.round(sortedQuantile(diagBuf, 0.5));
          })();
    const corridorP50End =
      activeRebalanceMode === "corridor"
        ? chart[mcYears].p50
        : (() => {
            const b = runBatch(diagSims, activeRegime, "corridor", seed, false);
            for (let s = 0; s < diagSims; s++) diagBuf[s] = b.pathsFlat[s * stride + mcYears];
            diagBuf.sort();
            return Math.round(sortedQuantile(diagBuf, 0.5));
          })();

    const holdP50End = noneSeriesP50[mcYears];
    const irrAnnual = calculateIrr(buildCfs(p50DrawsArr, annualP50End), mcYears);
    const irrHold = calculateIrr(buildCfs(p50DrawsArr, holdP50End), mcYears);
    const rebalance_comparison = {
      buy_and_hold_p50: holdP50End,
      annual_rebalance_p50: annualP50End,
      corridor_rebalance_p50: corridorP50End,
      annual_vs_hold_gain: Math.round(annualP50End - holdP50End),
      annual_vs_hold_irr_bps: Math.round((irrAnnual - irrHold) * 10000),
      buy_and_hold_p50_series: noneSeriesP50,
    };

    const regimeIds: MacroRegimeId[] = ["baseline", "rate_cut", "stagflation", "early_bear"];
    const regime_comparison = regimeIds.map((regId) => {
      if (regId === activeRegime) {
        const endP50 = chart[mcYears].p50;
        const endRealP50 =
          chart[mcYears].real_p50 != null
            ? chart[mcYears].real_p50
            : mcInflation > 0
              ? Math.round(endP50 / Math.pow(1 + mcInflation, mcYears))
              : endP50;
        return {
          id: regId,
          label_zh: REGIME_LABELS[regId].zh,
          label_en: REGIME_LABELS[regId].en,
          terminal_p50: endP50,
          terminal_real_p50: endRealP50,
          terminal_p10: chart[mcYears].p10,
          irr_p50: irr.p50,
          intraday_dd_p50: intradayDdP50,
          success_rate: successRate,
        };
      }
      const b = runBatch(diagSims, regId, activeRebalanceMode, seed, false);
      for (let s = 0; s < diagSims; s++) diagBuf[s] = b.pathsFlat[s * stride + mcYears];
      diagBuf.sort();
      const regP10 = Math.round(sortedQuantile(diagBuf, 0.1));
      const regP50 = Math.round(sortedQuantile(diagBuf, 0.5));
      const regRealP50 = mcInflation > 0 ? Math.round(regP50 / Math.pow(1 + mcInflation, mcYears)) : regP50;
      b.intradayDrawdowns.sort();
      const regIntraDd = Math.round(sortedQuantile(b.intradayDrawdowns, 0.5) * 1000) / 1000;
      const regIrrP50 = Math.round(calculateIrr(buildCfs(p50DrawsArr, regP50), mcYears) * 1000) / 1000;
      const regSuccess = computeSuccessRateFromBatch(diagSims, b.pathsFlat, b.fullyPaid);
      return {
        id: regId,
        label_zh: REGIME_LABELS[regId].zh,
        label_en: REGIME_LABELS[regId].en,
        terminal_p50: regP50,
        terminal_real_p50: regRealP50,
        terminal_p10: regP10,
        irr_p50: regIrrP50,
        intraday_dd_p50: regIntraDd,
        success_rate: regSuccess,
      };
    });

    // 保险方案统计
    let insuranceStats: any = null;
    if (insurancePlan) {
      const endIns = insuranceValueAt(mcYears);
      const totalInsWithdrawal = insurancePlan
        .slice(0, mcYears)
        .reduce((s, p: any) => s + Number(p?.withdrawal || 0), 0);
      let totalTargetWithdrawal = 0;
      for (let y = 1; y <= mcYears; y++) totalTargetWithdrawal += targetDrawOfYear(y);
      insuranceStats = {
        total_insurance_withdrawal: Math.round(totalInsWithdrawal * 100) / 100,
        total_target_withdrawal: Math.round(totalTargetWithdrawal * 100) / 100,
        withdrawal_coverage_pct:
          Math.round((totalInsWithdrawal / Math.max(1, totalTargetWithdrawal)) * 1000) / 10,
        avg_cv_at_year_end: {
          low: Math.round((endIns?.low || 0) * 100) / 100,
          mid: Math.round((endIns?.mid || 0) * 100) / 100,
          high: Math.round((endIns?.high || 0) * 100) / 100,
        },
      };
    }

    return {
      chart,
      success_rate: successRate,
      solvency_rate: solvencyRate,
      payment_rate: hasWithdrawal ? paidCount / numSims : null,
      balance_drawdown: {
        p10: sortedQuantile(balanceDrawdowns!, 0.1),
        p50: sortedQuantile(balanceDrawdowns!, 0.5),
        p90: sortedQuantile(balanceDrawdowns!, 0.9),
      },
      drawdown,
      intraday_drawdown,
      combined_drawdown: combinedDrawdown,
      irr,
      insurance_stats: insuranceStats,
      stressed_volatility: stressedVol,
      active_regime: activeRegime,
      active_rebalance_mode: activeRebalanceMode,
      rebalance_comparison,
      regime_comparison,
    };
}
