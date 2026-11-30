import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../index";
import { createAccessToken } from "../utils/auth";
import { resetRiskProfileRateLimiter } from "./riskProfiles";
import { sendRiskProfileAdminEmail } from "../services/riskProfileNotifier";
import type { Env } from "../types";

interface MockState {
  users: Record<
    string,
    { id: string; email: string; name: string; role: string; is_active: number; is_verified: number; created_at: string }
  >;
  advisor_clients: Array<{ advisor_id: string; client_id: string; is_active: number }>;
  risk_profiles: Array<Record<string, any>>;
  audit_logs: Array<Record<string, any>>;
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
          const u = state.users[String(params[0])];
          if (!u) return null;
          if (sql.includes("is_active = 1") && u.is_active !== 1) return null;
          return u as T;
        }
        if (sql.includes("FROM advisor_clients WHERE advisor_id = ? AND client_id = ?")) {
          const found = state.advisor_clients.find(
            (ac) =>
              ac.advisor_id === String(params[0]) &&
              ac.client_id === String(params[1]) &&
              ac.is_active === 1
          );
          return (found ? { "1": 1 } : null) as T | null;
        }
        if (sql.includes("FROM risk_profiles WHERE id = ?")) {
          const found = state.risk_profiles.find((r) => r.id === String(params[0]));
          return (found || null) as T | null;
        }
        return null;
      },
      all: async <T = unknown>() => {
        if (sql.includes("FROM risk_profiles rp")) {
          let rows: Array<Record<string, any>> = state.risk_profiles.map((rp) => {
            const u = rp.client_user_id ? state.users[rp.client_user_id] : null;
            return {
              ...rp,
              client_name: u ? u.name : null,
              client_email: u ? u.email : null,
            };
          });
          let idx = 0;
          if (sql.includes("ac.advisor_id = ?")) {
            const advId = String(params[idx++]);
            rows = rows.filter(
              (r) =>
                !r.client_user_id ||
                state.advisor_clients.some(
                  (ac) =>
                    ac.advisor_id === advId &&
                    ac.client_id === r.client_user_id &&
                    ac.is_active === 1
                )
            );
          }
          if (sql.includes("WHERE rp.client_user_id = ?") || sql.includes("AND rp.client_user_id = ?")) {
            const cid = String(params[idx++]);
            rows = rows.filter((r) => r.client_user_id === cid);
          }
          if (sql.includes("WHERE rp.client_user_id IS NULL") || sql.includes("AND rp.client_user_id IS NULL")) {
            rows = rows.filter((r) => !r.client_user_id);
          }
          if (sql.includes("rp.effective_level = ?")) {
            const lvl = Number(params[idx++]);
            rows = rows.filter((r) => Number(r.effective_level) === lvl);
          }
          if (sql.includes("LOWER(rp.id) LIKE ?")) {
            const rawLike = String(params[idx] || "");
            const needle = rawLike.replace(/%/g, "").toLowerCase();
            rows = rows.filter((r) =>
              [r.id, r.respondent_name, r.contact, r.email, r.archetype, r.client_name]
                .map((v) => String(v || "").toLowerCase())
                .some((v) => v.includes(needle))
            );
          }
          rows.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
          return { results: rows as T[], success: true, meta: {} as any };
        }
        if (sql.includes("FROM risk_profiles") && sql.includes("WHERE client_user_id = ?")) {
          const cid = String(params[0]);
          const rows = state.risk_profiles
            .filter((r) => r.client_user_id === cid)
            .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
          return { results: rows as T[], success: true, meta: {} as any };
        }
        if (sql.includes("FROM risk_profiles") && sql.includes("WHERE client_user_id IN")) {
          const ids = new Set(params.map(String));
          const rows = state.risk_profiles
            .filter((r) => r.client_user_id && ids.has(String(r.client_user_id)))
            .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
          return { results: rows as T[], success: true, meta: {} as any };
        }
        if (sql.includes("FROM advisor_clients ac") && sql.includes("JOIN users u")) {
          const advId = String(params[0]);
          const rows = state.advisor_clients
            .filter((ac) => ac.advisor_id === advId && ac.is_active === 1)
            .map((ac) => {
              const u = state.users[ac.client_id];
              const adv = state.users[ac.advisor_id];
              return {
                ...u,
                advisor_id: adv?.id || null,
                advisor_name: adv?.name || null,
                portfolio_count: 0,
                insurance_count: 0,
              };
            });
          return { results: rows as T[], success: true, meta: {} as any };
        }
        return { results: [] as T[], success: true, meta: {} as any };
      },
      run: async () => {
        if (sql.includes("INSERT INTO risk_profiles")) {
          const [
            id,
            client_user_id,
            respondent_name,
            contact,
            email,
            note,
            effective_level,
            capacity_level,
            capacity_score,
            tolerance_level,
            tolerance_score,
            required_level,
            horizon_cap_pct,
            archetype,
            ips_type,
            warnings_json,
            payload_json,
            source,
            created_at,
            updated_at,
          ] = params;
          state.risk_profiles.push({
            id,
            client_user_id,
            respondent_name,
            contact,
            email,
            note,
            effective_level,
            capacity_level,
            capacity_score,
            tolerance_level,
            tolerance_score,
            required_level,
            horizon_cap_pct,
            archetype,
            ips_type,
            warnings_json,
            payload_json,
            source,
            created_at,
            updated_at,
          });
        } else if (sql.includes("UPDATE risk_profiles SET client_user_id = ?, updated_at = ? WHERE id = ?")) {
          const [cid, updatedAt, id] = params;
          const row = state.risk_profiles.find((r) => r.id === String(id));
          if (row) {
            row.client_user_id = cid;
            row.updated_at = updatedAt;
          }
        } else if (sql.includes("DELETE FROM risk_profiles WHERE id = ?")) {
          const id = String(params[0]);
          state.risk_profiles = state.risk_profiles.filter((r) => r.id !== id);
        } else if (sql.includes("INSERT INTO audit_logs")) {
          state.audit_logs.push({
            user_id: params[0],
            action: params[1],
            resource_type: params[2],
            resource_id: params[3],
            detail_json: params[4],
            created_at: params[5],
          });
        }
        return { success: true, meta: {} as any };
      },
    };
    return stmt;
  };

  return { prepare } as unknown as D1Database;
}

