import { Hono } from "hono";
import { Env, Variables } from "../types";
import { getOptionalUser, HttpError, requireUser } from "../utils/auth";
import { writeAuditLog } from "../utils/audit";
import { sendRiskProfileAdminEmail } from "../services/riskProfileNotifier";

type Ctx = { Bindings: Env; Variables: Variables };
export const riskProfilesRouter = new Hono<Ctx>();

const initializedDbs = new WeakSet<D1Database>();
let prodDbInitialized = false;

const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX_REQUESTS = 20;
const submitBuckets = new Map<string, number[]>();

function allowSubmit(ip: string): boolean {
  const now = Date.now();
  const key = ip || "unknown";
  const arr = (submitBuckets.get(key) || []).filter((ts) => now - ts < RATE_WINDOW_MS);
  if (arr.length >= RATE_MAX_REQUESTS) {
    submitBuckets.set(key, arr);
    return false;
  }
  arr.push(now);
  submitBuckets.set(key, arr);
  return true;
}

/** 仅限单元测试清理限流桶 */
export function resetRiskProfileRateLimiter(): void {
  submitBuckets.clear();
}

/**
 * 幂等初始化 risk_profiles 表及索引，防止尚未执行迁移时线上 500。
 */
export async function ensureRiskProfilesSchema(db: D1Database): Promise<void> {
  const hasBatch = typeof (db as any).batch === "function";
  if (initializedDbs.has(db) || (prodDbInitialized && hasBatch)) return;

  const stmts = [
    db.prepare(
      `CREATE TABLE IF NOT EXISTS risk_profiles (
        id                TEXT PRIMARY KEY,
        client_user_id    TEXT,
        respondent_name   TEXT NOT NULL DEFAULT '',
        contact           TEXT NOT NULL DEFAULT '',
        email             TEXT NOT NULL DEFAULT '',
        note              TEXT NOT NULL DEFAULT '',
        effective_level   INTEGER NOT NULL DEFAULT 1,
        capacity_level    INTEGER NOT NULL DEFAULT 1,
        capacity_score    INTEGER NOT NULL DEFAULT 0,
        tolerance_level   INTEGER NOT NULL DEFAULT 1,
        tolerance_score   INTEGER NOT NULL DEFAULT 0,
        required_level    INTEGER NOT NULL DEFAULT 1,
        horizon_cap_pct   INTEGER NOT NULL DEFAULT 20,
        archetype         TEXT NOT NULL DEFAULT '',
        ips_type          TEXT NOT NULL DEFAULT '',
        warnings_json     TEXT NOT NULL DEFAULT '[]',
        payload_json      TEXT NOT NULL DEFAULT '{}',
        source            TEXT NOT NULL DEFAULT 'wonder-hub',
        created_at        TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at        TEXT NOT NULL DEFAULT (datetime('now'))
      )`
    ),
    db.prepare("CREATE INDEX IF NOT EXISTS idx_risk_profiles_created ON risk_profiles(created_at DESC)"),
    db.prepare(
      "CREATE INDEX IF NOT EXISTS idx_risk_profiles_client ON risk_profiles(client_user_id, created_at DESC)"
    ),
    db.prepare("CREATE INDEX IF NOT EXISTS idx_risk_profiles_email ON risk_profiles(email)"),
  ];

  if (hasBatch) {
    await db.batch(stmts);
    prodDbInitialized = true;
  } else {
    for (const s of stmts) {
      await s.run();
    }
  }
  initializedDbs.add(db);
}

function nowHkIsoLike(): string {
  try {
    return new Date().toLocaleString("sv-SE", { timeZone: "Asia/Hong_Kong" }).slice(0, 19);
  } catch {
    return new Date().toISOString().slice(0, 19).replace("T", " ");
  }
}

function generateProfileId(): string {
  const datePart = nowHkIsoLike().slice(0, 10).replace(/-/g, "");
  const bytes = new Uint8Array(3);
  crypto.getRandomValues(bytes);
  const randHex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
  return `RP-${datePart}-${randHex}`;
}

function safeJsonParse<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== "string" || !raw.trim()) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function formatProfileRow(row: Record<string, any>) {
  return {
    id: row.id,
    client_user_id: row.client_user_id || null,
    client_name: row.client_name || null,
    client_email: row.client_email || null,
    respondent_name: row.respondent_name || "",
    contact: row.contact || "",
    email: row.email || "",
    note: row.note || "",
    effective_level: Number(row.effective_level || 1),
    capacity_level: Number(row.capacity_level || 1),
    capacity_score: Number(row.capacity_score || 0),
    tolerance_level: Number(row.tolerance_level || 1),
    tolerance_score: Number(row.tolerance_score || 0),
    required_level: Number(row.required_level || 1),
    horizon_cap_pct: Number(row.horizon_cap_pct || 20),
    archetype: row.archetype || "",
    ips_type: row.ips_type || "",
    warnings: safeJsonParse<string[]>(row.warnings_json, []),
    payload: safeJsonParse<Record<string, any>>(row.payload_json, {}),
    source: row.source || "wonder-hub",
    created_at: row.created_at || "",
    updated_at: row.updated_at || "",
  };
}

