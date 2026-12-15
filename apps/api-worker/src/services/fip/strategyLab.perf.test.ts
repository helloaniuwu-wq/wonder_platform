import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearMacroStoreCache } from "../macroStore";
import { clearQuantStoreCaches, sanitizeQuantSeries } from "../quantStore";
import {
  clearDataProviderCaches,
  getDividendMetrics,
  getHistoricalSeries,
  getMarketData,
} from "./dataProvider";
import { StrategyLab } from "./strategyLab";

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

function createPerfMockDb(opts: {
  funds: any[];
  series: Record<string, string>;
  benchmarks?: Record<string, string>;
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
              as_of_date: "2026-12-01",
              us10y_yield: 4.2,
              us3m_yield: 4.3,
              us5y_yield: 4.1,
              yield_curve_10y_3m: -0.1,
              spy_pe_est: 24,
              spy_pe_pctile: 76,
              spy_erp: -0.2,
              hsi_pe_pctile: 20,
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
              regime_flags_json: '["RATES_ELEVATED"]',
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

describe("StrategyLab performance, Yahoo dedup & sanitizeQuantSeries", () => {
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

  it("runs 8 assets x 1260 days x 30y MC fast with 0 external fetches when D1 holds series + SPY benchmark", async () => {
    const dates = genBusinessDates("2021-01-04", 1260);
    const dd = dates.slice(1).map((d, idx) =>
      Math.round((Date.parse(`${d}T00:00:00Z`) - Date.parse(`${dates[idx]}T00:00:00Z`)) / 86400000)
    );

    const tickers = ["F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8"];
    const funds = tickers.map((code, idx) => ({
      slug: `SL_${code}`,
      code,
      aia_code: code,
      isin: `US00000000${idx}1`,
      yahoo_ticker: code,
      name: `Test Fund ${code}`,
      asset_class: idx < 4 ? "股票" : "固定收益",
      currency: "USD",
      is_distributing: 1,
      is_trackable: 1,
      status: "active",
      latest_nav: 100 + idx,
      div_yield_ttm: 0.025,
    }));

    const series: Record<string, string> = {};
    tickers.forEach((code, idx) => {
      const nav = dates.map((_, i) =>
        Number((100 * Math.pow(1 + 0.0002 + idx * 0.00005 + Math.sin(i / (15 + idx)) * 0.004, i > 0 ? 1 : 0) * (1 + i * 0.00025)).toFixed(4))
      );
      series[`SL_${code}`] = JSON.stringify({ d0: dates[0], dd, n: nav, t: "market_etf", s: "yfinance" });
    });
    const spyClose = dates.map((_, i) => Number((400 * (1 + i * 0.0003)).toFixed(4)));
    const benchmarks = {
      SPY: JSON.stringify({ d0: dates[0], dd, c: spyClose }),
    };

    const fetchSpy = vi.fn(async () => {
      throw new Error("Unexpected external fetch");
    });
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    const db = createPerfMockDb({ funds, series, benchmarks });
    const lab = new StrategyLab(db);

    const t0 = performance.now();
    const res = await lab.runAnalysis(
      tickers,
      1825,
      0.35,
      undefined,
      {
        capital: 1000000,
        years: 30,
        withdrawal: 40000,
        withdrawal_start: 1,
        withdrawal_end: 30,
        withdrawal_inflation: true,
        inflation: 2.5,
        target: 1500000,
      },
      0.04,
      "forward_looking",
      "USD"
    );
    const elapsedMs = performance.now() - t0;

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(elapsedMs).toBeLessThan(250);
    expect(res.valid_assets).toHaveLength(8);
    expect(res.benchmark_history.length).toBeGreaterThan(100);

    const allocSum = Object.values(res.max_sharpe.allocations).reduce((a, b) => a + b, 0);
    expect(allocSum).toBeCloseTo(1.0, 2);
    for (const w of Object.values(res.max_sharpe.allocations)) {
      expect(w).toBeLessThanOrEqual(0.35 + 1e-3);
      expect(w).toBeGreaterThanOrEqual(0);
    }

    expect(res.monte_carlo.chart).toHaveLength(31);
    for (const pt of res.monte_carlo.chart) {
      expect(pt.p10).toBeLessThanOrEqual(pt.p25!);
      expect(pt.p25!).toBeLessThanOrEqual(pt.p50);
      expect(pt.p50).toBeLessThanOrEqual(pt.p75!);
      expect(pt.p75!).toBeLessThanOrEqual(pt.p90);
    }
  });

  it("reuses Yahoo chart quote & dividends across getHistoricalSeries -> getMarketData + getDividendMetrics (1 fetch total)", async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const timestamps = Array.from({ length: 40 }, (_, i) => nowSec - (40 - i) * 86400);
    const closes = Array.from({ length: 40 }, (_, i) => 100 + i * 0.25);

    const fetchSpy = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          chart: {
            result: [
              {
                meta: {
                  currency: "USD",
                  longName: "Test Non-Quant ETF",
                  regularMarketPrice: 110.5,
                },
                timestamp: timestamps,
                indicators: {
                  quote: [{ close: closes }],
                  adjclose: [{ adjclose: closes }],
                },
                events: {
                  dividends: {
                    d1: { date: nowSec - 20 * 86400, amount: 1.2 },
                    d2: { date: nowSec - 10 * 86400, amount: 1.3 },
                  },
                },
              },
            ],
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    });
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    const db = createPerfMockDb({ funds: [], series: {} });
    const series = await getHistoricalSeries(db, "NONQ", 1825, true);
    expect(Object.keys(series).length).toBeGreaterThanOrEqual(30);

    const md = await getMarketData(db, "NONQ");
    expect(md.price).toBe(110.5);
    expect(md.name).toBe("Test Non-Quant ETF");

    const dm = await getDividendMetrics(db, "NONQ");
    expect(dm.trailing_sum).toBeCloseTo(2.5, 4);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("sanitizeQuantSeries still repairs 100x regime flips and 2-bar transient glitches while fast-pathing clean series", () => {
    const dates = ["2026-01-01", "2026-01-02", "2026-01-05", "2026-01-06", "2026-01-07", "2026-01-08", "2026-01-09"];
    // Clean series fast-path
    const cleanNav = [10, 10.1, 10.2, 10.15, 10.25, 10.3, 10.35];
    const cleanOut = sanitizeQuantSeries(dates, cleanNav, cleanNav, {});
    expect(cleanOut.nav).toEqual(cleanNav);

    // 100x flip + 2-bar spike glitch
    const dirtyNav = [1000, 10.1, 10.2, 85, 88, 10.3, 10.35];
    const dirtyOut = sanitizeQuantSeries(dates, dirtyNav, dirtyNav, {});
    expect(dirtyOut.nav[0]).toBeCloseTo(10, 4);
    expect(dirtyOut.nav[3]).toBeGreaterThan(10.15);
    expect(dirtyOut.nav[3]).toBeLessThan(10.35);
    expect(dirtyOut.nav[4]).toBeGreaterThan(10.15);
    expect(dirtyOut.nav[4]).toBeLessThan(10.35);
  });

  it("repairs an adj_nav adjustment-factor break (Z07_F 2026-11-25) without touching smooth nav", () => {
    const dates = [
      "2026-11-20", "2026-11-23", "2026-11-24", "2026-11-25", "2026-11-30", "2026-12-09",
    ];
    const nav = [7.8385, 7.8696, 7.8416, 7.7458, 7.9273, 7.9153];
    // History is dividend-adjusted (~1.468x); the official snapshots append adj_nav = nav.
    const adj = [11.5090, 11.5540, 11.5130, 7.7458, 7.9273, 7.9153];
    const out = sanitizeQuantSeries(dates, nav, adj, {});
    const scale = 11.5130 / 7.7458;

    expect(out.nav).toEqual(nav);
    expect(out.adj_nav[3]).toBeCloseTo(11.5130, 4);
    expect(out.adj_nav[5]).toBeCloseTo(7.9153 * scale, 4);
    // Adjusted tail day-over-day move should track nav, not collapse 32%.
    const tailRet = out.adj_nav[3] / out.adj_nav[2] - 1;
    expect(Math.abs(tailRet)).toBeLessThan(0.02);
  });

  it("does not mistake a real >20% nav plunge for an adjustment break", () => {
    const dates = ["2026-01-01", "2026-01-02", "2026-01-05", "2026-01-06"];
    const nav = [10, 10, 7.5, 7.6];
    const out = sanitizeQuantSeries(dates, nav, [...nav], {});
    expect(out.adj_nav[2]).toBeCloseTo(7.5, 4);
    expect(out.nav[2]).toBeCloseTo(7.5, 4);
  });
});