function makeEnv(db: D1Database): Env {
  return {
    DB: db,
    BUCKET: {} as any,
    APP_NAME: "Wonder Test",
    ENVIRONMENT: "test",
    JWT_SECRET: "unit-test-jwt-secret-key-1234567890",
    ACCESS_TOKEN_EXPIRE_MINUTES: "60",
    OPENROUTER_API_KEY: "",
    OPENROUTER_BASE_URL: "",
    OPENROUTER_VISION_MODEL: "",
    OPENROUTER_DEEPSEEK_MODEL: "",
    DEEPSEEK_BASE_URL: "",
    DEEPSEEK_MODEL: "",
    CORS_ORIGINS: "",
  };
}

function samplePayload(effectiveLevel = 2) {
  return {
    schema_version: "wonder-risk-profiler-v2.0",
    assessed_at: "2026-11-30T06:00:00.000Z",
    axes: {
      capacity: { score: 52, level: 3, label: "L3", caps_applied: [] },
      tolerance: { score: 41, level: effectiveLevel, label: `L${effectiveLevel}`, caps_applied: [] },
      required: { level: 4, label: "L4" },
      effective: { level: effectiveLevel, label: "L2 稳健现金流型", ips_b3_tier: "低档", bottleneck: "主观心理情绪受限" },
    },
    ips_prefill: {
      B5_horizon_equity_cap_pct: 60,
      ips_recommended_type: "企业主 / 资产已集中型",
    },
    fis_lab_constraints: {
      effective_level: effectiveLevel,
      ips_b3_tier: "低档",
      max_equity_pct: 35,
      horizon_equity_cap_pct: 60,
      horizon_years_min: 5,
      target_vol_min_pct: 4,
      target_vol_max_pct: 6,
      max_drawdown_budget_pct: 10,
      insomnia_drawdown_pct: 20,
      underwater_tolerance_months: 6,
      cashflow_mode: "ACCUMULATE",
    },
    warnings: ["GAP_EXPECTATION"],
    archetype: "踏空焦虑型",
    answers: { Q1: "D", Q9: "D" },
  };
}

