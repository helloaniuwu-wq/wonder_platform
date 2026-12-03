import { getDividendMetrics, getHistoricalSeries, getMarketData } from "./dataProvider";
import {
  buildBenchmarkProxySeries,
  convertSeriesCurrency,
  getQuantBenchmarkSeries,
  resolveQuantFund,
} from "../quantStore";
import { getLatestMacroSnapshot } from "../macroStore";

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
  seed?: number;
}

export interface StrategyLabAnalysisResult {
  max_sharpe: OptimizationResult;
  min_volatility: OptimizationResult;
  risk_parity: OptimizationResult;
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
    drawdown: { p10: number; p50: number; p90: number };
    combined_drawdown?: { p10: number; p50: number; p90: number } | null;
    irr: { p10: number; p50: number; p90: number };
    insurance_stats?: {
      total_insurance_withdrawal: number;
      total_target_withdrawal: number;
      withdrawal_coverage_pct: number;
      avg_cv_at_year_end: { low: number; mid: number; high: number };
    } | null;
    stressed_volatility: number | null;
  };
}

export interface AssetClassPrior {
  class_key: string;
  class_name: string;
  expected_total_return: number; // 长期预期总收益率 (名义)
  expected_volatility: number;   // 长期预期年化波动率
  typical_dividend_yield: number;// 典型年化股息率
}

