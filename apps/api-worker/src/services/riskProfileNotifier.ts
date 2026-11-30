import { Env } from "../types";

export interface RiskProfileEmailInput {
  id: string;
  createdAt: string;
  respondentName: string;
  contact: string;
  email: string;
  note: string;
  source: string;
  clientUser: { id: string; name: string; email: string } | null;
  effectiveLevel: number;
  effectiveLabel: string;
  bottleneck: string;
  capLevel: number;
  capScore: number;
  tolLevel: number;
  tolScore: number;
  reqLevel: number;
  horizonCapPct: number;
  archetype: string;
  ipsType: string;
  warnings: string[];
  maxDrawdownBudgetPct?: number;
  insomniaDrawdownPct?: number;
  targetVolMinPct?: number;
  targetVolMaxPct?: number;
}

export interface RiskProfileNotifyResult {
  sent: boolean;
  status?: number;
  fallbackUsed?: boolean;
  reason?: string;
}

const DEFAULT_PRIMARY_FROM = "WONDER 风险测评系统 <noreply@wonderwisdom.online>";
const FALLBACK_RESEND_FROM = "WONDER Platform <onboarding@resend.dev>";
const SIMPLE_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function escapeHtml(val: unknown): string {
  return String(val ?? "").replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      case "'":
        return "&#39;";
      default:
        return ch;
    }
  });
}

export function parseRecipientEmails(raw?: string): string[] {
  if (!raw) return [];
  return raw
    .split(/[,;]/)
    .map((s) => s.trim())
    .filter((s) => SIMPLE_EMAIL_RE.test(s));
}

function renderRow(label: string, value: string): string {
  return `
    <tr>
      <td style="padding:8px 0;font-size:12px;color:#64748b;width:136px;vertical-align:top;">${escapeHtml(label)}</td>
      <td style="padding:8px 0;font-size:13px;color:#0f172a;font-weight:600;">${value}</td>
    </tr>
  `;
}