describe("riskProfiles routes", () => {
  let state: MockState;
  let env: Env;

  afterEach(() => {
    vi.restoreAllMocks();
  });

  beforeEach(() => {
    resetRiskProfileRateLimiter();
    state = {
      users: {
        "u-admin": { id: "u-admin", email: "admin@wonder.test", name: "Admin", role: "admin", is_active: 1, is_verified: 1, created_at: "2026-01-01" },
        "u-adv1": { id: "u-adv1", email: "adv1@wonder.test", name: "Advisor 1", role: "advisor", is_active: 1, is_verified: 1, created_at: "2026-01-01" },
        "u-cli1": { id: "u-cli1", email: "cli1@wonder.test", name: "Alice Client", role: "premium", is_active: 1, is_verified: 1, created_at: "2026-01-01" },
        "u-cli2": { id: "u-cli2", email: "cli2@wonder.test", name: "Bob Other", role: "free", is_active: 1, is_verified: 1, created_at: "2026-01-01" },
      },
      advisor_clients: [{ advisor_id: "u-adv1", client_id: "u-cli1", is_active: 1 }],
      risk_profiles: [],
      audit_logs: [],
    };
    env = makeEnv(createMockDb(state));
  });

  it("rejects invalid POST /api/risk-profiles payloads with 400", async () => {
    const res1 = await app.fetch(
      new Request("http://localhost/api/risk-profiles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ respondentName: "", payload: samplePayload(2) }),
      }),
      env
    );
    expect(res1.status).toBe(400);

    const res2 = await app.fetch(
      new Request("http://localhost/api/risk-profiles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ respondentName: "Guest", payload: { axes: { effective: { level: 9 } } } }),
      }),
      env
    );
    expect(res2.status).toBe(400);
  });

  it("allows anonymous guest submission and auto-binds logged-in client", async () => {
    const guestRes = await app.fetch(
      new Request("http://localhost/api/risk-profiles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          respondentName: "访客张先生",
          contact: "wx_zhang",
          note: "教育金",
          payload: samplePayload(2),
        }),
      }),
      env
    );
    expect(guestRes.status).toBe(201);
    const guestData = (await guestRes.json()) as any;
    expect(guestData.ok).toBe(true);
    expect(guestData.id).toMatch(/^RP-\d{8}-[0-9A-F]{6}$/);
    expect(guestData.client_user_id).toBeNull();

    const cliToken = await createAccessToken({ sub: "u-cli1", role: "premium" }, env);
    const cliRes = await app.fetch(
      new Request("http://localhost/api/risk-profiles", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${cliToken}`,
        },
        body: JSON.stringify({
          respondentName: "Alice",
          contact: "alice@example.com",
          payload: samplePayload(3),
        }),
      }),
      env
    );
    expect(cliRes.status).toBe(201);
    const cliData = (await cliRes.json()) as any;
    expect(cliData.client_user_id).toBe("u-cli1");

    const mineRes = await app.fetch(
      new Request("http://localhost/api/risk-profiles/mine", {
        headers: { Authorization: `Bearer ${cliToken}` },
      }),
      env
    );
    expect(mineRes.status).toBe(200);
    const mineData = (await mineRes.json()) as any;
    expect(mineData.profiles).toHaveLength(1);
    expect(mineData.profiles[0].effective_level).toBe(3);
  });

  it("enforces role boundaries on advisor/admin endpoints and binds/deletes with audit log", async () => {
    // Seed 3 records: guest, adv1's client (cli1), unrelated client (cli2)
    state.risk_profiles.push(
      {
        id: "RP-20261130-GUEST1",
        client_user_id: null,
        respondent_name: "访客李女士",
        contact: "1380000",
        email: "",
        note: "养老",
        effective_level: 2,
        capacity_level: 2,
        capacity_score: 40,
        tolerance_level: 2,
        tolerance_score: 42,
        required_level: 3,
        horizon_cap_pct: 35,
        archetype: "守成避险型",
        ips_type: "收入提领型",
        warnings_json: '["GAP_EXPECTATION"]',
        payload_json: JSON.stringify(samplePayload(2)),
        source: "wonder-hub",
        created_at: "2026-11-30 10:00:00",
        updated_at: "2026-11-30 10:00:00",
      },
      {
        id: "RP-20261130-CLI001",
        client_user_id: "u-cli1",
        respondent_name: "Alice Client",
        contact: "cli1@wonder.test",
        email: "cli1@wonder.test",
        note: "",
        effective_level: 3,
        capacity_level: 4,
        capacity_score: 70,
        tolerance_level: 3,
        tolerance_score: 55,
        required_level: 3,
        horizon_cap_pct: 60,
        archetype: "理性复利型",
        ips_type: "长期增值型",
        warnings_json: "[]",
        payload_json: JSON.stringify(samplePayload(3)),
        source: "wonder-hub",
        created_at: "2026-11-30 11:00:00",
        updated_at: "2026-11-30 11:00:00",
      },
      {
        id: "RP-20261130-CLI002",
        client_user_id: "u-cli2",
        respondent_name: "Bob Other",
        contact: "",
        email: "",
        note: "",
        effective_level: 4,
        capacity_level: 4,
        capacity_score: 75,
        tolerance_level: 4,
        tolerance_score: 78,
        required_level: 4,
        horizon_cap_pct: 80,
        archetype: "自信博弈型",
        ips_type: "长期增值型",
        warnings_json: "[]",
        payload_json: JSON.stringify(samplePayload(4)),
        source: "wonder-hub",
        created_at: "2026-11-30 12:00:00",
        updated_at: "2026-11-30 12:00:00",
      }
    );

    const cliToken = await createAccessToken({ sub: "u-cli1", role: "premium" }, env);
    const advToken = await createAccessToken({ sub: "u-adv1", role: "advisor" }, env);
    const adminToken = await createAccessToken({ sub: "u-admin", role: "admin" }, env);

    // Non-advisor forbidden
    const forbiddenRes = await app.fetch(
      new Request("http://localhost/api/advisor/risk-profiles", {
        headers: { Authorization: `Bearer ${cliToken}` },
      }),
      env
    );
    expect(forbiddenRes.status).toBe(403);

    // Advisor sees guest + cli1, NOT cli2
    const advRes = await app.fetch(
      new Request("http://localhost/api/advisor/risk-profiles", {
        headers: { Authorization: `Bearer ${advToken}` },
      }),
      env
    );
    expect(advRes.status).toBe(200);
    const advData = (await advRes.json()) as any;
    expect(advData.profiles.map((p: any) => p.id)).toEqual([
      "RP-20261130-CLI001",
      "RP-20261130-GUEST1",
    ]);

    // Advisor binds guest record to cli1 (their client) -> 200; cannot bind to cli2 -> 403
    const bindBadRes = await app.fetch(
      new Request("http://localhost/api/advisor/risk-profiles/RP-20261130-GUEST1/bind", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${advToken}` },
        body: JSON.stringify({ client_user_id: "u-cli2" }),
      }),
      env
    );
    expect(bindBadRes.status).toBe(403);

    const bindOkRes = await app.fetch(
      new Request("http://localhost/api/advisor/risk-profiles/RP-20261130-GUEST1/bind", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${advToken}` },
        body: JSON.stringify({ client_user_id: "u-cli1" }),
      }),
      env
    );
    expect(bindOkRes.status).toBe(200);
    expect(state.audit_logs.some((l) => l.action === "BIND_RISK_PROFILE")).toBe(true);

    // Advisor clients list attaches latest_risk_profile
    const clientsRes = await app.fetch(
      new Request("http://localhost/api/advisor/clients", {
        headers: { Authorization: `Bearer ${advToken}` },
      }),
      env
    );
    expect(clientsRes.status).toBe(200);
    const clientsData = (await clientsRes.json()) as any[];
    expect(clientsData[0].latest_risk_profile?.id).toBe("RP-20261130-CLI001");

    // Advisor cannot delete -> 403; Admin deletes -> 200 + audit log
    const advDel = await app.fetch(
      new Request("http://localhost/api/admin/risk-profiles/RP-20261130-GUEST1", {
        method: "DELETE",
        headers: { Authorization: `Bearer ${advToken}` },
      }),
      env
    );
    expect(advDel.status).toBe(403);

    const adminDel = await app.fetch(
      new Request("http://localhost/api/admin/risk-profiles/RP-20261130-GUEST1", {
        method: "DELETE",
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
      env
    );
    expect(adminDel.status).toBe(200);
    expect(state.risk_profiles.some((r) => r.id === "RP-20261130-GUEST1")).toBe(false);
    expect(state.audit_logs.some((l) => l.action === "DELETE_RISK_PROFILE")).toBe(true);
  });

  it("sends escaped admin email notification to ADMIN_EMAIL via Resend on POST /api/risk-profiles", async () => {
    const state: MockState = {
      users: {},
      advisor_clients: [],
      risk_profiles: [],
      audit_logs: [],
    };
    const db = createMockDb(state);
    const env: Env = {
      ...makeEnv(db),
      RESEND_API_KEY: "re_test_123456",
      ADMIN_EMAIL: "27050016@qq.com",
    };

    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ id: "email-ok-1" }), { status: 200 })
    );

    const res = await app.fetch(
      new Request("http://localhost/api/risk-profiles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          respondentName: "Alice <VIP>",
          contact: "alice@example.com",
          email: "alice@example.com",
          note: "Test & Note",
          source: "wonder-hub-desktop",
          payload: samplePayload(3),
        }),
      }),
      env
    );

    expect(res.status).toBe(201);
    const body = (await res.json()) as any;
    expect(body.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.resend.com/emails");
    const sentPayload = JSON.parse(String(init?.body || "{}"));
    expect(sentPayload.to).toEqual(["27050016@qq.com"]);
    expect(sentPayload.reply_to).toBe("alice@example.com");
    expect(sentPayload.subject).toContain("Alice <VIP>");
    expect(sentPayload.subject).toContain(body.id);
    expect(sentPayload.html).toContain("Alice &lt;VIP&gt;");
    expect(sentPayload.html).toContain("Test &amp; Note");
  });

  it("falls back to onboarding@resend.dev when primary domain sender returns 403", async () => {
    const state: MockState = { users: {}, advisor_clients: [], risk_profiles: [], audit_logs: [] };
    const env: Env = {
      ...makeEnv(createMockDb(state)),
      RESEND_API_KEY: "re_test_123456",
      ADMIN_EMAIL: "27050016@qq.com",
    };

    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(JSON.stringify({ message: "Domain not verified" }), { status: 403 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: "email-fallback-1" }), { status: 200 }));

    const result = await sendRiskProfileAdminEmail(env, {
      id: "RP-20261130-FALLBK",
      createdAt: "2026-11-30 15:30:00",
      respondentName: "Bob",
      contact: "wechat_bob",
      email: "",
      note: "",
      source: "wonder-hub-mobile",
      clientUser: null,
      effectiveLevel: 2,
      effectiveLabel: "L2 稳健现金流型",
      bottleneck: "主观心理情绪受限",
      capLevel: 3,
      capScore: 52,
      tolLevel: 2,
      tolScore: 41,
      reqLevel: 4,
      horizonCapPct: 60,
      archetype: "踏空焦虑型",
      ipsType: "企业主 / 资产已集中型",
      warnings: ["GAP_EXPECTATION"],
    });

    expect(result).toEqual({ sent: true, status: 200, fallbackUsed: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const secondPayload = JSON.parse(String(fetchMock.mock.calls[1][1]?.body || "{}"));
    expect(secondPayload.from).toBe("WONDER Platform <onboarding@resend.dev>");
  });

  it("still persists profile (201) when RESEND_API_KEY is unconfigured or Resend throws network error", async () => {
    const state: MockState = { users: {}, advisor_clients: [], risk_profiles: [], audit_logs: [] };
    const db = createMockDb(state);

    // Case A: RESEND_API_KEY missing
    const envNoKey: Env = {
      ...makeEnv(db),
      ADMIN_EMAIL: "27050016@qq.com",
    };
    const res1 = await app.fetch(
      new Request("http://localhost/api/risk-profiles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          respondentName: "NoKey Client",
          contact: "wx_123",
          payload: samplePayload(2),
        }),
      }),
      envNoKey
    );
    expect(res1.status).toBe(201);
    expect(state.risk_profiles).toHaveLength(1);

    // Case B: Resend throws network error
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("ECONNRESET"));
    const envWithKey: Env = {
      ...makeEnv(db),
      RESEND_API_KEY: "re_test_123456",
      ADMIN_EMAIL: "27050016@qq.com",
    };
    const res2 = await app.fetch(
      new Request("http://localhost/api/risk-profiles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          respondentName: "NetErr Client",
          contact: "wx_456",
          payload: samplePayload(4),
        }),
      }),
      envWithKey
    );
    expect(res2.status).toBe(201);
    expect(state.risk_profiles).toHaveLength(2);
  });
});
