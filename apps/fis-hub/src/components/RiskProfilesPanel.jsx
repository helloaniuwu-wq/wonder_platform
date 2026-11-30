import React, { useState, useEffect, useCallback } from 'react';
import {
  Search,
  RefreshCw,
  Download,
  Copy,
  Trash2,
  FlaskConical,
  Compass,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  CheckCircle2,
  Link2,
  FileText,
} from 'lucide-react';
import { authHeaders } from '../utils/auth';
import {
  buildRiskProfileMarkdown,
  buildRiskProfilesCsv,
  extractFisConstraints,
  WARNING_LABELS,
} from '../utils/riskConstraints';
import RiskProfileReportModal from './modals/RiskProfileReportModal';

const API = '/api';

const LEVEL_BADGE_STYLE = {
  1: { color: '#0F4C81', bg: 'rgba(15, 76, 129, 0.1)' },
  2: { color: '#1B4D3E', bg: 'rgba(27, 77, 62, 0.12)' },
  3: { color: '#B45309', bg: 'rgba(180, 83, 9, 0.12)' },
  4: { color: '#C2410C', bg: 'rgba(194, 65, 12, 0.12)' },
  5: { color: '#8B263E', bg: 'rgba(139, 38, 62, 0.12)' },
};

export default function RiskProfilesPanel({
  currentUser,
  clients = [],
  onSendToLab = null,
  onSendToAdvisory = null,
}) {
  const [profiles, setProfiles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [search, setSearch] = useState('');
  const [levelFilter, setLevelFilter] = useState('all');
  const [unlinkedOnly, setUnlinkedOnly] = useState(false);
  const [expandedId, setExpandedId] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [reportProfile, setReportProfile] = useState(null);

  const isAdmin = currentUser?.role === 'admin';

  const showNotice = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2600);
  };

  const loadProfiles = useCallback(() => {
    return fetch(`${API}/advisor/risk-profiles`, {
      headers: authHeaders(),
    })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.detail || data.message || `HTTP ${res.status}`);
        setProfiles(Array.isArray(data.profiles) ? data.profiles : []);
      })
      .catch((err) => setError('无法加载风险问卷档案：' + err.message))
      .finally(() => setLoading(false));
  }, []);

  const refresh = useCallback(() => {
    setLoading(true);
    setError('');
    return loadProfiles();
  }, [loadProfiles]);

  useEffect(() => {
    loadProfiles();
  }, [loadProfiles]);

  const handleBindClient = async (profileId, nextClientId) => {
    setBusyId(profileId);
    try {
      const res = await fetch(`${API}/advisor/risk-profiles/${encodeURIComponent(profileId)}/bind`, {
        method: 'PATCH',
        headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ client_user_id: nextClientId || null }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || '绑定失败');
      showNotice(nextClientId ? `已将档案 ${profileId} 绑定到客户` : `已解除档案 ${profileId} 绑定`);
      await refresh();
    } catch (err) {
      alert(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (profileId, name) => {
    if (!confirm(`确认永久删除「${name || profileId}」的风险问卷档案吗？此操作不可撤销。`)) return;
    setBusyId(profileId);
    try {
      const res = await fetch(`${API}/admin/risk-profiles/${encodeURIComponent(profileId)}`, {
        method: 'DELETE',
        headers: authHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || '删除失败');
      showNotice(`已删除档案 ${profileId}`);
      await refresh();
    } catch (err) {
      alert(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const handleCopyMd = async (profile) => {
    const md = buildRiskProfileMarkdown(profile);
    try {
      await navigator.clipboard?.writeText(md);
      showNotice(`已复制 ${profile.id} IPS 预填摘要`);
    } catch {
      alert('剪贴板不可用，请使用下载 JSON');
    }
  };

  const handleDownloadJson = (profile) => {
    const blob = new Blob([JSON.stringify(profile.payload || profile, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${profile.id || 'risk-profile'}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleExportCsv = () => {
    const csv = buildRiskProfilesCsv(filtered);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `wonder_risk_profiles_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showNotice(`已导出 ${filtered.length} 条档案 CSV`);
  };

  const filtered = profiles.filter((p) => {
    if (levelFilter !== 'all' && String(p.effective_level) !== levelFilter) return false;
    if (unlinkedOnly && p.client_user_id) return false;
    if (!search.trim()) return true;
    const term = search.toLowerCase();
    return [p.id, p.respondent_name, p.contact, p.email, p.archetype, p.client_name, p.note]
      .some((v) => String(v || '').toLowerCase().includes(term));
  });

  const unlinkedCount = profiles.filter((p) => !p.client_user_id).length;
  const warnedCount = profiles.filter((p) => Array.isArray(p.warnings) && p.warnings.length > 0).length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* 统计概览 + 操作栏 */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
          gap: 12,
        }}
      >
        {[
          { label: '累计档案数', value: profiles.length, color: 'var(--text-primary)' },
          { label: '待绑定访客档案', value: unlinkedCount, color: 'var(--warning)' },
          { label: '触发矛盾预警', value: warnedCount, color: 'var(--danger)' },
          { label: '当前筛选命中', value: filtered.length, color: 'var(--accent-color)' },
        ].map((card) => (
          <div
            key={card.label}
            style={{
              background: 'var(--surface-card)',
              border: '1px solid var(--border-subtle)',
              borderRadius: 'var(--card-radius, 6px)',
              padding: '12px 16px',
            }}
          >
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{card.label}</div>
            <div
              style={{
                fontSize: 22,
                fontWeight: 700,
                fontFamily: 'var(--font-mono)',
                color: card.color,
                marginTop: 4,
              }}
            >
              {card.value}
            </div>
          </div>
        ))}
      </div>

      {/* 搜索筛选条 */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 10,
          alignItems: 'center',
          justifyContent: 'space-between',
          background: 'var(--surface-card)',
          border: '1px solid var(--border-subtle)',
          borderRadius: 'var(--card-radius, 6px)',
          padding: '12px 14px',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', flex: 1 }}>
          <div style={{ position: 'relative', minWidth: 220, flex: '1 1 240px', maxWidth: 340 }}>
            <Search
              size={14}
              style={{
                position: 'absolute',
                left: 10,
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--text-muted)',
              }}
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜索编号 / 称呼 / 联系方式 / 原型..."
              style={{
                width: '100%',
                padding: '7px 10px 7px 30px',
                borderRadius: 6,
                border: '1px solid var(--border-subtle)',
                background: 'var(--surface-base)',
                color: 'var(--text-primary)',
                fontSize: 12.5,
              }}
            />
          </div>

          <select
            value={levelFilter}
            onChange={(e) => setLevelFilter(e.target.value)}
            style={{
              padding: '7px 10px',
              borderRadius: 6,
              border: '1px solid var(--border-subtle)',
              background: 'var(--surface-base)',
              color: 'var(--text-primary)',
              fontSize: 12.5,
            }}
          >
            <option value="all">全部有效档位 (L1–L5)</option>
            <option value="1">L1 保守防御</option>
            <option value="2">L2 稳健现金流</option>
            <option value="3">L3 平衡复利</option>
            <option value="4">L4 成长进取</option>
            <option value="5">L5 积极权益</option>
          </select>

          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 12.5,
              color: 'var(--text-secondary)',
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              checked={unlinkedOnly}
              onChange={(e) => setUnlinkedOnly(e.target.checked)}
            />
            仅看未绑定客户
          </label>
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" onClick={refresh} className="action-btn-secondary" style={{ fontSize: 12 }}>
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> 刷新
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
            className="action-btn-secondary"
            style={{ fontSize: 12 }}
          >
            <Download size={13} /> 导出 CSV
          </button>
        </div>
      </div>

      {toast && (
        <div
          style={{
            padding: '10px 14px',
            borderRadius: 6,
            background: 'var(--success-bg)',
            border: '1px solid var(--success)',
            color: 'var(--success)',
            fontSize: 13,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <CheckCircle2 size={15} />
          <span>{toast}</span>
        </div>
      )}

      {error && (
        <div
          style={{
            padding: '10px 14px',
            borderRadius: 6,
            background: 'var(--danger-bg)',
            border: '1px solid var(--danger)',
            color: 'var(--danger)',
            fontSize: 13,
          }}
        >
          {error}
        </div>
      )}

      {/* 档案列表 */}
      {loading ? (
        <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
          正在读取三维风险心理档案...
        </div>
      ) : filtered.length === 0 ? (
        <div
          style={{
            padding: 40,
            textAlign: 'center',
            background: 'var(--surface-card)',
            border: '1px solid var(--border-subtle)',
            borderRadius: 'var(--card-radius, 6px)',
            color: 'var(--text-muted)',
            fontSize: 13,
          }}
        >
          暂无匹配的风险问卷档案（客户在官网 `/assessment` 提交保存后会显示在此处）。
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {filtered.map((p) => {
            const c = extractFisConstraints(p);
            const badge = LEVEL_BADGE_STYLE[p.effective_level] || LEVEL_BADGE_STYLE[3];
            const isExpanded = expandedId === p.id;
            const warns = Array.isArray(p.warnings) ? p.warnings : [];

            return (
              <div
                key={p.id}
                style={{
                  background: 'var(--surface-card)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 'var(--card-radius, 6px)',
                  padding: '14px 16px',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                  }}
                >
                  {/* 左侧基础信息 */}
                  <div style={{ minWidth: 220, flex: '1 1 260px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span
                        style={{
                          fontFamily: 'var(--font-mono)',
                          fontSize: 11.5,
                          fontWeight: 700,
                          color: 'var(--text-muted)',
                        }}
                      >
                        {p.id}
                      </span>
                      <strong
                        onClick={() => setReportProfile(p)}
                        style={{
                          fontSize: 15,
                          color: 'var(--text-primary)',
                          cursor: 'pointer',
                          textDecoration: 'underline',
                          textDecorationColor: 'var(--border-subtle)',
                          textUnderlineOffset: 3,
                        }}
                        title="点击查看完整评测报告与 22 题答卷"
                      >
                        {p.respondent_name}
                      </strong>
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          padding: '2px 8px',
                          borderRadius: 4,
                          color: badge.color,
                          background: badge.bg,
                          fontFamily: 'var(--font-mono)',
                        }}
                      >
                        L{p.effective_level} · {c?.ips_b3_tier || '—'}
                      </span>
                      {p.archetype && (
                        <span
                          style={{
                            fontSize: 11,
                            padding: '2px 8px',
                            borderRadius: 4,
                            background: 'var(--surface-subtle)',
                            border: '1px solid var(--border-subtle)',
                            color: 'var(--text-secondary)',
                          }}
                        >
                          {p.archetype}
                        </span>
                      )}
                      {warns.length > 0 && (
                        <span
                          style={{
                            fontSize: 11,
                            padding: '2px 7px',
                            borderRadius: 4,
                            background: 'var(--danger-bg)',
                            color: 'var(--danger)',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                          }}
                        >
                          <AlertTriangle size={11} /> {warns.length} 项预警
                        </span>
                      )}
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: 12,
                        marginTop: 6,
                        fontSize: 12,
                        color: 'var(--text-muted)',
                      }}
                    >
                      <span>联系：{p.contact || p.email || '未填'}</span>
                      <span>
                        三轴：能力 L{p.capacity_level}({p.capacity_score}分) × 心理 L
                        {p.tolerance_level}({p.tolerance_score}分) × 期望 L{p.required_level}
                      </span>
                      <span>权益硬顶 ≤ {c?.max_equity_pct ?? p.horizon_cap_pct}%</span>
                      <span>{p.created_at}</span>
                    </div>
                  </div>

                  {/* 右侧绑定与操作 */}
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <Link2 size={13} style={{ color: 'var(--text-muted)' }} />
                      <select
                        value={p.client_user_id || ''}
                        disabled={busyId === p.id}
                        onChange={(e) => handleBindClient(p.id, e.target.value)}
                        style={{
                          padding: '5px 8px',
                          borderRadius: 6,
                          border: '1px solid var(--border-subtle)',
                          background: 'var(--surface-base)',
                          color: 'var(--text-primary)',
                          fontSize: 12,
                          maxWidth: 165,
                        }}
                        title="绑定到系统客户账号"
                      >
                        <option value="">未绑定客户</option>
                        {clients.map((cli) => (
                          <option key={cli.id} value={cli.id}>
                            {cli.name || cli.email}
                          </option>
                        ))}
                      </select>
                    </div>

                    <button
                      type="button"
                      onClick={() => setReportProfile(p)}
                      className="action-btn-secondary"
                      style={{
                        fontSize: 12,
                        padding: '5px 10px',
                        fontWeight: 600,
                        color: '#2563A8',
                        borderColor: '#2563A8',
                        background: 'rgba(37, 99, 168, 0.08)',
                      }}
                      title="一键还原客户完整可视化诊断报告与 22 题逐题答卷"
                    >
                      <FileText size={13} /> 完整报告与答卷
                    </button>

                    {onSendToLab && (
                      <button
                        type="button"
                        onClick={() => onSendToLab(p)}
                        className="action-btn-secondary"
                        style={{ fontSize: 12, padding: '5px 10px', color: 'var(--accent-color)', borderColor: 'var(--accent-color)' }}
                        title="带着客户风险约束进入策略实验室对照压测"
                      >
                        <FlaskConical size={13} /> 带入实验室
                      </button>
                    )}

                    {onSendToAdvisory && (
                      <button
                        type="button"
                        onClick={() => onSendToAdvisory(p)}
                        className="action-btn-secondary"
                        style={{ fontSize: 12, padding: '5px 10px' }}
                        title="同步风险档位与行为护栏到智能配置向导"
                      >
                        <Compass size={13} /> 智能配置
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleCopyMd(p)}
                      className="action-btn-secondary"
                      style={{ fontSize: 12, padding: '5px 9px' }}
                      title="复制 IPS 预填单 Markdown"
                    >
                      <Copy size={13} />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDownloadJson(p)}
                      className="action-btn-secondary"
                      style={{ fontSize: 12, padding: '5px 9px' }}
                      title="下载完整 JSON"
                    >
                      <Download size={13} />
                    </button>

                    {isAdmin && (
                      <button
                        type="button"
                        disabled={busyId === p.id}
                        onClick={() => handleDelete(p.id, p.respondent_name)}
                        className="action-btn-secondary"
                        style={{ fontSize: 12, padding: '5px 9px', color: 'var(--danger)' }}
                        title="删除档案（管理员）"
                      >
                        <Trash2 size={13} />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : p.id)}
                      className="action-btn-secondary"
                      style={{ fontSize: 12, padding: '5px 9px' }}
                    >
                      {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                    </button>
                  </div>
                </div>

                {/* 展开详情 */}
                {isExpanded && c && (
                  <div
                    style={{
                      marginTop: 12,
                      paddingTop: 12,
                      borderTop: '1px dashed var(--border-subtle)',
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
                      gap: 12,
                      fontSize: 12,
                    }}
                  >
                    <div
                      style={{
                        background: 'var(--surface-subtle)',
                        padding: '10px 12px',
                        borderRadius: 6,
                      }}
                    >
                      <div style={{ fontWeight: 700, marginBottom: 6 }}>实验室约束参数 (fis_lab_constraints)</div>
                      <div>目标年化波动：{c.target_vol_min_pct}%–{c.target_vol_max_pct}%</div>
                      <div>回撤预算 / 失眠线：-{c.max_drawdown_budget_pct}% / -{c.insomnia_drawdown_pct}%</div>
                      <div>有效权益上限 / 期限上限：{c.max_equity_pct}% / {c.horizon_equity_cap_pct}%</div>
                      <div>水下耐心：{c.underwater_tolerance_months} 个月 · 现金流：{c.cashflow_mode}</div>
                    </div>

                    <div
                      style={{
                        background: 'var(--surface-subtle)',
                        padding: '10px 12px',
                        borderRadius: 6,
                      }}
                    >
                      <div style={{ fontWeight: 700, marginBottom: 6 }}>IPS 预填与背景备注</div>
                      <div>IPS 分型：{c.ips_type || '—'}</div>
                      <div>外部集中：{c.external_concentration || '—'}</div>
                      <div>负债币种：{c.liability_currency || '—'}</div>
                      <div>资金备注：{p.note || '无'}</div>
                    </div>

                    <div
                      style={{
                        background: 'var(--surface-subtle)',
                        padding: '10px 12px',
                        borderRadius: 6,
                      }}
                    >
                      <div style={{ fontWeight: 700, marginBottom: 6 }}>行为预警明细</div>
                      {warns.length > 0 ? (
                        <ul style={{ margin: 0, paddingLeft: 16 }}>
                          {warns.map((w) => (
                            <li key={w}>{WARNING_LABELS[w] || w}</li>
                          ))}
                        </ul>
                      ) : (
                        <div style={{ color: 'var(--success)' }}>三维状态一致，无冲突预警</div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <RiskProfileReportModal
        open={Boolean(reportProfile)}
        profile={reportProfile}
        onClose={() => setReportProfile(null)}
        onSendToLab={onSendToLab}
        onSendToAdvisory={onSendToAdvisory}
      />
    </div>
  );
}