function buildAdminNotificationHtml(info: RiskProfileEmailInput): string {
  const accountStatusHtml = info.clientUser
    ? `<span style="color:#047857;">已登录绑定（${escapeHtml(info.clientUser.name)} / ${escapeHtml(info.clientUser.email)}）</span>`
    : `<span style="color:#b45309;">访客提交（可在 FIS 后台绑定系统客户）</span>`;

  const constraintsLine =
    info.maxDrawdownBudgetPct !== undefined ||
    info.insomniaDrawdownPct !== undefined ||
    info.targetVolMinPct !== undefined
      ? `回撤预算 ≤ ${escapeHtml(info.maxDrawdownBudgetPct ?? "—")}% ｜ 失眠阈值 ${escapeHtml(
          info.insomniaDrawdownPct ?? "—"
        )}% ｜ 目标波动 ${escapeHtml(info.targetVolMinPct ?? "—")}–${escapeHtml(
          info.targetVolMaxPct ?? "—"
        )}%`
      : "—";

  const warningsHtml =
    info.warnings.length > 0
      ? `<ul style="margin:8px 0 0;padding-left:18px;color:#991b1b;font-size:13px;">${info.warnings
          .map((w) => `<li style="margin:4px 0;">${escapeHtml(w)}</li>`)
          .join("")}</ul>`
      : `<div style="font-size:13px;color:#047857;font-weight:600;">✅ 未触发行为偏差预警（三维自洽）</div>`;

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head><meta charset="UTF-8"><title>新风险问卷提交归档通知</title></head>
<body style="margin:0;padding:24px;background:#f5f4f0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#111827;">
  <div style="max-width:640px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e5e2da;">
    <div style="background:#172554;padding:24px 28px;color:#ffffff;">
      <div style="font-size:11px;letter-spacing:1.6px;color:#93c5fd;font-weight:700;text-transform:uppercase;">
        WONDER PLATFORM · 风险偏好测评归档通知
      </div>
      <h1 style="margin:8px 0 4px;font-size:20px;line-height:1.35;">
        ${escapeHtml(info.respondentName)} 已完成三维风险问卷提交
      </h1>
      <div style="font-size:12px;color:rgba(255,255,255,0.78);font-family:monospace;">
        档案编号：${escapeHtml(info.id)} ｜ 提交时间（HKT）：${escapeHtml(info.createdAt)}
      </div>
    </div>

    <div style="padding:22px 28px;">
      <div style="font-size:11px;font-weight:700;letter-spacing:1px;color:#2563a8;text-transform:uppercase;margin-bottom:8px;">
        一、客户与联系信息
      </div>
      <table style="width:100%;border-collapse:collapse;">
        ${renderRow("客户称呼", escapeHtml(info.respondentName))}
        ${renderRow("联系方式", escapeHtml(info.contact || "未填写"))}
        ${renderRow("识别邮箱", escapeHtml(info.email || "—"))}
        ${renderRow("账号归属状态", accountStatusHtml)}
        ${renderRow("资金用途备注", escapeHtml(info.note || "无"))}
        ${renderRow("提交端来源", escapeHtml(info.source))}
      </table>

      <div style="height:1px;background:#e5e7eb;margin:18px 0;"></div>

      <div style="font-size:11px;font-weight:700;letter-spacing:1px;color:#2563a8;text-transform:uppercase;margin-bottom:8px;">
        二、三维风险诊断摘要
      </div>
      <table style="width:100%;border-collapse:collapse;">
        ${renderRow(
          "有效风险预算",
          `L${escapeHtml(info.effectiveLevel)}（${escapeHtml(info.effectiveLabel)}） · 短板：${escapeHtml(
            info.bottleneck || "—"
          )}`
        )}
        ${renderRow(
          "三轴分离得分",
          `客观承受 L${escapeHtml(info.capLevel)} (${escapeHtml(info.capScore)}分) ｜ 心理容忍 L${escapeHtml(
            info.tolLevel
          )} (${escapeHtml(info.tolScore)}分) ｜ 收益期望 L${escapeHtml(info.reqLevel)}`
        )}
        ${renderRow("期限权益上限", `≤ ${escapeHtml(info.horizonCapPct)}%`)}
        ${renderRow("行为原型 / IPS", `${escapeHtml(info.archetype || "—")} / ${escapeHtml(info.ipsType || "—")}`)}
        ${renderRow("组合风控参考红线", constraintsLine)}
      </table>

      <div style="height:1px;background:#e5e7eb;margin:18px 0;"></div>

      <div style="font-size:11px;font-weight:700;letter-spacing:1px;color:#2563a8;text-transform:uppercase;margin-bottom:6px;">
        三、矛盾预警扫描
      </div>
      ${warningsHtml}

      <div style="margin-top:24px;text-align:center;">
        <a href="https://fis.wonderwisdom.online/"
           style="display:inline-block;padding:11px 22px;border-radius:10px;background:#2563a8;color:#ffffff;text-decoration:none;font-size:13px;font-weight:600;">
          前往 FIS 工作台「🧭 风险问卷档案」查看完整答卷 →
        </a>
      </div>
    </div>

    <div style="padding:14px 28px;background:#f8fafc;border-top:1px solid #e5e7eb;font-size:11px;color:#64748b;text-align:center;">
      此邮件由 Wonder Platform 三维风险偏好测评系统自动触发，请及时在投顾工作台跟进处理。
    </div>
  </div>
</body>
</html>`;
}

async function postResendEmail(
  apiKey: string,
  from: string,
  recipients: string[],
  subject: string,
  html: string,
  replyTo?: string
): Promise<Response> {
  const payload: Record<string, unknown> = {
    from,
    to: recipients,
    subject,
    html,
  };
  if (replyTo && SIMPLE_EMAIL_RE.test(replyTo)) {
    payload.reply_to = replyTo;
  }
  return fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(8000),
  });
}

/**
 * 客户提交风险偏好问卷后，通过 Resend 向管理员发送通知邮件。
 * 未配置密钥或发信异常时仅记录日志，不阻断问卷归档主流程。
 */
export async function sendRiskProfileAdminEmail(
  env: Env,
  info: RiskProfileEmailInput
): Promise<RiskProfileNotifyResult> {
  const recipients = parseRecipientEmails(env.ADMIN_EMAIL || env.ADVISOR_EMAIL);
  if (!env.RESEND_API_KEY || recipients.length === 0) {
    console.warn(
      "[risk-profiles] Admin email notification skipped: missing RESEND_API_KEY or ADMIN_EMAIL",
      { id: info.id }
    );
    return { sent: false, reason: "unconfigured" };
  }

  const subject = `[新风险问卷] ${info.respondentName}（L${info.effectiveLevel}${
    info.archetype ? ` · ${info.archetype}` : ""
  }）— ${info.id}`;
  const html = buildAdminNotificationHtml(info);
  const primaryFrom = env.RESEND_FROM_EMAIL || DEFAULT_PRIMARY_FROM;
  const replyTo = SIMPLE_EMAIL_RE.test(info.email) ? info.email : undefined;

  try {
    const res = await postResendEmail(env.RESEND_API_KEY, primaryFrom, recipients, subject, html, replyTo);
    if (res.ok) {
      return { sent: true, status: res.status };
    }

    if ((res.status === 403 || res.status === 422) && !env.RESEND_FROM_EMAIL) {
      console.warn(
        `[risk-profiles] Primary sender rejected (${res.status}), retrying with fallback Resend address`,
        { id: info.id }
      );
      const retryRes = await postResendEmail(
        env.RESEND_API_KEY,
        FALLBACK_RESEND_FROM,
        recipients,
        subject,
        html,
        replyTo
      );
      if (!retryRes.ok) {
        console.error(`[risk-profiles] Fallback email send failed (${retryRes.status})`, { id: info.id });
      }
      return { sent: retryRes.ok, status: retryRes.status, fallbackUsed: true };
    }

    console.error(`[risk-profiles] Resend email failed with HTTP ${res.status}`, { id: info.id });
    return { sent: false, status: res.status };
  } catch (err) {
    console.error("[risk-profiles] Resend network error:", err);
    return { sent: false, reason: "network_error" };
  }
}
