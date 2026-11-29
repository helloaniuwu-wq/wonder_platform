import { beforeEach, describe, expect, it, vi } from "vitest";
import { getDividendHistory } from "./dataProvider";
import { PortfolioEngine } from "./portfolioEngine";
import { clearQuantStoreCaches } from "../quantStore";

interface MockFundRow {
  slug: string;
  code: string;
  aia_code: string;
  isin: string;
  yahoo_ticker: string | null;
  name: string;
  asset_class: string;
  currency: string;
  is_distributing: number;
  commentary: string;
  tags_json: string;
  latest_nav: number;
  status: string;
}

function makeMockDb(
  funds: MockFundRow[],
  seriesBySlug: Record<string, string>,
  fxRates: Record<string, number> = { HKDUSD: 0.128 }
): D1Database {
  return {
    prepare: (sql: string) => {
      const runQuery = (binds: unknown[]) => {
        const s = sql.trim();
        if (s.includes("FROM wq_funds") && s.includes("LEFT JOIN wq_fund_metrics")) {
          return { allRows: funds, firstRow: funds[0] || null };
        }
        if (s.includes("FROM wq_funds")) {
          const key = String(binds[0] || "").toUpperCase();
          const hit = funds.find(
            (f) =>
              f.code.toUpperCase() === key ||
              f.aia_code.toUpperCase() === key ||
              f.isin.toUpperCase() === key ||
              f.slug.toUpperCase() === key
          );
          return { allRows: hit ? [hit] : [], firstRow: hit || null };
        }
        if (s.includes("FROM wq_fund_series")) {
          const slug = String(binds[0] || "");
          const sj = seriesBySlug[slug];
          const row = sj
            ? { slug, currency: "USD", series_type: "proxy_underlying", source: "aia_fundinfo2", series_json: sj }
            : null;
          return { allRows: row ? [row] : [], firstRow: row };
        }
        if (s.includes("FROM wq_fx_series")) {
          const pair = String(binds[0] || "").toUpperCase();
          const rate = fxRates[pair];
          const row = rate ? { pair, latest_rate: rate, series_json: JSON.stringify({ d: ["2026-11-25"], r: [rate] }) } : null;
          return { allRows: row ? [row] : [], firstRow: row };
        }
        return { allRows: [], firstRow: null };
      };
      return {
        bind: (...binds: unknown[]) => ({
          first: async <T>() => runQuery(binds).firstRow as T | null,
          all: async <T>() => ({ results: runQuery(binds).allRows as T[] }),
          run: async () => ({ meta: { changes: 0 } }),
        }),
        first: async <T>() => runQuery([]).firstRow as T | null,
        all: async <T>() => ({ results: runQuery([]).allRows as T[] }),
      };
    },
    batch: async () => [],
  } as unknown as D1Database;
}

describe("Z-series distributing funds dividend pipeline", () => {
  beforeEach(() => {
    clearQuantStoreCaches();
  });

  it("getDividendHistory reads wq_fund_series.v dividends for Z* distributing funds even when dividend_cache is empty", async () => {
    const db = makeMockDb(
      [
        {
          slug: "Z36_TEST",
          code: "Z36_T",
          aia_code: "Z36_T",
          isin: "LU000000Z36T",
          yahoo_ticker: "0P0001QUBW",
          name: "Amundi Funds - US Short Term Bond A2 USD MTD3 (D) (Dis)",
          asset_class: "固定收益",
          currency: "USD",
          is_distributing: 1,
          commentary: "Distributing",
          tags_json: "[]",
          latest_nav: 48.51,
          status: "active",
        },
        {
          slug: "W06_TEST",
          code: "W06_T",
          aia_code: "W06_T",
          isin: "LU000000W06T",
          yahoo_ticker: "0P00000SBX",
          name: "Amundi Funds - US Short Term Bond A2 USD (C) Acc",
          asset_class: "固定收益",
          currency: "USD",
          is_distributing: 0,
          commentary: "累积不派息",
          tags_json: "[]",
          latest_nav: 8.48,
          status: "active",
        },
      ],
      {
        Z36_TEST: JSON.stringify({
          d: ["2026-09-01", "2026-09-11", "2026-10-01", "2026-11-02"],
          n: [48.6, 48.57, 48.55, 48.51],
          v: [
            [0, 0.2041],
            [2, 0.2041],
            [3, 0.2041],
          ],
        }),
        W06_TEST: JSON.stringify({
          d: ["2026-09-11", "2026-11-25"],
          n: [8.42, 8.48],
          v: [[1, 0.99]],
        }),
      }
    );

    const zDivs = await getDividendHistory(db, "LU000000Z36T", "2026-09-11");
    expect(zDivs).toEqual({
      "2026-10-01": 0.2041,
      "2026-11-02": 0.2041,
    });

    const accDivs = await getDividendHistory(db, "LU000000W06T", "2026-09-11");
    expect(accDivs).toEqual({});
  });

  it("PortfolioEngine.getDividendDetails & applyDividends resolve non-USD fund currency and credit CASH wallet", async () => {
    const db = makeMockDb(
      [
        {
          slug: "ZHK_TEST",
          code: "ZHK_T",
          aia_code: "ZHK_T",
          isin: "LU000000ZHKT",
          yahoo_ticker: null,
          name: "Test HKD Monthly Payout Fund (Dis)",
          asset_class: "固定收益",
          currency: "HKD",
          is_distributing: 1,
          commentary: "HKD Dis",
          tags_json: "[]",
          latest_nav: 10.0,
          status: "active",
        },
      ],
      {
        ZHK_TEST: JSON.stringify({
          d: ["2026-09-11", "2026-10-01", "2026-11-02"],
          n: [10.0, 10.0, 10.0],
          v: [
            [1, 0.05],
            [2, 0.05],
          ],
        }),
      }
    );

    const engine = new PortfolioEngine(db, 9999);
    engine.meta = {
      id: 9999,
      name: "Test HKD Payout",
      base_currency: "USD",
      dividend_strategy: "CASH",
      target_allocations: { LU000000ZHKT: 1 },
      created_at: "2026-09-11",
    };
    engine.transactions = [
      { date: "2026-09-11", isin: "CASH_USD", type: "CASH_IN", shares: 1, price: 1280 },
      { date: "2026-09-11", isin: "LU000000ZHKT", type: "BUY", shares: 1000, price: 10.0 },
    ];

    const details = await engine.getDividendDetails();
    expect(details).toHaveLength(2);
    expect(details[0].currency).toBe("HKD");
    expect(details[0].total_amount).toBe(50);

    const base = await engine.buildBaseHoldings();
    const { portfolio, cashBalances } = await engine.applyDividends(base);
    // 2 payouts * 50 HKD = 100 HKD = 12.8 USD
    expect(cashBalances.CASH_HKD).toBeCloseTo(100, 6);
    expect(portfolio.LU000000ZHKT.total_div_cash).toBeCloseTo(12.8, 6);
    expect(engine.dividendsReceivedBase.LU000000ZHKT).toBeCloseTo(12.8, 6);
  });
});