/**
 * POST /risk-profiles
 * 访客或已登录客户提交三维风险心理测评归档（公开可提交，限流防刷；带登录态自动绑定 client_user_id）。
 */
riskProfilesRouter.post("/risk-profiles", async (c) => {
  const ip =
    c.req.header("cf-connecting-ip") ||
    c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ||
    "local";
  if (!allowSubmit(ip)) {
    return c.json({ ok: false, error: "RATE_LIMITED", message: "提交过于频繁，请稍后再试" }, 429);
  }

  const authUser = await getOptionalUser(c);

  const body = await c.req.json<Record<string, any>>().catch(() => null);
  if (!body || typeof body !== "object") {
    return c.json({ ok: false, error: "INVALID_BODY", message: "请求体格式无效" }, 400);
  }

  const respondentName = String(body.respondentName ?? body.respondent_name ?? "").trim();
  if (!respondentName || respondentName.length > 60) {
    return c.json(
      { ok: false, error: "INVALID_NAME", message: "请填写您的称呼（1–60 字）" },
      400
    );
  }

  const contact = String(body.contact ?? "").trim().slice(0, 80);
  const rawEmail = String(body.email ?? "").trim().toLowerCase().slice(0, 120);
  const email = rawEmail || (authUser?.email ? String(authUser.email).trim().toLowerCase() : "");
  const note = String(body.note ?? "").trim().slice(0, 300);
  const source = String(body.source ?? "wonder-hub").trim().slice(0, 40) || "wonder-hub";

  const payload = body.payload;
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return c.json({ ok: false, error: "INVALID_PAYLOAD", message: "测评数据包缺失或格式无效" }, 400);
  }

  const payloadStr = JSON.stringify(payload);
  if (payloadStr.length > 50 * 1024) {
    return c.json({ ok: false, error: "PAYLOAD_TOO_LARGE", message: "测评数据包超出大小限制" }, 400);
  }

  const axes = (payload.axes || {}) as Record<string, any>;
  const effLevel = Number(axes?.effective?.level);
  if (!Number.isInteger(effLevel) || effLevel < 1 || effLevel > 5) {
    return c.json(
      { ok: false, error: "INVALID_LEVEL", message: "有效风险预算档位必须是 1–5 整数" },
      400
    );
  }

  const capLevel = Math.min(5, Math.max(1, Number(axes?.capacity?.level) || 1));
  const capScore = Math.min(100, Math.max(0, Math.round(Number(axes?.capacity?.score) || 0)));
  const tolLevel = Math.min(5, Math.max(1, Number(axes?.tolerance?.level) || 1));
  const tolScore = Math.min(100, Math.max(0, Math.round(Number(axes?.tolerance?.score) || 0)));
  const reqLevel = Math.min(5, Math.max(1, Number(axes?.required?.level) || 1));
  const horizonCapPct = Math.min(
    100,
    Math.max(0, Number(payload?.ips_prefill?.B5_horizon_equity_cap_pct) || 20)
  );
  const archetype = String(payload.archetype || "").slice(0, 60);
  const ipsType = String(payload?.ips_prefill?.ips_recommended_type || "").slice(0, 80);
  const warningsArr = Array.isArray(payload.warnings)
    ? payload.warnings.map((w: unknown) => String(w)).slice(0, 20)
    : [];
  const warningsJson = JSON.stringify(warningsArr);

  const id = generateProfileId();
  const createdAt = nowHkIsoLike();
  const clientUserId = authUser ? authUser.id : null;

  const runInsert = () =>
    c.env.DB.prepare(
      `INSERT INTO risk_profiles (
        id, client_user_id, respondent_name, contact, email, note,
        effective_level, capacity_level, capacity_score,
        tolerance_level, tolerance_score, required_level, horizon_cap_pct,
        archetype, ips_type, warnings_json, payload_json, source, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        id,
        clientUserId,
        respondentName,
        contact,
        email,
        note,
        effLevel,
        capLevel,
        capScore,
        tolLevel,
        tolScore,
        reqLevel,
        horizonCapPct,
        archetype,
        ipsType,
        warningsJson,
        payloadStr,
        source,
        createdAt,
        createdAt
      )
      .run();

  try {
    await runInsert();
    if (typeof (c.env.DB as any).batch === "function") {
      prodDbInitialized = true;
    }
  } catch (err: any) {
    if (String(err?.message || err).includes("no such table")) {
      await ensureRiskProfilesSchema(c.env.DB);
      await runInsert();
    } else {
      throw err;
    }
  }

  const labConstraints = (payload.fis_lab_constraints || {}) as Record<string, any>;
  const notifyTask = sendRiskProfileAdminEmail(c.env, {
    id,
    createdAt,
    respondentName,
    contact,
    email,
    note,
    source,
    clientUser: authUser ? { id: authUser.id, name: authUser.name, email: authUser.email } : null,
    effectiveLevel: effLevel,
    effectiveLabel: String(axes?.effective?.label || `L${effLevel}`),
    bottleneck: String(axes?.effective?.bottleneck || ""),
    capLevel,
    capScore,
    tolLevel,
    tolScore,
    reqLevel,
    horizonCapPct,
    archetype,
    ipsType,
    warnings: warningsArr,
    maxDrawdownBudgetPct:
      labConstraints.max_drawdown_budget_pct !== undefined
        ? Number(labConstraints.max_drawdown_budget_pct)
        : undefined,
    insomniaDrawdownPct:
      labConstraints.insomnia_drawdown_pct !== undefined
        ? Number(labConstraints.insomnia_drawdown_pct)
        : undefined,
    targetVolMinPct:
      labConstraints.target_vol_min_pct !== undefined
        ? Number(labConstraints.target_vol_min_pct)
        : undefined,
    targetVolMaxPct:
      labConstraints.target_vol_max_pct !== undefined
        ? Number(labConstraints.target_vol_max_pct)
        : undefined,
  }).catch((err) => {
    console.error("[risk-profiles] Unexpected admin notification error:", err);
  });

  try {
    c.executionCtx.waitUntil(notifyTask);
  } catch {
    await notifyTask;
  }

  return c.json(
    {
      ok: true,
      id,
      created_at: createdAt,
      client_user_id: clientUserId,
    },
    201
  );
});

/**
 * GET /risk-profiles/mine
 * 已登录客户查看自己已绑定的历史风险测评档案。
 */
riskProfilesRouter.get("/risk-profiles/mine", async (c) => {
  const user = await requireUser(c);
  await ensureRiskProfilesSchema(c.env.DB);

  const { results } = await c.env.DB.prepare(
    `SELECT * FROM risk_profiles
     WHERE client_user_id = ?
     ORDER BY created_at DESC, id DESC
     LIMIT 20`
  )
    .bind(user.id)
    .all<Record<string, any>>();

  return c.json({
    ok: true,
    profiles: (results || []).map(formatProfileRow),
  });
});

async function requireAdvisorOrAdmin(c: Ctx | any) {
  const user = await requireUser(c);
  if (user.role !== "advisor" && user.role !== "admin") {
    throw new HttpError(403, "權限不足，僅限財務顧問或系統管理員訪問");
  }
  return user;
}

/**
 * GET /advisor/risk-profiles
 * 顾问或管理员检索风险心理测评档案。
 * - admin: 查看全量
 * - advisor: 查看自己名下客户（advisor_clients）及尚未绑定客户的访客记录（client_user_id IS NULL）
 */
riskProfilesRouter.get("/advisor/risk-profiles", async (c) => {
  const user = await requireAdvisorOrAdmin(c);
  await ensureRiskProfilesSchema(c.env.DB);

  const q = String(c.req.query("q") || "").trim().toLowerCase();
  const levelStr = String(c.req.query("level") || "").trim();
  const clientId = String(c.req.query("client_id") || "").trim();
  const unlinkedOnly = c.req.query("unlinked") === "1";

  const whereParts: string[] = [];
  const bindings: unknown[] = [];

  if (user.role !== "admin") {
    whereParts.push(
      `(rp.client_user_id IS NULL OR EXISTS (
         SELECT 1 FROM advisor_clients ac
         WHERE ac.advisor_id = ? AND ac.client_id = rp.client_user_id AND ac.is_active = 1
       ))`
    );
    bindings.push(user.id);
  }

  if (clientId) {
    whereParts.push("rp.client_user_id = ?");
    bindings.push(clientId);
  }
  if (unlinkedOnly) {
    whereParts.push("rp.client_user_id IS NULL");
  }
  if (levelStr && /^[1-5]$/.test(levelStr)) {
    whereParts.push("rp.effective_level = ?");
    bindings.push(Number(levelStr));
  }
  if (q) {
    const like = `%${q}%`;
    whereParts.push(
      `(LOWER(rp.id) LIKE ? OR LOWER(rp.respondent_name) LIKE ? OR LOWER(rp.contact) LIKE ? OR LOWER(rp.email) LIKE ? OR LOWER(rp.archetype) LIKE ? OR LOWER(COALESCE(u.name, '')) LIKE ?)`
    );
    bindings.push(like, like, like, like, like, like);
  }

  const whereSql = whereParts.length ? `WHERE ${whereParts.join(" AND ")}` : "";
  const sql = `
    SELECT rp.*, u.name AS client_name, u.email AS client_email
    FROM risk_profiles rp
    LEFT JOIN users u ON u.id = rp.client_user_id
    ${whereSql}
    ORDER BY rp.created_at DESC, rp.id DESC
    LIMIT 200
  `;

  const stmt = c.env.DB.prepare(sql);
  const { results } = await (bindings.length ? stmt.bind(...bindings) : stmt).all<
    Record<string, any>
  >();

  const profiles = (results || []).map(formatProfileRow);
  return c.json({
    ok: true,
    total: profiles.length,
    profiles,
  });
});

/**
 * PATCH /advisor/risk-profiles/:id/bind
 * 顾问或管理员将某条风险问卷档案绑定到系统客户（或传入 null 解绑）。
 */
riskProfilesRouter.patch("/advisor/risk-profiles/:id/bind", async (c) => {
  const user = await requireAdvisorOrAdmin(c);
  await ensureRiskProfilesSchema(c.env.DB);

  const profileId = c.req.param("id");
  const existing = await c.env.DB.prepare("SELECT id, client_user_id FROM risk_profiles WHERE id = ?")
    .bind(profileId)
    .first<{ id: string; client_user_id: string | null }>();
  if (!existing) {
    throw new HttpError(404, "風險問卷檔案不存在");
  }

  const body = (await c.req.json<{ client_user_id?: string | null }>().catch(() => ({}))) as {
    client_user_id?: string | null;
  };
  const nextClientId = body.client_user_id ? String(body.client_user_id).trim() : null;

  if (nextClientId) {
    const targetClient = await c.env.DB.prepare("SELECT id, name FROM users WHERE id = ?")
      .bind(nextClientId)
      .first<{ id: string; name: string }>();
    if (!targetClient) {
      throw new HttpError(404, "目標客戶帳號不存在");
    }
    if (user.role !== "admin") {
      const link = await c.env.DB.prepare(
        "SELECT 1 FROM advisor_clients WHERE advisor_id = ? AND client_id = ? AND is_active = 1"
      )
        .bind(user.id, nextClientId)
        .first();
      if (!link) {
        throw new HttpError(403, "該客戶不在您的服務範圍內");
      }
    }
  } else if (user.role !== "admin" && existing.client_user_id) {
    const link = await c.env.DB.prepare(
      "SELECT 1 FROM advisor_clients WHERE advisor_id = ? AND client_id = ? AND is_active = 1"
    )
      .bind(user.id, existing.client_user_id)
      .first();
    if (!link) {
      throw new HttpError(403, "無權解綁非本顧問名下客戶檔案");
    }
  }

  const updatedAt = nowHkIsoLike();
  await c.env.DB.prepare("UPDATE risk_profiles SET client_user_id = ?, updated_at = ? WHERE id = ?")
    .bind(nextClientId, updatedAt, profileId)
    .run();

  await writeAuditLog(c.env.DB, {
    userId: user.id,
    action: nextClientId ? "BIND_RISK_PROFILE" : "UNBIND_RISK_PROFILE",
    resourceType: "risk_profile",
    resourceId: profileId,
    detail: { client_user_id: nextClientId },
  });

  return c.json({
    ok: true,
    id: profileId,
    client_user_id: nextClientId,
    updated_at: updatedAt,
  });
});

/**
 * DELETE /admin/risk-profiles/:id
 * 仅系统管理员可删除风险问卷档案，并记录审计日志。
 */
riskProfilesRouter.delete("/admin/risk-profiles/:id", async (c) => {
  const user = await requireUser(c);
  if (user.role !== "admin") {
    throw new HttpError(403, "權限不足，僅限系統管理員刪除檔案");
  }
  await ensureRiskProfilesSchema(c.env.DB);

  const profileId = c.req.param("id");
  const existing = await c.env.DB.prepare(
    "SELECT id, respondent_name, client_user_id FROM risk_profiles WHERE id = ?"
  )
    .bind(profileId)
    .first<{ id: string; respondent_name: string; client_user_id: string | null }>();
  if (!existing) {
    throw new HttpError(404, "風險問卷檔案不存在");
  }

  await c.env.DB.prepare("DELETE FROM risk_profiles WHERE id = ?").bind(profileId).run();

  await writeAuditLog(c.env.DB, {
    userId: user.id,
    action: "DELETE_RISK_PROFILE",
    resourceType: "risk_profile",
    resourceId: profileId,
    detail: {
      respondent_name: existing.respondent_name,
      client_user_id: existing.client_user_id,
    },
  });

  return c.json({ ok: true, deleted_id: profileId });
});
