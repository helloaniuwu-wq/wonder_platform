import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearQuantStoreCaches } from "../quantStore";
import {
  clearDataProviderCaches,
  getAssetMetadata,
  getHistoricalPrice,
  getMarketData,
  nextIsoDate,
} from "./dataProvider";

describe("dataProvider D1 row-read optimizations", () => {
  beforeEach(() => {
    clearQuantStoreCaches();
    clearDataProviderCaches();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("nextIsoDate advances YYYY-MM-DD across month and leap-day boundaries", () => {
    expect(nextIsoDate("2025-01-31")).toBe("2025-02-01");
    expect(nextIsoDate("2024-02-28")).toBe("2024-02-29");
    expect(nextIsoDate("2025-12-31")).toBe("2026-01-01");
  });

  it("getHistoricalPrice uses index-friendly date < ? range and caches repeat lookups", async () => {
    const queries: Array<{ sql: string; binds: unknown[] }> = [];

    const db = {
      prepare: (sql: string) => {
        let binds: unknown[] = [];
        const stmt = {
          bind: (...args: unknown[]) => {
            binds = args;
            return stmt;
          },
          first: async <T = any>(): Promise<T | null> => {
            queries.push({ sql, binds });
            if (sql.includes("FROM prices WHERE isin = ? AND date < ?")) {
              return { price: 598.42 } as T;
            }
            return null;
          },
          all: async <T = any>() => ({ results: [] as T[] }),
        };
        return stmt;
      },
    } as unknown as D1Database;

    const px1 = await getHistoricalPrice(db, "SPY", "2025-01-31");
    const px2 = await getHistoricalPrice(db, "SPY", "2025-01-31");

    expect(px1).toBe(598.42);
    expect(px2).toBe(598.42);
    expect(queries.length).toBe(1);
    expect(queries[0].sql).toContain("date < ?");
    expect(queries[0].sql).not.toContain("substr(date, 1, 10) <=");
    expect(queries[0].binds).toEqual(["SPY", "2025-02-01"]);
  });

  it("getAssetMetadata uses resolveQuantFund instead of UPPER(code) full-table scan and caches results", async () => {
    const queries: string[] = [];
    let wqFundsAllCalls = 0;

    const db = {
      prepare: (sql: string) => {
        let binds: unknown[] = [];
        const stmt = {
          bind: (...args: unknown[]) => {
            binds = args;
            return stmt;
          },
          first: async <T = any>(): Promise<T | null> => {
            queries.push(sql);
            void binds;
            return null;
          },
          all: async <T = any>() => {
            queries.push(sql);
            if (sql.includes("FROM wq_funds f")) {
              wqFundsAllCalls++;
              return {
                results: [
                  {
                    slug: "US_QQQ",
                    code: "QQQ",
                    yahoo_ticker: "QQQ",
                    name: "Invesco QQQ Trust",
                    asset_class: "科技成长股票",
                    currency: "USD",
                    is_trackable: 1,
                  },
                ] as T[],
              };
            }
            return { results: [] as T[] };
          },
        };
        return stmt;
      },
    } as unknown as D1Database;

    const meta1 = await getAssetMetadata(db, "QQQ");
    const countAfterFirst = queries.length;
    const meta2 = await getAssetMetadata(db, "QQQ");

    expect(meta1.name).toBe("Invesco QQQ Trust");
    expect(meta1.sector).toBe("科技成长股票");
    expect(meta1.ticker).toBe("QQQ");
    expect(meta2).toEqual(meta1);
    expect(queries.some((q) => q.includes("UPPER(code)"))).toBe(false);
    expect(wqFundsAllCalls).toBe(1);
    expect(queries.length).toBe(countAfterFirst);
  });

  it("getHistoricalPrice prefers Wonder Quant unadjusted NAV and ignores stale >14d price_cache snapshots", async () => {
    const db = {
      prepare: (sql: string) => {
        let binds: unknown[] = [];
        const stmt = {
          bind: (...args: unknown[]) => {
            binds = args;
            return stmt;
          },
          first: async <T = any>(): Promise<T | null> => {
            if (sql.includes("FROM wq_fund_series WHERE slug = ?") && binds[0] === "US_EFV") {
              return {
                slug: "US_EFV",
                currency: "USD",
                series_type: "market_etf",
                source: "yfinance",
                series_json: JSON.stringify({
                  d: ["2026-12-03", "2026-12-10"],
                  n: [39.24, 38.07],
                  a: [38.90, 38.07],
                }),
              } as T;
            }
            if (sql.includes("FROM price_cache WHERE isin = ? AND date < ?")) {
              return { price: 40.37, date: "2026-11-16 05:16:25" } as T;
            }
            return null;
          },
          all: async <T = any>() => {
            if (sql.includes("FROM wq_funds f")) {
              return {
                results: [
                  {
                    slug: "US_EFV",
                    code: "EFV",
                    yahoo_ticker: "EFV",
                    name: "iShares MSCI EAFE Value ETF",
                    asset_class: "成熟市场价值",
                    currency: "USD",
                    is_trackable: 1,
                  },
                ] as T[],
              };
            }
            return { results: [] as T[] };
          },
        };
        return stmt;
      },
    } as unknown as D1Database;

    const pxDec11 = await getHistoricalPrice(db, "EFV", "2026-12-11");
    expect(pxDec11).toBe(38.07);

    const pxDec03 = await getHistoricalPrice(db, "EFV", "2026-12-03");
    expect(pxDec03).toBe(39.24);
  });

  it("getMarketData does not write stale >14d Stooq close prices into price_cache", async () => {
    const writes: string[] = [];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("stooq.com")) {
          const csv = [
            "Date,Open,High,Low,Close,Volume",
            "2024-01-05,50.00,51.00,49.50,50.25,12000",
          ].join("\n");
          return new Response(csv, { status: 200 });
        }
        return new Response("Not Found", { status: 404 });
      })
    );

    const db = {
      prepare: (sql: string) => {
        const stmt = {
          bind: () => stmt,
          first: async () => null,
          all: async () => ({ results: [] }),
          run: async () => {
            writes.push(sql);
            return { success: true, meta: { changes: 1 } };
          },
        };
        return stmt;
      },
    } as unknown as D1Database;

    const md = await getMarketData(db, "STALE_TEST");
    expect(md.price).toBe(0);
    expect(writes.some((s) => s.includes("INSERT OR REPLACE INTO price_cache"))).toBe(false);
  });
});
