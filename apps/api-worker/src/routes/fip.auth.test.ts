import { describe, expect, it, vi } from "vitest";
import app, { isAllowedOrigin } from "../index";
import { createAccessToken } from "../utils/auth";
import type { Env } from "../types";

interface MockState {
  users: Record<string, { id: string; email: string; name: string; role: string; is_active: number; is_verified: number }>;
  portfolios: Record<number, { id: number; name: string; user_id: string | null; is_public: number; base_currency: string; dividend_strategy: string; target_allocations: string; sort_order: number; created_at: string }>;
  transactions: Record<number, { id: number; portfolio_id: number }>;
  manual_dividends: Record<number, { id: number; portfolio_id: number }>;
  advisor_clients: Array<{ advisor_id: string; client_id: string; is_active: number }>;
  portfolio_ilp_config: Record<number, { portfolio_id: number; enabled: number; age: number; gender: string; smoker: number; premium: number; currency: string; enrollment_rate: number | null; updated_at: string }>;
  lab_scenarios: Record<number, { id: number; name: string; assets_json: string; weights_json: string; settings_json: string; summary_json: string; chart_json: string; user_id: string | null; created_at: string }>;
  advisory_cases: Record<string, { id: string; user_id: string; client_name: string; payload_json: string; has_ai_report: number; created_at: string; updated_at: string }>;
  nextScenarioId: number;
}

