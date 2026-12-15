import { Hono } from "hono";
import { Env, Variables } from "../types";
import { HttpError, requireUser } from "../utils/auth";
import { ensureRiskProfilesSchema } from "./riskProfiles";

export const advisorRouter = new Hono<{ Bindings: Env; Variables: Variables }>();

interface LatestRiskProfileSummary {
  id: string;
  effective_level: number;
  capacity_level: number;
  tolerance_level: number;
  required_level: number;
  archetype: string;
  ips_type: string;
  warnings_count: number;
  created_at: string;
}

async function fetchLatestRiskProfilesMap(
  db: D1Database,
  clientIds: string[]
): Promise<Map<string, LatestRiskProfileSummary>> {
  const map = new Map<string, LatestRiskProfileSummary>();
  if (clientIds.length === 0) return map;
  try {
    await ensureRiskProfilesSchema(db);
    const placeholders = clientIds.map(() => "?").join(",");
    const { results } = await db
      .prepare(
        `SELECT id, client_user_id, effective_level, capacity_level, tolerance_level,
                required_level, archetype, ips_type, warnings_json, created_at
         FROM risk_profiles
         WHERE client_user_id IN (${placeholders})
         ORDER BY created_at DESC, id DESC`
      )
      .bind(...clientIds)
      .all<Record<string, any>>();

    for (const row of results || []) {
      const cid = String(row.client_user_id || "");
      if (!cid || map.has(cid)) continue;
      let warningsCount = 0;
      try {
        const parsed = JSON.parse(String(row.warnings_json || "[]"));
        if (Array.isArray(parsed)) warningsCount = parsed.length;
      } catch {
        warningsCount = 0;
      }
      map.set(cid, {
        id: String(row.id),
        effective_level: Number(row.effective_level || 1),
        capacity_level: Number(row.capacity_level || 1),
        tolerance_level: Number(row.tolerance_level || 1),
        required_level: Number(row.required_level || 1),
        archetype: String(row.archetype || ""),
        ips_type: String(row.ips_type || ""),
        warnings_count: warningsCount,
        created_at: String(row.created_at || ""),
      });
    }
  } catch (err) {
    console.warn("[advisor] failed to load latest risk profiles:", err);
  }
  return map;
}

/** 验证当前用户是否为顾问或管理员 */
async function requireAdvisorOrAdmin(c: any) {
  const user = await requireUser(c);
  if (user.role !== "advisor" && user.role !== "admin") {
    throw new HttpError(403, "權限不足，僅限財務顧問或系統管理員訪問");
  }
  return user;
}

/**
 * GET /advisor/clients
 * 获取当前顾问的名下客户；若是管理员则获取所有客户
 */
advisorRouter.get("/clients", async (c) => {
  const user = await requireAdvisorOrAdmin(c);

  if (user.role === "admin") {
    const { results } = await c.env.DB.prepare(
      `SELECT 
        u.id, 
        u.name, 
        u.email, 
        u.role,
        u.is_active,
        u.created_at, 
        NULL as last_login_at,
        adv.id as advisor_id,
        adv.name as advisor_name,
        (SELECT COUNT(*) FROM portfolios p WHERE p.user_id = u.id) as portfolio_count,
        (SELECT COUNT(*) FROM insurance_plans ip WHERE ip.client_id = u.id) as insurance_count
      FROM users u
      LEFT JOIN advisor_clients ac ON ac.client_id = u.id AND ac.is_active = 1
      LEFT JOIN users adv ON adv.id = ac.advisor_id
      WHERE u.role IN ('free', 'premium') OR ac.id IS NOT NULL
      ORDER BY u.created_at DESC`
    ).all();

    const rows = results || [];
    const riskMap = await fetchLatestRiskProfilesMap(
      c.env.DB,
      rows.map((r: any) => String(r.id))
    );

    return c.json(
      rows.map((row: any) => ({
        ...row,
        is_active: Boolean(row.is_active),
        portfolio_count: Number(row.portfolio_count || 0),
        insurance_count: Number(row.insurance_count || 0),
        latest_risk_profile: riskMap.get(String(row.id)) || null,
      }))
    );
  }

  // 顾问角色：仅查绑定到自身的客户
  const { results } = await c.env.DB.prepare(
    `SELECT 
      u.id, 
      u.name, 
      u.email, 
      u.role,
      u.is_active,
      u.created_at, 
      NULL as last_login_at,
      adv.id as advisor_id,
      adv.name as advisor_name,
      (SELECT COUNT(*) FROM portfolios p WHERE p.user_id = u.id) as portfolio_count,
      (SELECT COUNT(*) FROM insurance_plans ip WHERE ip.client_id = u.id) as insurance_count
    FROM advisor_clients ac
    JOIN users u ON u.id = ac.client_id
    LEFT JOIN users adv ON adv.id = ac.advisor_id
    WHERE ac.advisor_id = ? AND ac.is_active = 1
    ORDER BY u.name ASC`
  )
    .bind(user.id)
    .all();

  const rows = results || [];
  const riskMap = await fetchLatestRiskProfilesMap(
    c.env.DB,
    rows.map((r: any) => String(r.id))
  );

  return c.json(
    rows.map((row: any) => ({
      ...row,
      is_active: Boolean(row.is_active),
      portfolio_count: Number(row.portfolio_count || 0),
      insurance_count: Number(row.insurance_count || 0),
      latest_risk_profile: riskMap.get(String(row.id)) || null,
    }))
  );
});

/**
 * GET /advisor/clients/:client_id/portfolios
 * 获取指定客户的投资组合列表
 */
advisorRouter.get("/clients/:client_id/portfolios", async (c) => {
  const user = await requireAdvisorOrAdmin(c);
  const clientId = c.req.param("client_id");

  // 顾问权限检查
  if (user.role !== "admin") {
    const link = await c.env.DB.prepare(
      "SELECT 1 FROM advisor_clients WHERE advisor_id = ? AND client_id = ? AND is_active = 1"
    )
      .bind(user.id, clientId)
      .first();
    if (!link) {
      throw new HttpError(403, "該客戶不在你的服務範圍內");
    }
  }

  const { results } = await c.env.DB.prepare(
    `SELECT p.id, p.name, p.dividend_strategy, p.base_currency, p.target_allocations,
            p.is_public, p.sort_order, p.user_id, p.created_at,
            (SELECT MIN(t.date) FROM transactions t
             WHERE t.portfolio_id = p.id AND t.isin NOT LIKE 'CASH%') AS first_trade_date
     FROM portfolios p
     WHERE p.user_id = ?
     ORDER BY p.sort_order ASC, p.created_at DESC`
  )
    .bind(clientId)
    .all();

  return c.json(
    (results || []).map((p: any) => ({
      id: p.id,
      name: p.name,
      base_currency: p.base_currency || "USD",
      dividend_strategy: p.dividend_strategy || "CASH",
      target_allocations: p.target_allocations ? JSON.parse(p.target_allocations) : {},
      is_public: Boolean(p.is_public),
      sort_order: p.sort_order || 0,
      user_id: p.user_id,
      created_at: p.created_at,
      first_trade_date: p.first_trade_date || null,
    }))
  );
});
