import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearMacroStoreCache } from "../macroStore";
import { clearQuantStoreCaches } from "../quantStore";
import { clearDataProviderCaches } from "./dataProvider";
import { classifyAsset, StrategyLab } from "./strategyLab";
import {
  buildDeterministicReportNarrative,
  generateWealthReportDocx,
  normalizeReportContext,
} from "./reportGenerator";

function genBusinessDates(startIso: string, count: number): string[] {
  const out: string[] = [];
  const cur = new Date(`${startIso}T00:00:00Z`);
  while (out.length < count) {
    if (cur.getUTCDay() !== 0 && cur.getUTCDay() !== 6) {
      out.push(cur.toISOString().slice(0, 10));
    }
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return out;
}

function createRegimeMockDb(opts: {
  funds: any[];
  series: Record<string, string>;
  benchmarks?: Record<string, string>;
  us10y?: number;
  us3m?: number;
}): D1Database {
  return {
    prepare: (sql: string) => {
      let binds: unknown[] = [];
      const exec = () => {
        const s = sql.trim();
        if (s.includes("FROM wq_macro_snapshot")) {
          return {
            allRows: [],
            firstRow: {
              as_of_date: "2026-12-15",
              us10y_yield: opts.us10y ?? 4.86,
              us3m_yield: opts.us3m ?? 4.26,
              us5y_yield: 4.5,
              yield_curve_10y_3m: (opts.us10y ?? 4.86) - (opts.us3m ?? 4.26),
              spy_pe_est: 25,
              spy_pe_pctile: 80,
              spy_erp: -0.5,
              hsi_pe_pctile: 22,
              gold_price: 2650,
              gold_ma200_pct: 6,
              wti_oil_price: 70,
              brent_oil_price: 74,
              oil_ret_20d: 1.0,
              copper_price: 4.2,
              copper_gold_ratio: 1.58,
              copper_gold_trend: "NEUTRAL",
              dbc_price: 22.5,
              dxy_index: 105,
              hyg_ief_ratio: 0.83,
              regime_flags_json: '["RATES_ELEVATED","HK_DEEP_VALUE"]',
              payload_json: "{}",
            },
          };
        }
        if (s.includes("FROM wq_funds")) {
          return { allRows: opts.funds, firstRow: opts.funds[0] || null };
        }
        if (s.includes("FROM wq_fund_series")) {
          const slug = String(binds[0] || "");
          const sj = opts.series[slug];
          const row = sj
            ? { slug, currency: "USD", series_type: "market_etf", source: "yfinance", series_json: sj }
            : null;
          return { allRows: row ? [row] : [], firstRow: row };
        }
        if (s.includes("FROM wq_benchmark_series")) {
          const code = String(binds[0] || "");
          const sj = opts.benchmarks?.[code];
          const row = sj ? { code, currency: "USD", series_json: sj } : null;
          return { allRows: row ? [row] : [], firstRow: row };
        }
        return { allRows: [], firstRow: null };
      };
      const stmt = {
        bind: (...args: unknown[]) => {
          binds = args;
          return stmt;
        },
        first: async <T = any>() => exec().firstRow as T | null,
        all: async <T = any>() => ({ results: exec().allRows as T[] }),
        run: async () => ({ meta: { changes: 0 } }),
      };
      return stmt;
    },
    batch: async () => [],
  } as unknown as D1Database;
}

describe("StrategyLab cross-cycle calibration, Cholesky regimes & report templates", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    clearQuantStoreCaches();
    clearDataProviderCaches();
    clearMacroStoreCache();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("classifies UCITS TIPS, Gold, T-Bills and Global Value cleanly without equitizing bonds", () => {
    expect(classifyAsset("IDTP.L", "iShares $ TIPS UCITS ETF").class_key).toBe("TIPS_INFLATION_BONDS");
    expect(classifyAsset("SGLD.L", "Invesco Physical Gold ETC").class_key).toBe("GOLD_COMMODITIES");
    expect(classifyAsset("IB01.L", "iShares $ Treasury Bond 0-1yr").class_key).toBe("CASH_EQUIVALENTS");
    expect(classifyAsset("IWVL.L", "iShares Edge MSCI World Value").class_key).toBe("GLOBAL_VALUE_EQUITY");
    expect(classifyAsset("VDTA.L", "Vanguard USD Treasury Bond").class_key).toBe("BROAD_BONDS");
    expect(classifyAsset("DTLA.L", "iShares $ Treasury Bond 20+yr").class_key).toBe("LONG_TREASURY");
  });

  it("applies sample shrinkage, rate-cycle bond pricing, all_regime balance & 4-regime Cholesky MC", async () => {
    const longDates = genBusinessDates("2015-01-05", 2600);
    const shortDates = longDates.slice(longDates.length - 360); // ~1.4 years real history
    const makeDd = (dates: string[]) =>
      dates.slice(1).map((d, i) => Math.round((Date.parse(`${d}T00:00:00Z`) - Date.parse(`${dates[i]}T00:00:00Z`)) / 86400000));

    const ddLong = makeDd(longDates);
    const ddShort = makeDd(shortDates);

    const funds = [
      {
        slug: "EU_SPYL",
        code: "SPYL.L",
        yahoo_ticker: "SPYL.L",
        name: "SPDR S&P 500 UCITS ETF (Acc)",
        asset_class: "股票",
        currency: "USD",
        fee_pct: 0.03,
        is_distributing: 0,
        status: "active",
      },
      {
        slug: "EU_ROCKET",
        code: "ROCKET",
        yahoo_ticker: "ROCKET",
        name: "Short History Hype Tech ETF",
        asset_class: "股票",
        currency: "USD",
        fee_pct: 0.35,
        is_distributing: 0,
        status: "active",
      },
      {
        slug: "EU_VDTA",
        code: "VDTA.L",
        yahoo_ticker: "VDTA.L",
        name: "Vanguard USD Treasury Bond UCITS (Acc)",
        asset_class: "固定收益",
        currency: "USD",
        fee_pct: 0.07,
        is_distributing: 0,
        status: "active",
      },
      {
        slug: "EU_IB01",
        code: "IB01.L",
        yahoo_ticker: "IB01.L",
        name: "iShares $ Treasury Bond 0-1yr UCITS",
        asset_class: "货币/短债",
        currency: "USD",
        fee_pct: 0.07,
        is_distributing: 0,
        status: "active",
      },
    ];

    const series: Record<string, string> = {
      EU_SPYL: JSON.stringify({
        d0: longDates[0],
        dd: ddLong,
        n: longDates.map((_, i) => Number((100 * Math.pow(1.00036, i) * (1 + 0.015 * Math.sin(i / 25))).toFixed(4))),
        t: "market_etf",
        s: "yfinance",
      }),
      EU_ROCKET: JSON.stringify({
        d0: shortDates[0],
        dd: ddShort,
        // +42% annualized explosive recent bull sample
        n: shortDates.map((_, i) => Number((100 * Math.pow(1.0014, i) * (1 + 0.02 * Math.cos(i / 11))).toFixed(4))),
        t: "market_etf",
        s: "yfinance",
      }),
      EU_VDTA: JSON.stringify({
        d0: longDates[0],
        dd: ddLong,
        // Simulated negative recent price drift (-1.5%/yr) from rising rates
        n: longDates.map((_, i) => Number((100 * Math.pow(0.99994, i) * (1 + 0.008 * Math.sin(i / 18))).toFixed(4))),
        t: "market_etf",
        s: "yfinance",
      }),
      EU_IB01: JSON.stringify({
        d0: longDates[0],
        dd: ddLong,
        n: longDates.map((_, i) => Number((100 * Math.pow(1.00014, i)).toFixed(4))),
        t: "market_etf",
        s: "yfinance",
      }),
    };

    const benchmarks = {
      SPY: JSON.stringify({
        d0: longDates[0],
        dd: ddLong,
        c: longDates.map((_, i) => Number((400 * Math.pow(1.00035, i)).toFixed(4))),
      }),
      AGG: JSON.stringify({
        d0: longDates[0],
        dd: ddLong,
        c: longDates.map((_, i) => Number((100 * Math.pow(1.0001, i)).toFixed(4))),
      }),
    };

    globalThis.fetch = vi.fn(async () => {
      throw new Error("No external fetch expected");
    }) as unknown as typeof fetch;

    const db = createRegimeMockDb({ funds, series, benchmarks, us10y: 4.86, us3m: 4.26 });
    const lab = new StrategyLab(db);
    const res = await lab.runAnalysis(
      ["SPYL.L", "ROCKET", "VDTA.L", "IB01.L"],
      3650,
      0.4,
      undefined,
      {
        capital: 1000000,
        years: 15,
        inflation: 2.5,
        rebalance_mode: "annual",
        regime_scenario: "baseline",
      },
      undefined,
      "forward_looking",
      "USD"
    );

    // 1. Short-sample hype fund (1.4Y) gets "low" confidence & 0% historical weight -> does not extrapolate +42%
    expect(res.asset_stats["ROCKET"].sample_confidence).toBe("low");
    expect(res.asset_stats["ROCKET"].effective_history_weight).toBe(0);
    expect(res.asset_stats["ROCKET"].expected_return).toBeLessThan(0.13);

    // 2. Elevated 10Y (4.86%): intermediate sovereign VDTA.L expected return > short-rate decaying IB01.L
    expect(res.asset_stats["VDTA.L"].expected_return).toBeGreaterThan(res.asset_stats["IB01.L"].expected_return);

    // 3. all_regime preserves balanced defensive allocation
    expect(res.all_regime).toBeDefined();
    const defWeight = (res.all_regime!.allocations["VDTA.L"] || 0) + (res.all_regime!.allocations["IB01.L"] || 0);
    expect(defWeight).toBeGreaterThanOrEqual(0.19);
    expect(res.optimizer_diagnostics?.weight_rationale?.length).toBeGreaterThan(0);

    // 4. Intraday drawdown is calibrated (>= |annual drawdown|) and 4 regimes + rebalance comparison are present
    const mc = res.monte_carlo;
    expect(mc.intraday_drawdown).toBeDefined();
    expect(Math.abs(mc.intraday_drawdown!.p50)).toBeGreaterThanOrEqual(Math.abs(mc.drawdown.p50));
    expect(mc.rebalance_comparison?.buy_and_hold_p50_series).toHaveLength(16);
    expect(mc.regime_comparison?.map((r) => r.id)).toEqual(["baseline", "rate_cut", "stagflation", "early_bear"]);

    // 5. Report template slots inject live yields & 4-regime matrix (no hardcoded 4.5% rate)
    const reportPayload = {
      lab_result: res,
      mc_settings: { capital: 1000000, years: 15, inflation_pct: 2.5 },
      client_info: { name: "Test Client" },
      base_currency: "USD",
    };
    const ctx = normalizeReportContext(reportPayload);
    const nar = buildDeterministicReportNarrative(ctx);
    expect(nar.macro_and_strategy).toContain("4.86%");
    expect(nar.macro_and_strategy).not.toContain("维持 4.5% 高位");
    expect(nar.risk_and_stress_commentary).toContain("盘中峰值");

    const docxBytes = await generateWealthReportDocx(reportPayload, {} as any);
    expect(docxBytes.byteLength).toBeGreaterThan(4000);
    expect(String.fromCharCode(docxBytes[0], docxBytes[1])).toBe("PK");
  });
});