function createMockDb(state: MockState): D1Database {
  const prepare = (sql: string) => {
    let params: unknown[] = [];
    const stmt = {
      bind: (...args: unknown[]) => {
        params = args;
        return stmt;
      },
      first: async <T = unknown>(): Promise<T | null> => {
        if (sql.includes("FROM users WHERE id = ?")) {
          const user = state.users[String(params[0])];
          return (user && user.is_active === 1 ? user : null) as T | null;
        }
        if (sql.includes("FROM portfolios WHERE id = ?")) {
          const p = state.portfolios[Number(params[0])];
          return (p || null) as T | null;
        }
        if (sql.includes("FROM portfolio_ilp_config WHERE portfolio_id = ?")) {
          const cfg = state.portfolio_ilp_config[Number(params[0])];
          return (cfg || null) as T | null;
        }
        if (sql.includes("FROM advisor_clients WHERE advisor_id = ? AND client_id = ?")) {
          const hit = state.advisor_clients.find(
            (ac) => ac.advisor_id === params[0] && ac.client_id === params[1] && ac.is_active === 1
          );
          return (hit ? { 1: 1 } : null) as T | null;
        }
        if (sql.includes("FROM transactions WHERE id = ?")) {
          const tx = state.transactions[Number(params[0])];
          return (tx || null) as T | null;
        }
        if (sql.includes("FROM manual_dividends WHERE id = ?")) {
          const div = state.manual_dividends[Number(params[0])];
          return (div || null) as T | null;
        }
        if (sql.includes("FROM portfolio_stats_cache WHERE portfolio_id = ?")) {
          return { total_nav: 1000, last_updated: "2026-01-01T00:00:00Z" } as T;
        }
        if (sql.includes("FROM lab_scenarios WHERE id = ?")) {
          const sc = state.lab_scenarios[Number(params[0])];
          return (sc || null) as T | null;
        }
        if (sql.includes("FROM advisory_cases WHERE id = ?")) {
          const ac = state.advisory_cases[String(params[0])];
          return (ac || null) as T | null;
        }
        return null;
      },
      all: async <T = unknown>() => {
        if (sql.includes("FROM transactions WHERE portfolio_id = ?")) {
          const pid = Number(params[0]);
          const rows = Object.values(state.transactions).filter((t) => t.portfolio_id === pid);
          return { results: rows as T[], success: true, meta: {} as any };
        }
        if (sql.includes("FROM lab_scenarios")) {
          const allRows = Object.values(state.lab_scenarios);
          const filtered = sql.includes("WHERE user_id = ?")
            ? allRows.filter((s) => s.user_id === params[0])
            : allRows;
          return { results: filtered as T[], success: true, meta: {} as any };
        }
        if (sql.includes("FROM advisory_cases WHERE user_id = ?")) {
          const rows = Object.values(state.advisory_cases).filter((r) => r.user_id === params[0]);
          return { results: rows as T[], success: true, meta: {} as any };
        }
        return { results: [] as T[], success: true, meta: {} as any };
      },
      run: async () => {
        if (sql.includes("INSERT OR REPLACE INTO portfolio_ilp_config")) {
          const pid = Number(params[0]);
          state.portfolio_ilp_config[pid] = {
            portfolio_id: pid,
            enabled: Number(params[1] ?? 1),
            age: Number(params[2] ?? 35),
            gender: String(params[3] ?? "male"),
            smoker: Number(params[4] ?? 0),
            premium: Number(params[5] ?? 0),
            currency: String(params[6] ?? "USD"),
            enrollment_rate: params[7] != null ? Number(params[7]) : null,
            updated_at: String(params[8] ?? new Date().toISOString()),
          };
        }
        if (sql.includes("INSERT INTO lab_scenarios")) {
          const id = state.nextScenarioId++;
          state.lab_scenarios[id] = {
            id,
            name: String(params[0] ?? ""),
            assets_json: String(params[1] ?? "[]"),
            weights_json: String(params[2] ?? "{}"),
            settings_json: String(params[3] ?? "{}"),
            summary_json: String(params[4] ?? "{}"),
            chart_json: String(params[5] ?? "[]"),
            user_id: params[6] != null ? String(params[6]) : null,
            created_at: String(params[7] ?? new Date().toISOString()),
          };
          return { success: true, meta: { changes: 1, last_row_id: id } as any };
        }
        if (sql.includes("UPDATE lab_scenarios SET")) {
          const setClause = sql.slice(sql.indexOf("SET ") + 4, sql.indexOf(" WHERE id = ?"));
          const cols = setClause.split(",").map((part) => part.trim().split("=")[0].trim());
          const targetId = Number(params[params.length - 1]);
          const row = state.lab_scenarios[targetId];
          if (row) {
            cols.forEach((col, idx) => {
              (row as any)[col] = params[idx];
            });
          }
          return { success: true, meta: { changes: row ? 1 : 0, last_row_id: targetId } as any };
        }
        if (sql.includes("INSERT INTO advisory_cases")) {
          const id = String(params[0]);
          const existing = state.advisory_cases[id];
          state.advisory_cases[id] = {
            id,
            user_id: String(params[1]),
            client_name: String(params[2] ?? ""),
            payload_json: String(params[3] ?? "{}"),
            has_ai_report: Number(params[4] ?? 0),
            created_at: existing?.created_at || String(params[5] ?? new Date().toISOString()),
            updated_at: String(params[6] ?? new Date().toISOString()),
          };
          return { success: true, meta: { changes: 1, last_row_id: 1 } as any };
        }
        if (sql.includes("DELETE FROM advisory_cases WHERE id = ? AND user_id = ?")) {
          const id = String(params[0]);
          const uid = String(params[1]);
          const existing = state.advisory_cases[id];
          if (existing && existing.user_id === uid) {
            delete state.advisory_cases[id];
            return { success: true, meta: { changes: 1, last_row_id: 0 } as any };
          }
          return { success: true, meta: { changes: 0, last_row_id: 0 } as any };
        }
        if (sql.includes("UPDATE portfolios SET sort_order = ? WHERE id = ?")) {
          const order = Number(params[0]);
          const pid = Number(params[1]);
          if (state.portfolios[pid]) {
            state.portfolios[pid].sort_order = order;
          }
          return { success: true, meta: { changes: state.portfolios[pid] ? 1 : 0, last_row_id: 0 } as any };
        }
        return { success: true, meta: { changes: 1, last_row_id: 1 } as any };
      },
    };
    return stmt;
  };
  const batch = async (stmts: Array<{ run: () => Promise<any> }>) => {
    const out = [];
    for (const s of stmts) {
      out.push(await s.run());
    }
    return out;
  };
  return { prepare, batch } as unknown as D1Database;
}

function makeEnv(state: MockState, overrides: Partial<Env> = {}): Env {
  return {
    DB: createMockDb(state),
    BUCKET: {} as R2Bucket,
    APP_NAME: "Test",
    ENVIRONMENT: "test",
    JWT_SECRET: "unit-test-secret-32-chars-minimum",
    ACCESS_TOKEN_EXPIRE_MINUTES: "60",
    OPENROUTER_API_KEY: "",
    OPENROUTER_BASE_URL: "",
    OPENROUTER_VISION_MODEL: "",
    OPENROUTER_DEEPSEEK_MODEL: "",
    DEEPSEEK_BASE_URL: "",
    DEEPSEEK_MODEL: "",
    CORS_ORIGINS: "https://fis.wonderwisdom.online",
    ...overrides,
  };
}