export const CMA_PRIORS: Record<string, AssetClassPrior> = {
  US_TECH_GROWTH: {
    class_key: "US_TECH_GROWTH",
    class_name: "科技与成长股票",
    expected_total_return: 0.110, // 11.0%
    expected_volatility: 0.210,
    typical_dividend_yield: 0.007,
  },
  US_BROAD_EQUITY: {
    class_key: "US_BROAD_EQUITY",
    class_name: "美股大盘宽基",
    expected_total_return: 0.098, // 9.8% (标普百年名义中枢)
    expected_volatility: 0.155,
    typical_dividend_yield: 0.015,
  },
  US_DIVIDEND_VALUE: {
    class_key: "US_DIVIDEND_VALUE",
    class_name: "美股高股息与价值",
    expected_total_return: 0.088, // 8.8%
    expected_volatility: 0.140,
    typical_dividend_yield: 0.033,
  },
  COVERED_CALL_INCOME: {
    class_key: "COVERED_CALL_INCOME",
    class_name: "备兑期权高现金流策略",
    expected_total_return: 0.082, // 8.2% (长期总回报略低于标的指数，高分红低资本利得)
    expected_volatility: 0.125,
    typical_dividend_yield: 0.080,
  },
  GLOBAL_DEVELOPED_EQUITY: {
    class_key: "GLOBAL_DEVELOPED_EQUITY",
    class_name: "成熟市场股票 (非美/欧日)",
    expected_total_return: 0.078, // 7.8%
    expected_volatility: 0.165,
    typical_dividend_yield: 0.032,
  },
  EMERGING_MARKETS_EQUITY: {
    class_key: "EMERGING_MARKETS_EQUITY",
    class_name: "新兴市场股票",
    expected_total_return: 0.085, // 8.5%
    expected_volatility: 0.205,
    typical_dividend_yield: 0.026,
  },
  CHINA_EQUITY: {
    class_key: "CHINA_EQUITY",
    class_name: "中国核心资产 (A股/港股)",
    expected_total_return: 0.075, // 7.5%
    expected_volatility: 0.190,
    typical_dividend_yield: 0.035,
  },
  REITS_REAL_ESTATE: {
    class_key: "REITS_REAL_ESTATE",
    class_name: "房地产信托 (REITs)",
    expected_total_return: 0.080, // 8.0%
    expected_volatility: 0.180,
    typical_dividend_yield: 0.038,
  },
  GOLD_COMMODITIES: {
    class_key: "GOLD_COMMODITIES",
    class_name: "实物黄金与大宗商品",
    expected_total_return: 0.058, // 5.8%
    expected_volatility: 0.155,
    typical_dividend_yield: 0.000,
  },
  HIGH_YIELD_CREDIT: {
    class_key: "HIGH_YIELD_CREDIT",
    class_name: "高收益信用债",
    expected_total_return: 0.062, // 6.2%
    expected_volatility: 0.095,
    typical_dividend_yield: 0.060,
  },
  BROAD_BONDS: {
    class_key: "BROAD_BONDS",
    class_name: "综合投资级债券",
    expected_total_return: 0.043, // 4.3%
    expected_volatility: 0.055,
    typical_dividend_yield: 0.038,
  },
  CASH_EQUIVALENTS: {
    class_key: "CASH_EQUIVALENTS",
    class_name: "现金及货币市场",
    expected_total_return: 0.035, // 3.5%
    expected_volatility: 0.015,
    typical_dividend_yield: 0.035,
  },
  GLOBAL_EQUITY_GENERAL: {
    class_key: "GLOBAL_EQUITY_GENERAL",
    class_name: "全球通用权益资产",
    expected_total_return: 0.088,
    expected_volatility: 0.165,
    typical_dividend_yield: 0.020,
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
  const rawName = String(meta?.name || name || "");
  const nameUpper = rawName.toUpperCase().trim();
  const metaClass = String(meta?.asset_class || "").toLowerCase().trim();

  // 1. 结构化类别优先（quantMetaMap / 基金库已标注类型）
  if (
    metaClass === "cash" ||
    upper.startsWith("CASH_") ||
    ["BIL", "SGOV", "SHV", "ICSH", "GBIL", "BOXX", "USFR", "TFLO"].includes(upper)
  ) {
    return CMA_PRIORS.CASH_EQUIVALENTS;
  }
  if (metaClass === "reit" || ["VNQ", "SCHH", "IYR", "XLRE", "REM"].includes(upper) || nameUpper.includes("REIT") || rawName.includes("房地产")) {
    return CMA_PRIORS.REITS_REAL_ESTATE;
  }
  if (metaClass === "commodity" || ["GLD", "IAU", "SGOL", "BAR", "GLDM"].includes(upper) || nameUpper.includes("GOLD") || rawName.includes("黄金") || rawName.includes("商品")) {
    return CMA_PRIORS.GOLD_COMMODITIES;
  }
  if (
    ["JEPI", "JEPQ", "DIVO", "XYLD", "QYLD", "RYLD", "GPIQ", "GPIX", "SVOL", "SPYI", "QQQI"].includes(upper) ||
    nameUpper.includes("PREMIUM INCOME") ||
    nameUpper.includes("COVERED CALL") ||
    rawName.includes("备兑") ||
    rawName.includes("收益及增长")
  ) {
    return CMA_PRIORS.COVERED_CALL_INCOME;
  }

  // 2. 债券 / 固收资产（区分高收益信用 vs 投资级综合债）
  const isBondType =
    metaClass.includes("bond") ||
    metaClass.includes("fixed_income") ||
    metaClass.includes("固定收益") ||
    metaClass.includes("债") ||
    nameUpper.includes("BOND") ||
    nameUpper.includes("TREASURY") ||
    nameUpper.includes("FIXED INCOME") ||
    nameUpper.includes("INCOME ETF") ||
    rawName.includes("债券") ||
    rawName.includes("国债") ||
    rawName.includes("信用债") ||
    rawName.includes("固收") ||
    rawName.includes("固定收益");

  const isHighYield =
    ["HYG", "JNK", "USHY", "BKLN", "FALN", "ANGL"].includes(upper) ||
    nameUpper.includes("HIGH YIELD") ||
    nameUpper.includes("JUNK") ||
    rawName.includes("高收益") ||
    rawName.includes("高息");

  if (isHighYield) return CMA_PRIORS.HIGH_YIELD_CREDIT;
  if (isBondType || ["BND", "AGG", "TLT", "IEF", "BNDX", "VGIT", "VTEB", "LQD", "GOVT", "SHY"].includes(upper)) {
    return CMA_PRIORS.BROAD_BONDS;
  }

  // 3. 中国与香港市场资产（A股 / 港股 / 中概）
  if (
    upper.endsWith(".SZ") ||
    upper.endsWith(".SS") ||
    upper.endsWith(".HK") ||
    ["ASHR", "FXI", "KWEB", "MCHI", "CQQQ", "YINN"].includes(upper) ||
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
    ["QQQ", "VUG", "XLK", "IYW", "SMH", "SOXX", "ARKK", "QTEC", "FDN", "IGV", "IWF"].includes(upper) ||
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

  // 5. 红利高股息与价值
  if (
    ["SCHD", "VYM", "VIG", "DGRO", "NOBL", "DVY", "HDV", "COWZ", "SDY", "IWD"].includes(upper) ||
    nameUpper.includes("DIVIDEND") ||
    nameUpper.includes("VALUE") ||
    nameUpper.includes("EQUITY INCOME") ||
    rawName.includes("红利") ||
    rawName.includes("高股息") ||
    rawName.includes("价值")
  ) {
    return CMA_PRIORS.US_DIVIDEND_VALUE;
  }

  // 6. 美股宽基（优先于发达市场判定，避免 .L 后缀的爱尔兰 S&P 500 UCITS ETF 被误归为全球发达市场）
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
      "CSPX.L",
      "VUAA",
      "VUAA.L",
      "SPYL",
      "SPYL.L",
      "VUSD",
      "VUSD.L",
      "IUSA",
      "IUSA.L",
      "IDUS",
      "IDUS.L",
    ].includes(upper) ||
    nameUpper.includes("S&P 500") ||
    nameUpper.includes("TOTAL STOCK") ||
    nameUpper.includes("RUSSELL") ||
    rawName.includes("标普500")
  ) {
    return CMA_PRIORS.US_BROAD_EQUITY;
  }

  // 7. 新兴市场与成熟市场
  if (["VWO", "EEM", "IEMG"].includes(upper) || nameUpper.includes("EMERGING") || rawName.includes("新兴市场")) {
    return CMA_PRIORS.EMERGING_MARKETS_EQUITY;
  }
  if (
    ["EFV", "EFA", "VEA", "IEFA", "SCZ", "IWDA", "IWDA.L", "URTH"].includes(upper) ||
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

    if (validIsins.length === 0) {
      throw new Error("未能获取到任何所选资产的有效历史数据");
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

      // 获取资产大类基准先验 (CMA Prior，结合 qMeta 识别中国资产与债券)
      const prior = classifyAsset(isin, assetName, qMeta);

      let finalAnnualReturn = sampleAnnualReturn;
      let finalAnnualVol = sampleAnnualVol;

      if (effectiveCmaMode === "forward_looking") {
        // 🌟 宏观与利率前瞻校准模式（动态读取 wq_macro_snapshot）
        if (
          prior.class_key === "CASH_EQUIVALENTS" ||
          prior.class_key === "BROAD_BONDS" ||
          prior.class_key === "HIGH_YIELD_CREDIT"
        ) {
          // 固收与现金资产：以最新无风险现金利率与当前派息率为锚
          const yieldAnchor = divYield > 0.02 ? divYield : Math.max(prior.expected_total_return, macroCashFloor);
          finalAnnualReturn = Math.max(prior.expected_total_return, Math.min(0.085, yieldAnchor));
          finalAnnualVol = Math.max(0.015, Math.min(sampleAnnualVol, prior.expected_volatility));
        } else if (
          prior.class_key === "US_TECH_GROWTH" ||
          prior.class_key === "US_BROAD_EQUITY"
        ) {
          // 权益估值感知：按当前标普500 5年PE分位动态施加均值回归拖累或折价补偿
          const baseline = 0.5 * sampleAnnualReturn + 0.5 * prior.expected_total_return;
          finalAnnualReturn = baseline + usValuationAdj;
          finalAnnualVol = 0.5 * sampleAnnualVol + 0.5 * prior.expected_volatility;
        } else {
          // 红利低波、中港资产与其它：若恒指处于深折价区 (HK_DEEP_VALUE) 且为中港/红利类资产，给予微幅均值回归溢价
          const hkLift =
            (prior.class_key === "CHINA_HK_VALUE_EQUITY" || prior.class_key === "US_DIVIDEND_VALUE") &&
            macroSnap.regime_flags.includes("HK_DEEP_VALUE")
              ? 0.005
              : 0;
          finalAnnualReturn = 0.5 * sampleAnnualReturn + 0.5 * prior.expected_total_return + hkLift;
          finalAnnualVol = 0.5 * sampleAnnualVol + 0.5 * prior.expected_volatility;
        }
      } else if (effectiveCmaMode === "ltcma") {
        // 保守模式：100% 采用大类资产百年跨周期统计假设
        finalAnnualReturn = prior.expected_total_return;
        finalAnnualVol = prior.expected_volatility;
      } else if (effectiveCmaMode === "shrunk") {
        // 推荐模式：贝叶斯均值收缩（50% 历史短期样本 + 50% 跨周期长期中枢）
        finalAnnualReturn = 0.5 * sampleAnnualReturn + 0.5 * prior.expected_total_return;
        finalAnnualVol = 0.5 * sampleAnnualVol + 0.5 * prior.expected_volatility;
      } else {
        // "raw" 纯历史样本模式
        finalAnnualReturn = sampleAnnualReturn;
        finalAnnualVol = sampleAnnualVol;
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
        is_proxy: Boolean(proxyMetaMap[isin]),
        proxy_benchmark: proxyMetaMap[isin]?.proxyLabel || backstitchMetaMap[isin]?.proxyLabel || null,
        real_start_date: sortedDatesByIsin[isin]?.[0] || commonDates[0] || null,
        backstitched_from: backstitchMetaMap[isin]?.realStartDate || null,
      };
    }

    // 协方差与相关系数矩阵（利用对称性仅计算上三角，消除重复遍历与求和）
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
      for (let j = i; j < nAssets; j++) {
        const b = validIsins[j];
        let boundedCorr = 1.0;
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
          boundedCorr = Math.min(1.0, Math.max(-1.0, corrVal));
        }
        corrGrid[i * nAssets + j] = boundedCorr;
        corrGrid[j * nAssets + i] = boundedCorr;
        const covVal = boundedCorr * vols[a] * vols[b];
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
      let pRet = 0;
      for (const isin of validIsins) {
        pRet += (weights[isin] || 0) * meanReturns[isin];
      }

      let pVar = 0;
      for (const a of validIsins) {
        for (const b of validIsins) {
          pVar += (weights[a] || 0) * (weights[b] || 0) * covMatrix[a][b];
        }
      }
      const pVol = Math.sqrt(Math.max(1e-6, pVar));
      const sharpe = (pRet - liveRfRate) / pVol;

      // 历史回测曲线（基准 10,000）
      const backtest: Array<{ date: string; value: number }> = [];
      let nav = 10000;
      if (commonDates.length > 0) {
        backtest.push({ date: commonDates[0], value: nav });
        for (let t = 0; t < tradingDays; t++) {
          let dayRet = 0;
          for (const isin of validIsins) {
            dayRet += (weights[isin] || 0) * returnsMatrix[isin][t];
          }
          nav *= 1 + dayRet;
          backtest.push({
            date: commonDates[t + 1],
            value: Math.round(nav * 100) / 100,
          });
        }
      }

      // 股息率按资产实际 trailing 股息率加权，与蒙特卡洛部分口径保持一致。
      // 原先此处写死 0.025，会让所有优化组合一律显示 2.5%，与资产构成无关。
      let pDivYield = 0;
      for (const isin of validIsins) {
        pDivYield += (weights[isin] || 0) * (assetStats[isin]?.dividend_yield || 0);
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

    // 5. 组合优化搜索 (Float64Array 向量化 Monte Carlo Dirichlet sampling)
    let bestSharpeVal = -999;
    let minVolVal = 999;
    const bestSharpeVec = new Float64Array(nAssets);
    const minVolVec = new Float64Array(nAssets);

    const trials = Math.min(3500, Math.max(1200, nAssets * 450));
    const maxBound = Math.min(1.0, Math.max(1.0 / nAssets, maxWeight));
    // 上限若不可行（n × cap < 1），退化为等权
    const feasibleCap = maxBound * nAssets >= 1 - 1e-9 ? maxBound : 1.0;

    const muArr = new Float64Array(nAssets);
    const covFlat = new Float64Array(nAssets * nAssets);
    for (let i = 0; i < nAssets; i++) {
      const a = validIsins[i];
      muArr[i] = meanReturns[a];
      for (let j = 0; j < nAssets; j++) {
        covFlat[i * nAssets + j] = covMatrix[a][validIsins[j]];
      }
    }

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

    const scoreWeightsVec = (w: Float64Array): { vol: number; ret: number; sharpe: number } => {
      let pRet = 0;
      let pVar = 0;
      for (let i = 0; i < nAssets; i++) {
        const wi = w[i];
        pRet += wi * muArr[i];
        const rowOff = i * nAssets;
        let rowSum = 0;
        for (let j = 0; j < nAssets; j++) {
          rowSum += w[j] * covFlat[rowOff + j];
        }
        pVar += wi * rowSum;
      }
      const pVol = Math.sqrt(Math.max(1e-6, pVar));
      const sharpe = (pRet - liveRfRate) / pVol;
      return { vol: pVol, ret: pRet, sharpe };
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
      if (t % 2 === 0) {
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

    // 9. 蒙特卡洛多路径财富推演 (Float64Array 向量化与每列单次排序分位数)
    const targetPortfolio = customPortfolio || maxSharpe;
    const mcTargetLabel = customPortfolio ? "custom_portfolio" : "max_sharpe";

    const mcYears = Math.min(40, Math.max(3, Number(mcSettings?.years || 15)));
    const mcCapital = Number(mcSettings?.capital || 1000000);
    const mcContribution = Number(mcSettings?.contribution || 0);
    const mcContributionStart = Number(mcSettings?.contribution_start || 1);
    const mcContributionYears = Number(mcSettings?.contribution_years || 100);
    const mcWithdrawal = Number(mcSettings?.withdrawal || 0);
    const mcWithdrawalStart = Number(mcSettings?.withdrawal_start || 1);
    const mcWithdrawalEnd = Number(mcSettings?.withdrawal_end || 100);
    // 第二段提领（退休后通常从「生活提领」切到「护理提领」），旧实现完全忽略
    const mcWithdrawal2 = Number(mcSettings?.withdrawal_2 || 0);
    const mcWithdrawalStart2 = Number(mcSettings?.withdrawal_start_2 || 1);
    const mcWithdrawalEnd2 = Number(mcSettings?.withdrawal_end_2 || 100);
    const mcWithdrawalInflation = Boolean(mcSettings?.withdrawal_inflation);
    const mcTargetGoal = Number(mcSettings?.target || 0);
    // 注意：入参口径为「百分数」（前端直接传 2.5），此处统一除以 100。
    // 之前前端又额外除了一次，导致 2.5% 被当成 0.025%，通胀折现形同虚设。
    const mcInflation = Math.max(0, Number(mcSettings?.inflation || 0)) / 100;
    const mcStress = Boolean(mcSettings?.stress);

    const insurancePlan =
      Array.isArray(mcSettings?.insurance_plan) && mcSettings!.insurance_plan!.length > 0
        ? mcSettings!.insurance_plan!
        : null;
    const alphaLow = Number(mcSettings?.insurance_alpha_low ?? 0.8) || 0.8;
    const alphaHigh = Number(mcSettings?.insurance_alpha_high ?? 1.2) || 1.2;

    let simVol = targetPortfolio.volatility;
    let stressedVol: number | null = null;
    if (mcStress) {
      simVol = Math.max(simVol * 1.35, 0.22);
      stressedVol = simVol;
    }
    const simRet = targetPortfolio.expected_return;

    // 组合股息率：按目标权重加权的个股已实现股息率
    let portfolioDivYield = 0;
    for (const isin of validIsins) {
      portfolioDivYield += (targetPortfolio.allocations[isin] || 0) * (assetStats[isin]?.dividend_yield || 0);
    }
    portfolioDivYield = Math.max(0, Math.min(0.15, portfolioDivYield));

    // 关键数学修正：
    // 现代资产配置总回报 = 资本利得 (Price Return) + 股息收益 (Dividend Yield)
    // 蒙特卡洛模型在循环内已通过 divIncome 将股息计入现金流（优先抵消提领，结余全额再投资加入 pStart）。
    // 因此，资产价格的几何布朗运动 (GBM) 漂移项应为资产本身的资本利得增长项 (Price Return Drift = Total Return - Dividend Yield)，
    // 彻底消除「分红再投累加本金 + 价格又按总回报全速复利」导致的双重计提虚高！
    const simPriceDrift = Math.max(-0.05, simRet - portfolioDivYield);

    const numSims = 2000;
    const stride = mcYears + 1;
    const hasWithdrawal = mcWithdrawal > 0 || mcWithdrawal2 > 0;
    const hasDiv = portfolioDivYield > 0;

    const pathsFlat = new Float64Array(numSims * stride);
    const actualDrawFlat = hasWithdrawal ? new Float64Array(numSims * stride) : null;
    const divIncomeFlat = hasDiv ? new Float64Array(numSims * stride) : null;
    const divOffsetFlat = hasWithdrawal && hasDiv ? new Float64Array(numSims * stride) : null;
    const maxDrawdowns = new Float64Array(numSims);

    // 可复现伪随机数发生器（避免每次无改动渲染时图表剧烈抖动）
    const seed = typeof mcSettings?.seed === "number" ? mcSettings.seed : 42;
    const rng = createPrng(seed);

    const targetDrawOfYear = (y: number): number => {
      const inflFactor = mcWithdrawalInflation ? Math.pow(1 + mcInflation, y - 1) : 1.0;
      let draw = 0;
      if (y >= mcWithdrawalStart && y <= mcWithdrawalEnd) draw += mcWithdrawal * inflFactor;
      if (y >= mcWithdrawalStart2 && y <= mcWithdrawalEnd2) draw += mcWithdrawal2 * inflFactor;
      return draw;
    };

    // 预计算各年度注入与目标提领，避免 2000 条路径内重复执行 Math.pow
    const yearlyCont = new Float64Array(stride);
    const yearlyTargetDraw = new Float64Array(stride);
    for (let y = 1; y <= mcYears; y++) {
      yearlyCont[y] = y >= mcContributionStart && y <= mcContributionYears ? mcContribution : 0;
      yearlyTargetDraw[y] = hasWithdrawal ? targetDrawOfYear(y) : 0;
    }

    const driftAdj = simPriceDrift - 0.5 * simVol * simVol;
    let solventPathsCount = 0;

    for (let s = 0; s < numSims; s++) {
      const baseOff = s * stride;
      pathsFlat[baseOff] = mcCapital;
      let curr = mcCapital;
      let peak = mcCapital;
      let maxDd = 0.0;
      let allPositive = true;

      for (let y = 1; y <= mcYears; y++) {
        const cont = yearlyCont[y];
        const targetDraw = yearlyTargetDraw[y];

        const prev = curr;
        const divIncome = hasDiv ? prev * portfolioDivYield : 0;
        const offsetFromDiv = divIncome < targetDraw ? divIncome : targetDraw;
        const actualDraw = hasWithdrawal
          ? offsetFromDiv + Math.min(prev, Math.max(0, targetDraw - offsetFromDiv))
          : 0;

        if (actualDrawFlat) actualDrawFlat[baseOff + y] = actualDraw;
        if (divIncomeFlat) divIncomeFlat[baseOff + y] = divIncome;
        if (divOffsetFlat) divOffsetFlat[baseOff + y] = offsetFromDiv;

        let pStart = prev + cont - (actualDraw - offsetFromDiv) + (divIncome - offsetFromDiv);
        if (pStart < 0) pStart = 0;

        // Box-Muller 确定性正态几何布朗运动 (GBM)
        const u1 = rng();
        const u2 = rng();
        const z = Math.sqrt(-2.0 * Math.log(u1 + 1e-12)) * Math.cos(2.0 * Math.PI * u2);

        const r = Math.exp(driftAdj + simVol * z) - 1;
        curr = pStart * (1 + r);
        if (curr < 0) curr = 0;
        if (curr <= 0) allPositive = false;

        if (curr > peak) peak = curr;
        const dd = peak > 0 ? (peak - curr) / peak : 0;
        if (dd > maxDd) maxDd = dd;

        pathsFlat[baseOff + y] = curr;
      }
      if (allPositive) solventPathsCount++;
      maxDrawdowns[s] = -maxDd;
    }

    // 对已排序 TypedArray 做线性插值分位数读取（每列仅排序 1 次）
    const sortedQuantile = (sorted: Float64Array, q: number): number => {
      const len = sorted.length;
      if (len === 0) return 0;
      const pos = (len - 1) * q;
      const lo = Math.floor(pos);
      const hi = Math.ceil(pos);
      if (lo === hi) return sorted[lo];
      return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
    };

    const insuranceValueAt = (year: number): { low: number; mid: number; high: number } | null => {
      if (!insurancePlan || year <= 0) return null;
      const row = insurancePlan[Math.min(year, insurancePlan.length) - 1];
      if (!row) return null;
      const gcv = Number(row.guaranteed_cv || 0);
      const ng = Number(row.non_guaranteed || 0);
      return { low: gcv + ng * alphaLow, mid: gcv + ng, high: gcv + ng * alphaHigh };
    };

    // 统计各年份百分位数（复用单块 Float64Array，每列每指标仅排序 1 次）
    const chart: Array<any> = [];
    const colBuf = new Float64Array(numSims);
    for (let y = 0; y <= mcYears; y++) {
      for (let s = 0; s < numSims; s++) colBuf[s] = pathsFlat[s * stride + y];
      colBuf.sort();
      const p10 = sortedQuantile(colBuf, 0.1);
      const p25 = sortedQuantile(colBuf, 0.25);
      const p50 = sortedQuantile(colBuf, 0.5);
      const p75 = sortedQuantile(colBuf, 0.75);
      const p90 = sortedQuantile(colBuf, 0.9);

      const realP50 = mcInflation > 0 ? p50 / Math.pow(1 + mcInflation, y) : null;

      let actualDrawP10 = 0;
      let actualDrawP50 = 0;
      let actualDrawP90 = 0;
      if (actualDrawFlat) {
        for (let s = 0; s < numSims; s++) colBuf[s] = actualDrawFlat[s * stride + y];
        colBuf.sort();
        actualDrawP10 = Math.round(sortedQuantile(colBuf, 0.1));
        actualDrawP50 = Math.round(sortedQuantile(colBuf, 0.5));
        actualDrawP90 = Math.round(sortedQuantile(colBuf, 0.9));
      }

      let divGenerated = 0;
      if (divIncomeFlat) {
        for (let s = 0; s < numSims; s++) colBuf[s] = divIncomeFlat[s * stride + y];
        colBuf.sort();
        divGenerated = Math.round(sortedQuantile(colBuf, 0.5));
      }

      let divOffset = 0;
      if (divOffsetFlat) {
        for (let s = 0; s < numSims; s++) colBuf[s] = divOffsetFlat[s * stride + y];
        colBuf.sort();
        divOffset = Math.round(sortedQuantile(colBuf, 0.5));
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

    // 成功率统计（启用保险时，把期末现金价值按路径分位并入达标判定）
    let successRate: number | null = null;
    if (mcTargetGoal > 0) {
      const endIns = insuranceValueAt(mcYears);
      let successes = 0;
      if (endIns) {
        const order = Array.from({ length: numSims }, (_, i) => ({
          v: pathsFlat[i * stride + mcYears],
          i,
        })).sort((a, b) => a.v - b.v);
        const rank = new Int32Array(numSims);
        order.forEach((o, idx) => (rank[o.i] = idx));
        for (let i = 0; i < numSims; i++) {
          const alpha = alphaLow + (rank[i] / Math.max(1, numSims - 1)) * (alphaHigh - alphaLow);
          const insVal =
            endIns.low + ((alpha - alphaLow) / Math.max(1e-9, alphaHigh - alphaLow)) * (endIns.high - endIns.low);
          if (pathsFlat[i * stride + mcYears] + insVal >= mcTargetGoal) successes++;
        }
      } else {
        for (let i = 0; i < numSims; i++) {
          if (pathsFlat[i * stride + mcYears] >= mcTargetGoal) successes++;
        }
      }
      successRate = Math.round((successes / numSims) * 1000) / 1000;
    } else {
      let solvent = 0;
      for (let i = 0; i < numSims; i++) {
        if (pathsFlat[i * stride + mcYears] > 0) solvent++;
      }
      successRate = Math.round((solvent / numSims) * 1000) / 1000;
    }

    // 资金不断流概率（全程所有年份资产净值均保持 > 0 的模拟路径比例）
    const solvencyRate = Math.round((solventPathsCount / numSims) * 1000) / 1000;

    // 回撤统计（单次排序，避免重复排序 3 次）
    maxDrawdowns.sort();
    const drawdown = {
      p10: Math.round(sortedQuantile(maxDrawdowns, 0.1) * 1000) / 1000,
      p50: Math.round(sortedQuantile(maxDrawdowns, 0.5) * 1000) / 1000,
      p90: Math.round(sortedQuantile(maxDrawdowns, 0.9) * 1000) / 1000,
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

    // IRR 真实内部收益率计算（采用各分位数路径的实际提领 actual_draw，彻底修复路径枯竭后凭空虚增收益的漏洞）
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

    const irr = {
      p10: Math.round(calculateIrr(buildCfs(chart.map((c) => c.actual_draw_p10 || 0), chart[mcYears].p10), mcYears) * 1000) / 1000,
      p50: Math.round(calculateIrr(buildCfs(chart.map((c) => c.actual_draw_p50 || 0), chart[mcYears].p50), mcYears) * 1000) / 1000,
      p90: Math.round(calculateIrr(buildCfs(chart.map((c) => c.actual_draw_p90 || 0), chart[mcYears].p90), mcYears) * 1000) / 1000,
    };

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
      risk_contributions: riskContributions,
      mc_target_label: mcTargetLabel,
      monte_carlo: {
        chart,
        success_rate: successRate,
        solvency_rate: solvencyRate,
        drawdown,
        combined_drawdown: combinedDrawdown,
        irr,
        insurance_stats: insuranceStats,
        stressed_volatility: stressedVol,
      },
    };
  }
}