function makeState(): MockState {
  return {
    users: {
      "owner-1": { id: "owner-1", email: "o@test.com", name: "Owner", role: "free", is_active: 1, is_verified: 1 },
      "other-1": { id: "other-1", email: "x@test.com", name: "Other", role: "free", is_active: 1, is_verified: 1 },
      "adv-1": { id: "adv-1", email: "a1@test.com", name: "Adv1", role: "advisor", is_active: 1, is_verified: 1 },
      "adv-2": { id: "adv-2", email: "a2@test.com", name: "Adv2", role: "advisor", is_active: 1, is_verified: 1 },
      "admin-1": { id: "admin-1", email: "ad@test.com", name: "Admin", role: "admin", is_active: 1, is_verified: 1 },
    },
    portfolios: {
      1: {
        id: 1,
        name: "Public Demo",
        user_id: null,
        is_public: 1,
        base_currency: "USD",
        dividend_strategy: "CASH",
        target_allocations: "{}",
        sort_order: 1,
        created_at: "2026-01-01T00:00:00Z",
      },
      10: {
        id: 10,
        name: "Private Portfolio",
        user_id: "owner-1",
        is_public: 0,
        base_currency: "USD",
        dividend_strategy: "CASH",
        target_allocations: "{}",
        sort_order: 2,
        created_at: "2026-01-01T00:00:00Z",
      },
      11: {
        id: 11,
        name: "Private Portfolio Two",
        user_id: "owner-1",
        is_public: 0,
        base_currency: "HKD",
        dividend_strategy: "REINVEST",
        target_allocations: "{}",
        sort_order: 3,
        created_at: "2026-01-01T00:00:00Z",
      },
    },
    transactions: { 100: { id: 100, portfolio_id: 10 } },
    manual_dividends: { 200: { id: 200, portfolio_id: 10 } },
    advisor_clients: [{ advisor_id: "adv-1", client_id: "owner-1", is_active: 1 }],
    portfolio_ilp_config: {},
    lab_scenarios: {},
    advisory_cases: {},
    nextScenarioId: 1,
  };
}

describe("CORS origin whitelist", () => {
  it("allows expected domains and localhost", () => {
    expect(isAllowedOrigin("https://wonderwisdom.online")).toBe(true);
    expect(isAllowedOrigin("https://fis.wonderwisdom.online")).toBe(true);
    expect(isAllowedOrigin("https://preview-123.fis-hub.pages.dev")).toBe(true);
    expect(isAllowedOrigin("http://localhost:5175")).toBe(true);
    expect(isAllowedOrigin("http://127.0.0.1:3000")).toBe(true);
  });

  it("rejects spoofing and arbitrary origins", () => {
    expect(isAllowedOrigin("https://evil.com")).toBe(false);
    expect(isAllowedOrigin("https://evilwonderwisdom.online")).toBe(false);
    expect(isAllowedOrigin("https://localhost.evil.com")).toBe(false);
    expect(isAllowedOrigin("not-a-url")).toBe(false);
  });
});

describe("JWT secret enforcement", () => {
  it("throws 500 when JWT_SECRET and SECRET_KEY are missing", async () => {
    const env = makeEnv(makeState(), { JWT_SECRET: undefined, SECRET_KEY: undefined });
    await expect(createAccessToken({ sub: "owner-1" }, env)).rejects.toThrow("伺服器未設定 JWT 密鑰");
  });
});

describe("FIP routes authorization & IDOR protection", () => {
  it("blocks unauthenticated access to private portfolio read endpoints", async () => {
    const env = makeEnv(makeState());
    for (const path of ["/api/portfolios/10", "/api/heartbeat/10", "/api/portfolios/transactions/10"]) {
      const res = await app.fetch(new Request(`http://localhost${path}`), env);
      expect(res.status).toBe(401);
    }
  });

  it("allows unauthenticated read of public portfolio but blocks write", async () => {
    const state = makeState();
    const env = makeEnv(state);
    const readRes = await app.fetch(new Request("http://localhost/api/portfolios/1"), env);
    expect(readRes.status).toBe(200);

    const otherToken = await createAccessToken({ sub: "other-1" }, env);
    const writeRes = await app.fetch(
      new Request("http://localhost/api/portfolios/1", {
        method: "PUT",
        headers: { Authorization: `Bearer ${otherToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Hacked" }),
      }),
      env
    );
    expect(writeRes.status).toBe(403);
  });

  it("enforces owner, assigned advisor, and admin access on private portfolios", async () => {
    const env = makeEnv(makeState());
    const ownerToken = await createAccessToken({ sub: "owner-1" }, env);
    const otherToken = await createAccessToken({ sub: "other-1" }, env);
    const adv1Token = await createAccessToken({ sub: "adv-1" }, env);
    const adv2Token = await createAccessToken({ sub: "adv-2" }, env);
    const adminToken = await createAccessToken({ sub: "admin-1" }, env);

    // Other user & unassigned advisor -> 403
    for (const tok of [otherToken, adv2Token]) {
      const getRes = await app.fetch(
        new Request("http://localhost/api/portfolios/10", { headers: { Authorization: `Bearer ${tok}` } }),
        env
      );
      expect(getRes.status).toBe(403);

      const putRes = await app.fetch(
        new Request("http://localhost/api/portfolios/10", {
          method: "PUT",
          headers: { Authorization: `Bearer ${tok}`, "Content-Type": "application/json" },
          body: JSON.stringify({ name: "X" }),
        }),
        env
      );
      expect(putRes.status).toBe(403);
    }

    // Owner, assigned advisor, admin -> 200
    for (const tok of [ownerToken, adv1Token, adminToken]) {
      const getRes = await app.fetch(
        new Request("http://localhost/api/portfolios/10", { headers: { Authorization: `Bearer ${tok}` } }),
        env
      );
      expect(getRes.status).toBe(200);

      const putRes = await app.fetch(
        new Request("http://localhost/api/portfolios/10", {
          method: "PUT",
          headers: { Authorization: `Bearer ${tok}`, "Content-Type": "application/json" },
          body: JSON.stringify({ name: "Updated" }),
        }),
        env
      );
      expect(putRes.status).toBe(200);
    }
  });

  it("prevents IDOR on deleting transactions and manual dividends", async () => {
    const env = makeEnv(makeState());
    const otherToken = await createAccessToken({ sub: "other-1" }, env);

    const delTx = await app.fetch(
      new Request("http://localhost/api/portfolios/transactions/100", {
        method: "DELETE",
        headers: { Authorization: `Bearer ${otherToken}` },
      }),
      env
    );
    expect(delTx.status).toBe(403);

    const delDiv = await app.fetch(
      new Request("http://localhost/api/dividends/manual/200", {
        method: "DELETE",
        headers: { Authorization: `Bearer ${otherToken}` },
      }),
      env
    );
    expect(delDiv.status).toBe(403);
  });

  it("requires authentication for POST /lab/generate-report", async () => {
    const env = makeEnv(makeState());
    const res = await app.fetch(
      new Request("http://localhost/api/lab/generate-report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      }),
      env
    );
    expect(res.status).toBe(401);
  });
});

describe("FIP input validation", () => {
  it("rejects non-numeric portfolio IDs with 400", async () => {
    const env = makeEnv(makeState());
    const res = await app.fetch(new Request("http://localhost/api/portfolios/abc"), env);
    expect(res.status).toBe(400);
  });

  it("rejects invalid portfolio creation payloads with 400", async () => {
    const env = makeEnv(makeState());
    const token = await createAccessToken({ sub: "owner-1" }, env);

    const emptyName = await app.fetch(
      new Request("http://localhost/api/portfolios/new", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ name: "   " }),
      }),
      env
    );
    expect(emptyName.status).toBe(400);

    const badCurrency = await app.fetch(
      new Request("http://localhost/api/portfolios/new", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Test", base_currency: "INVALID" }),
      }),
      env
    );
    expect(badCurrency.status).toBe(400);

    const reinvestOk = await app.fetch(
      new Request("http://localhost/api/portfolios/new", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Reinvest Test", base_currency: "USD", dividend_strategy: "REINVEST" }),
      }),
      env
    );
    expect(reinvestOk.status).toBe(200);
  });

  it("rejects invalid transaction payloads with 400", async () => {
    const env = makeEnv(makeState());
    const token = await createAccessToken({ sub: "owner-1" }, env);

    const badType = await app.fetch(
      new Request("http://localhost/api/portfolios/transactions/10", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ isin: "SPY", type: "HACK", shares: 10, price: 100 }),
      }),
      env
    );
    expect(badType.status).toBe(400);

    const badShares = await app.fetch(
      new Request("http://localhost/api/portfolios/transactions/10", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ isin: "SPY", type: "BUY", shares: -5, price: 100 }),
      }),
      env
    );
    expect(badShares.status).toBe(400);
  });
});

describe("Observability & Request ID", () => {
  it("attaches X-Request-Id header on responses and includes request_id on errors", async () => {
    const env = makeEnv(makeState());
    const okRes = await app.fetch(new Request("http://localhost/health"), env);
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get("X-Request-Id")).toBeTruthy();

    const errRes = await app.fetch(
      new Request("http://localhost/api/portfolios/abc", { headers: { "X-Request-Id": "req-123" } }),
      env
    );
    expect(errRes.status).toBe(400);
    const body = (await errRes.json()) as { detail: string; request_id: string };
    expect(body.request_id).toBe("req-123");
  });

  it("preserves CORS headers on POST /api/quant/recommend/explain SSE responses", async () => {
    const env = makeEnv(makeState(), { DEEPSEEK_API_KEY: "ds-test-key" });
    const token = await createAccessToken({ sub: "adv-1" }, env);

    const enc = new TextEncoder();
    const upstreamSse = new ReadableStream({
      start(controller) {
        controller.enqueue(
          enc.encode(
            `data: ${JSON.stringify({
              choices: [{ delta: { reasoning_content: "评估利率周期与核心卫星结构..." } }],
            })}\n\n`
          )
        );
        controller.enqueue(
          enc.encode(
            `data: ${JSON.stringify({
              choices: [
                {
                  delta: {
                    content:
                      '### 一、客观研判\n维持核心配置。\n<tactical_json>{"tactical_summary_zh":"维持核心","adjusted_holdings":[{"lab_id":"VOO","adjusted_weight_pct":100,"reason_zh":"核心保留"}],"lab_directives":{"cma_mode":"historical","capital":100000,"years":5}}</tactical_json>',
                  },
                },
              ],
            })}\n\n`
          )
        );
        controller.enqueue(enc.encode("data: [DONE]\n\n"));
        controller.close();
      },
    });

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(upstreamSse, {
        status: 200,
        headers: { "Content-Type": "text/event-stream; charset=utf-8" },
      })
    );

    try {
      const preflightRes = await app.fetch(
        new Request("http://localhost/api/quant/recommend/explain", {
          method: "OPTIONS",
          headers: {
            Origin: "https://fis.wonderwisdom.online",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "accept,authorization,content-type",
          },
        }),
        env
      );
      expect(preflightRes.status).toBe(204);
      expect(preflightRes.headers.get("Access-Control-Allow-Origin")).toBe("https://fis.wonderwisdom.online");
      expect((preflightRes.headers.get("Access-Control-Allow-Headers") || "").toLowerCase()).toContain("accept");

      const res = await app.fetch(
        new Request("http://localhost/api/quant/recommend/explain", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            Origin: "https://fis.wonderwisdom.online",
            "Content-Type": "application/json",
            Accept: "text/event-stream",
          },
          body: JSON.stringify({
            model: "deepseek-pro",
            stream: true,
            profile: { initial_capital: 100000, horizon_years: 5 },
            recommendation: {
              basket: [
                {
                  lab_id: "VOO",
                  code: "VOO",
                  name: "Vanguard S&P 500 ETF",
                  bucket: "CORE_EQUITY",
                  weight_pct: 100,
                },
              ],
            },
          }),
        }),
        env
      );

      expect(res.status).toBe(200);
      expect(res.headers.get("Access-Control-Allow-Origin")).toBe("https://fis.wonderwisdom.online");
      expect(res.headers.get("Access-Control-Allow-Credentials")).toBe("true");
      expect(res.headers.get("Content-Type")).toContain("text/event-stream");

      const text = await res.text();
      expect(text).toContain("event: progress");
      expect(text).toContain("event: result");
      expect(text).toContain("维持核心配置");
    } finally {
      fetchSpy.mockRestore();
    }
  });
});

describe("Per-Portfolio ILP Config Isolation", () => {
  it("stores and retrieves independent gender/age ILP settings per portfolio with validation and IDOR guard", async () => {
    const state = makeState();
    const env = makeEnv(state);
    const ownerToken = await createAccessToken({ sub: "owner-1" }, env);
    const otherToken = await createAccessToken({ sub: "other-1" }, env);

    // 1. Unconfigured portfolio returns configured=false
    const initRes = await app.fetch(
      new Request("http://localhost/api/portfolios/10/ilp-config", {
        headers: { Authorization: `Bearer ${ownerToken}` },
      }),
      env
    );
    expect(initRes.status).toBe(200);
    const initJson = (await initRes.json()) as any;
    expect(initJson.configured).toBe(false);
    expect(initJson.enabled).toBe(false);

    // 2. Save female age 46 on portfolio 10 and male age 32 (using legacy 'M') on portfolio 11
    const put10 = await app.fetch(
      new Request("http://localhost/api/portfolios/10/ilp-config", {
        method: "PUT",
        headers: { Authorization: `Bearer ${ownerToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          enabled: true,
          age: 46,
          gender: "F",
          smoker: false,
          premium: 500000,
          currency: "USD",
          enrollment_rate: null,
        }),
      }),
      env
    );
    expect(put10.status).toBe(200);

    const put11 = await app.fetch(
      new Request("http://localhost/api/portfolios/11/ilp-config", {
        method: "PUT",
        headers: { Authorization: `Bearer ${ownerToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          enabled: true,
          age: 32,
          gender: "male",
          smoker: true,
          premium: 800000,
          currency: "HKD",
          enrollment_rate: 0.055,
        }),
      }),
      env
    );
    expect(put11.status).toBe(200);

    // Verify independent reads without cross-contamination
    const get10 = (await (
      await app.fetch(
        new Request("http://localhost/api/portfolios/10/ilp-config", {
          headers: { Authorization: `Bearer ${ownerToken}` },
        }),
        env
      )
    ).json()) as any;
    expect(get10.configured).toBe(true);
    expect(get10.gender).toBe("female");
    expect(get10.age).toBe(46);
    expect(get10.premium).toBe(500000);

    const get11 = (await (
      await app.fetch(
        new Request("http://localhost/api/portfolios/11/ilp-config", {
          headers: { Authorization: `Bearer ${ownerToken}` },
        }),
        env
      )
    ).json()) as any;
    expect(get11.configured).toBe(true);
    expect(get11.gender).toBe("male");
    expect(get11.age).toBe(32);
    expect(get11.smoker).toBe(true);
    expect(get11.currency).toBe("HKD");
    expect(get11.enrollment_rate).toBe(0.055);

    // 3. Reject invalid gender or out-of-range age with 400
    const badGender = await app.fetch(
      new Request("http://localhost/api/portfolios/10/ilp-config", {
        method: "PUT",
        headers: { Authorization: `Bearer ${ownerToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({ age: 40, gender: "X", premium: 100000 }),
      }),
      env
    );
    expect(badGender.status).toBe(400);

    const badAge = await app.fetch(
      new Request("http://localhost/api/portfolios/10/ilp-config", {
        method: "PUT",
        headers: { Authorization: `Bearer ${ownerToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({ age: 99, gender: "male", premium: 100000 }),
      }),
      env
    );
    expect(badAge.status).toBe(400);

    // 4. IDOR protection blocks non-owner from modifying portfolio 10 ILP config
    const idorRes = await app.fetch(
      new Request("http://localhost/api/portfolios/10/ilp-config", {
        method: "PUT",
        headers: { Authorization: `Bearer ${otherToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({ age: 40, gender: "male", premium: 100000 }),
      }),
      env
    );
    expect(idorRes.status).toBe(403);
  });
});

describe("Strategy Lab Scenario Save & Update", () => {
  it("supports creating, full overwriting via PUT without losing ILP/insurance/currency, rename-only PUT, and IDOR guard", async () => {
    const state = makeState();
    const env = makeEnv(state);
    const ownerToken = await createAccessToken({ sub: "owner-1" }, env);
    const otherToken = await createAccessToken({ sub: "other-1" }, env);

    // 1. Save new scenario with ILP + Savings Insurance + base_currency
    const saveRes = await app.fetch(
      new Request("http://localhost/api/lab/scenarios/save", {
        method: "POST",
        headers: { Authorization: `Bearer ${ownerToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "初始UCITS方案",
          assets: ["CSPX", "IBTA"],
          custom_weights: { CSPX: 60, IBTA: 40 },
          mc_settings: { capital: 500000, years: 20, withdrawal: 15000 },
          summary: { capital: 500000, withdrawal: 15000, years: 20 },
          chart_data: [],
          base_currency: "HKD",
          days_back: 3650,
          ilp_enabled: true,
          ilp_config: { age: 38, gender: "female", smoker: false, totalPremium: 500000, currency: "HKD" },
          insurance_enabled: true,
          insurance_plan: { policy_name: "盈御3", years: [] },
          insurance_alpha_low: 0.75,
          insurance_alpha_high: 1.15,
        }),
      }),
      env
    );
    expect(saveRes.status).toBe(200);
    const saveJson = (await saveRes.json()) as any;
    expect(saveJson.id).toBe(1);

    // 2. Full overwrite via PUT updates assets/weights/MC/ILP while preserving insurance_plan when untouched
    const putUpdate = await app.fetch(
      new Request("http://localhost/api/lab/scenarios/1", {
        method: "PUT",
        headers: { Authorization: `Bearer ${ownerToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "优化后UCITS方案",
          assets: ["CSPX", "VWRA", "IB01"],
          custom_weights: { CSPX: 40, VWRA: 30, IB01: 30 },
          mc_settings: { capital: 800000, years: 25, withdrawal: 24000 },
          summary: { capital: 800000, withdrawal: 24000, years: 25, sharpe_ratio: 1.12 },
          chart_data: [{ year: 1, p50: 840000 }],
          base_currency: "USD",
          ilp_enabled: true,
          ilp_config: { age: 39, gender: "female", smoker: false, totalPremium: 800000, currency: "USD" },
        }),
      }),
      env
    );
    expect(putUpdate.status).toBe(200);
    const putJson = (await putUpdate.json()) as any;
    expect(putJson.name).toBe("优化后UCITS方案");
    expect(putJson.message).toBe("方案已更新保存");

    // 3. Rename-only PUT leaves all settings intact
    const putRename = await app.fetch(
      new Request("http://localhost/api/lab/scenarios/1", {
        method: "PUT",
        headers: { Authorization: `Bearer ${ownerToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({ name: "客户最终确认版" }),
      }),
      env
    );
    expect(putRename.status).toBe(200);
    expect(((await putRename.json()) as any).message).toBe("方案名称已更新");

    const getRes = await app.fetch(
      new Request("http://localhost/api/lab/scenarios/1", {
        headers: { Authorization: `Bearer ${ownerToken}` },
      }),
      env
    );
    expect(getRes.status).toBe(200);
    const loaded = (await getRes.json()) as any;
    expect(loaded.name).toBe("客户最终确认版");
    expect(loaded.assets).toEqual(["CSPX", "VWRA", "IB01"]);
    expect(loaded.weights).toEqual({ CSPX: 40, VWRA: 30, IB01: 30 });
    expect(loaded.base_currency).toBe("USD");
    expect(loaded.ilp_enabled).toBe(true);
    expect(loaded.ilp_config.age).toBe(39);
    expect(loaded.insurance_enabled).toBe(true);
    expect(loaded.insurance_plan.policy_name).toBe("盈御3");
    expect(loaded.chart_data).toEqual([{ year: 1, p50: 840000 }]);

    // 4. Cross-user PUT is blocked with 403
    const blockedPut = await app.fetch(
      new Request("http://localhost/api/lab/scenarios/1", {
        method: "PUT",
        headers: { Authorization: `Bearer ${otherToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({ name: "恶意覆盖" }),
      }),
      env
    );
    expect(blockedPut.status).toBe(403);

    // 5. Partial PUT updates ai_narrative & client_info without clobbering existing fields
    const aiUpdateRes = await app.fetch(
      new Request("http://localhost/api/lab/scenarios/1", {
        method: "PUT",
        headers: { Authorization: `Bearer ${ownerToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          client_info: { name: "Erin", age: 42, extra_notes: "关注抗通胀" },
          ai_narrative: {
            executive_summary: "AI 定制执行摘要内容",
            macro_and_strategy: "AI 定制宏观研判内容",
            model_used: "deepseek-reasoner",
          },
        }),
      }),
      env
    );
    expect(aiUpdateRes.status).toBe(200);

    const listRes = await app.fetch(
      new Request("http://localhost/api/lab/scenarios", {
        headers: { Authorization: `Bearer ${ownerToken}` },
      }),
      env
    );
    expect(listRes.status).toBe(200);
    const listJson = (await listRes.json()) as any[];
    expect(listJson[0].has_ai_narrative).toBe(true);
    expect(listJson[0].client_name).toBe("Erin");

    const loadedWithAiRes = await app.fetch(
      new Request("http://localhost/api/lab/scenarios/1", {
        headers: { Authorization: `Bearer ${ownerToken}` },
      }),
      env
    );
    const loadedWithAi = (await loadedWithAiRes.json()) as any;
    expect(loadedWithAi.ai_narrative.executive_summary).toBe("AI 定制执行摘要内容");
    expect(loadedWithAi.client_info.name).toBe("Erin");
    expect(loadedWithAi.assets).toEqual(["CSPX", "VWRA", "IB01"]);
    expect(loadedWithAi.insurance_enabled).toBe(true);
  });

  it("saves, lists, isolates, and deletes /api/quant/advisory-cases", async () => {
    const state = makeState();
    const env = makeEnv(state);
    const ownerToken = await createAccessToken({ sub: "owner-1" }, env);
    const otherToken = await createAccessToken({ sub: "other-1" }, env);

    const postRes = await app.fetch(
      new Request("http://localhost/api/quant/advisory-cases", {
        method: "POST",
        headers: { Authorization: `Bearer ${ownerToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          id: "adv_case_1",
          savedAt: "2026-12-01T14:00:00Z",
          clientName: "Erin",
          formData: { clientName: "Erin", initialCapital: 50000 },
          result: { target_envelope: { risk_label_zh: "均衡稳健型" } },
          aiAnalysis: { analysis: "## AI 研判报告正文", model_used: "deepseek-pro" },
          aiAnalysisByBasket: { core: { analysis: "## AI 研判报告正文", model_used: "deepseek-pro" } },
        }),
      }),
      env
    );
    expect(postRes.status).toBe(200);
    const postJson = (await postRes.json()) as any;
    expect(postJson.has_ai_report).toBe(true);

    const listOwner = await app.fetch(
      new Request("http://localhost/api/quant/advisory-cases", {
        headers: { Authorization: `Bearer ${ownerToken}` },
      }),
      env
    );
    expect(listOwner.status).toBe(200);
    const listOwnerJson = (await listOwner.json()) as any;
    expect(listOwnerJson.cases).toHaveLength(1);
    expect(listOwnerJson.cases[0].clientName).toBe("Erin");
    expect(listOwnerJson.cases[0].aiAnalysisByBasket.core.analysis).toContain("AI 研判报告正文");

    // Cross-user overwrite or delete is forbidden
    const crossPost = await app.fetch(
      new Request("http://localhost/api/quant/advisory-cases", {
        method: "POST",
        headers: { Authorization: `Bearer ${otherToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({ id: "adv_case_1", clientName: "Hijack" }),
      }),
      env
    );
    expect(crossPost.status).toBe(403);

    const crossDel = await app.fetch(
      new Request("http://localhost/api/quant/advisory-cases/adv_case_1", {
        method: "DELETE",
        headers: { Authorization: `Bearer ${otherToken}` },
      }),
      env
    );
    expect(crossDel.status).toBe(403);

    const delOwner = await app.fetch(
      new Request("http://localhost/api/quant/advisory-cases/adv_case_1", {
        method: "DELETE",
        headers: { Authorization: `Bearer ${ownerToken}` },
      }),
      env
    );
    expect(delOwner.status).toBe(200);

    const listAfterDel = await app.fetch(
      new Request("http://localhost/api/quant/advisory-cases", {
        headers: { Authorization: `Bearer ${ownerToken}` },
      }),
      env
    );
    expect(((await listAfterDel.json()) as any).cases).toHaveLength(0);
  });

  it("PUT /api/portfolios/reorder is not shadowed by /portfolios/:id and updates sort_order for admin", async () => {
    const state = makeState();
    const env = makeEnv(state);
    const adminToken = await createAccessToken({ sub: "admin-1" }, env);

    const res = await app.fetch(
      new Request("http://localhost/api/portfolios/reorder", {
        method: "PUT",
        headers: { Authorization: `Bearer ${adminToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({ ordered_ids: [11, 1, 10] }),
      }),
      env
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.success).toBe(true);
    expect(body.updated_count).toBe(3);
    expect(state.portfolios[11].sort_order).toBe(1);
    expect(state.portfolios[1].sort_order).toBe(2);
    expect(state.portfolios[10].sort_order).toBe(3);
  });

  it("PUT /api/portfolios/reorder skips read-only public portfolios without 403 for non-admin users", async () => {
    const state = makeState();
    const env = makeEnv(state);
    const ownerToken = await createAccessToken({ sub: "owner-1" }, env);

    const res = await app.fetch(
      new Request("http://localhost/api/portfolios/reorder", {
        method: "PUT",
        headers: { Authorization: `Bearer ${ownerToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({ ordered_ids: [11, 1, 10] }),
      }),
      env
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.success).toBe(true);
    expect(body.updated_count).toBe(2);
    expect(state.portfolios[11].sort_order).toBe(1);
    expect(state.portfolios[1].sort_order).toBe(1); // public demo untouched
    expect(state.portfolios[10].sort_order).toBe(3);
  });
});
