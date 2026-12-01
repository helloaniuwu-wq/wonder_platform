import React, { useState, useEffect, useMemo } from 'react';
import { UserCheck, X, Sparkles, ShieldCheck, FileText, BookOpen, CheckCircle2 } from 'lucide-react';
import { authHeaders } from '../utils/auth';
import { extractFisConstraints, buildRiskProfileReportContext } from '../utils/riskConstraints';
import RiskProfilePickerModal from './modals/RiskProfilePickerModal';

/**
 * ClientInfoModal — 一体化《建议书生成与客户档案工作台》（Nordic Atelier 主题适配）
 * 集成：三维风险问卷自动匹配与绑定 + 客户基础画像与诉求确认 + 报告版式选择
 */
const GOAL_OPTIONS = [
  { value: 'income', label: '现金流收息' },
  { value: 'preservation', label: '稳健保值' },
  { value: 'balanced', label: '平衡增值' },
  { value: 'growth', label: '长期复利成长' },
  { value: 'retirement', label: '退休收入保障' },
  { value: 'education', label: '子女教育基金' },
  { value: 'legacy', label: '家族财富传承' },
  { value: 'liquidity', label: '高流动性储备' },
];

const LEVEL_TO_RISK_LABEL = {
  1: '保守防御型',
  2: '稳健偏收息',
  3: '均衡稳健型',
  4: '积极成长型',
  5: '进取增值型',
};

const ClientInfoModal = ({
  initialInfo,
  onConfirm,
  onSkip,
  onClose,
  isReportOpen = false,
  currentUser = null,
  activeRiskConstraint = null,
  onBindRiskConstraint,
  defaultFormat = 'ips',
}) => {
  const init = initialInfo || {};
  const initialBoundProfile = useMemo(() => {
    if (init.risk_profile) return init.risk_profile;
    if (activeRiskConstraint) return buildRiskProfileReportContext(activeRiskConstraint);
    return null;
  }, [init.risk_profile, activeRiskConstraint]);

  const [name, setName] = useState(
    init.name ||
      init.client_name ||
      (initialBoundProfile?.respondent_name && initialBoundProfile.respondent_name !== '未命名问卷档案'
        ? initialBoundProfile.respondent_name
        : '')
  );
  const [age, setAge] = useState(init.age ? String(init.age) : '');
  const [goals, setGoals] = useState(Array.isArray(init.goals) ? init.goals : []);
  const [advisor, setAdvisor] = useState(init.advisor || currentUser?.name || '');
  const [extraNotes, setExtraNotes] = useState(init.extra_notes || '');
  const [riskLabelZh, setRiskLabelZh] = useState(
    init.risk_label_zh ||
      (initialBoundProfile?.effective_level
        ? LEVEL_TO_RISK_LABEL[initialBoundProfile.effective_level] || '均衡稳健型'
        : '均衡稳健型')
  );
  const [boundRiskProfile, setBoundRiskProfile] = useState(initialBoundProfile);
  const [rawConstraintForLab, setRawConstraintForLab] = useState(activeRiskConstraint || null);
  const [preferredFormat, setPreferredFormat] = useState(init.preferred_format || defaultFormat || 'ips');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [cloudProfiles, setCloudProfiles] = useState([]);

  useEffect(() => {
    const handler = (e) => {
      if (e.key === 'Escape' && !pickerOpen) onClose();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose, pickerOpen]);

  // 静默拉取用户名下/客户名下已有三维风险问卷，用于智能匹配提示
  useEffect(() => {
    if (!currentUser) return;
    let cancelled = false;
    const isAdvisorOrAdmin = currentUser?.role === 'advisor' || currentUser?.role === 'admin';
    const endpoint = isAdvisorOrAdmin ? '/api/advisor/risk-profiles' : '/api/risk-profiles/mine';
    fetch(endpoint, { headers: authHeaders() })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data && Array.isArray(data.profiles)) {
          setCloudProfiles(data.profiles);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [currentUser]);

  // 当尚未绑定问卷时，尝试按客户姓名匹配或提示唯一归属问卷
  const matchedCandidate = useMemo(() => {
    if (boundRiskProfile || cloudProfiles.length === 0) return null;
    const trimmed = name.trim().toLowerCase();
    if (trimmed) {
      const exact = cloudProfiles.find((p) => {
        const rn = String(p.respondent_name || '').trim().toLowerCase();
        const cn = String(p.client_name || '').trim().toLowerCase();
        return (rn && (rn === trimmed || rn.includes(trimmed) || trimmed.includes(rn))) ||
          (cn && (cn === trimmed || cn.includes(trimmed) || trimmed.includes(cn)));
      });
      if (exact) return exact;
    }
    const isAdvisorOrAdmin = currentUser?.role === 'advisor' || currentUser?.role === 'admin';
    if (!isAdvisorOrAdmin && cloudProfiles.length > 0) {
      return cloudProfiles[0];
    }
    return null;
  }, [boundRiskProfile, cloudProfiles, name, currentUser?.role]);

  const applySelectedProfile = (profileOrJson) => {
    const parsedConstraint = extractFisConstraints(profileOrJson);
    const ctx = buildRiskProfileReportContext(parsedConstraint || profileOrJson);
    if (!ctx) return;

    setBoundRiskProfile(ctx);
    if (parsedConstraint) setRawConstraintForLab(parsedConstraint);

    if (!name.trim() && ctx.respondent_name && ctx.respondent_name !== '未命名问卷档案') {
      setName(ctx.respondent_name);
    }
    if (!init.risk_label_zh && riskLabelZh === '均衡稳健型' && LEVEL_TO_RISK_LABEL[ctx.effective_level]) {
      setRiskLabelZh(LEVEL_TO_RISK_LABEL[ctx.effective_level]);
    }
    if (goals.length === 0) {
      if (ctx.cashflow_mode === 'WITHDRAWAL' || ctx.cashflow_mode === 'INCOME') {
        setGoals(['income']);
      } else if (ctx.effective_level <= 2) {
        setGoals(['preservation']);
      } else if (ctx.effective_level >= 4) {
        setGoals(['growth']);
      } else {
        setGoals(['balanced']);
      }
    }
  };

  const handleUnbindProfile = () => {
    setBoundRiskProfile(null);
    setRawConstraintForLab(null);
  };

  const toggleGoal = (val) => {
    setGoals((prev) =>
      prev.includes(val) ? prev.filter((g) => g !== val) : [...prev, val]
    );
  };

  const handleConfirm = (e) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (onBindRiskConstraint) {
      onBindRiskConstraint(rawConstraintForLab || null);
    }
    onConfirm({
      name: trimmedName,
      client_name: trimmedName,
      age: age ? parseInt(age, 10) : null,
      goals,
      advisor: advisor.trim(),
      extra_notes: extraNotes.trim(),
      risk_label_zh: riskLabelZh.trim() || '均衡稳健型',
      risk_profile: boundRiskProfile || null,
      preferred_format: preferredFormat,
    });
  };

  return (
    <>
      <RiskProfilePickerModal
        open={pickerOpen}
        currentUser={currentUser}
        onClose={() => setPickerOpen(false)}
        onSelect={applySelectedProfile}
      />
      <div className="modal-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
        <div
          className="glass-card modal-content"
          style={{
            maxWidth: '640px',
            width: '94%',
            padding: '26px 30px',
            borderTop: '3px solid var(--accent-color)',
            maxHeight: '90dvh',
            overflowY: 'auto',
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-start',
              borderBottom: '1px solid var(--border-subtle)',
              paddingBottom: '14px',
              marginBottom: '18px',
            }}
          >
            <div>
              <div className="stat-label" style={{ fontSize: '0.7rem', marginBottom: '4px' }}>
                PRIVATE WEALTH IPS WORKBENCH
              </div>
              <h2 style={{ margin: 0, fontSize: '1.35rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <UserCheck size={20} style={{ color: 'var(--accent-color)' }} />
                投顾建议书档案与风险问卷关联工作台
              </h2>
              <p style={{ margin: '6px 0 0', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                整合客户基础画像、三维风险问卷约束与报告版式；确认后将一并写入建议书正文、蒙特卡洛解读与 AI 定制叙事。
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="action-icon"
              style={{ background: 'transparent', border: 'none' }}
            >
              <X size={18} />
            </button>
          </div>

          <form onSubmit={handleConfirm} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {/* ── 模块一：客户三维风险问卷关联 ── */}
            <div
              style={{
                padding: '12px 14px',
                borderRadius: '8px',
                background: boundRiskProfile
                  ? 'rgba(var(--accent-color-rgb), 0.08)'
                  : 'var(--surface-subtle)',
                border: `1px solid ${boundRiskProfile ? 'var(--accent-color)' : 'var(--border-subtle)'}`,
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.82rem', fontWeight: 700, color: boundRiskProfile ? 'var(--accent-color)' : 'var(--text-primary)' }}>
                  <ShieldCheck size={16} />
                  <span>01 · 客户三维风险问卷联动（与正文 / AI 联合撰写）</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <button
                    type="button"
                    onClick={() => setPickerOpen(true)}
                    className="action-btn-secondary"
                    style={{ fontSize: '0.75rem', padding: '4px 10px' }}
                  >
                    {boundRiskProfile ? '更换问卷 / 导入 JSON' : '从问卷库选择 / 导入 JSON'}
                  </button>
                  {boundRiskProfile && (
                    <button
                      type="button"
                      onClick={handleUnbindProfile}
                      className="action-btn-secondary"
                      style={{ fontSize: '0.75rem', padding: '4px 9px', color: 'var(--text-muted)' }}
                    >
                      解除绑定
                    </button>
                  )}
                </div>
              </div>

              {boundRiskProfile ? (
                <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', color: 'var(--text-primary)', fontWeight: 600 }}>
                    <CheckCircle2 size={14} style={{ color: 'var(--success)' }} />
                    <span>
                      已绑定：{boundRiskProfile.respondent_name}
                      {boundRiskProfile.id ? ` (${boundRiskProfile.id})` : ''} ·{' '}
                      <span style={{ color: 'var(--accent-color)' }}>
                        L{boundRiskProfile.effective_level} {boundRiskProfile.ips_b3_tier}
                      </span>
                      {boundRiskProfile.archetype ? ` · ${boundRiskProfile.archetype}` : ''}
                    </span>
                  </div>
                  <div style={{ marginTop: '3px', fontFamily: 'var(--font-mono)', fontSize: '0.74rem' }}>
                    能力 L{boundRiskProfile.capacity_level}({boundRiskProfile.capacity_score}分) × 心理 L{boundRiskProfile.tolerance_level}({boundRiskProfile.tolerance_score}分) ｜ 权益硬顶 ≤{boundRiskProfile.max_equity_pct}% ｜ 波动预算 {boundRiskProfile.target_vol_min_pct}–{boundRiskProfile.target_vol_max_pct}% ｜ 失眠线 -{boundRiskProfile.insomnia_drawdown_pct}%
                  </div>
                  {boundRiskProfile.warning_labels?.length > 0 && (
                    <div style={{ marginTop: '2px', color: 'var(--accent-secondary)', fontSize: '0.74rem' }}>
                      行为预警：{boundRiskProfile.warning_labels.join('、')}
                    </div>
                  )}
                </div>
              ) : (
                <div style={{ fontSize: '0.77rem', color: 'var(--text-muted)', lineHeight: 1.55 }}>
                  尚未绑定三维风险测评问卷。绑定后，建议书第一章与 AI 深度叙事会自动引用客户的客观承受力、心理失眠线与行为契约。
                  {matchedCandidate && (
                    <div
                      style={{
                        marginTop: '8px',
                        padding: '8px 10px',
                        borderRadius: '6px',
                        background: 'rgba(154, 111, 56, 0.12)',
                        border: '1px solid rgba(154, 111, 56, 0.35)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '10px',
                        flexWrap: 'wrap',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <span>
                        💡 检测到「<strong>{matchedCandidate.respondent_name}</strong>」已有三维风险问卷（L{matchedCandidate.effective_level}
                        {matchedCandidate.archetype ? ` · ${matchedCandidate.archetype}` : ''}）
                      </span>
                      <button
                        type="button"
                        onClick={() => applySelectedProfile(matchedCandidate)}
                        style={{
                          background: '#9A6F38',
                          color: '#fff',
                          border: 'none',
                          borderRadius: '4px',
                          padding: '4px 10px',
                          fontSize: '0.74rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        一键带入问卷一起撰写
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* ── 模块二：客户基础画像与特定诉求 ── */}
            <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '-6px' }}>
              02 · 客户基础画像与特定诉求
            </div>
            <div className="form-row">
              <div className="form-group" style={{ flex: 2 }}>
                <label>客户姓名 / 称谓</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="例：陈先生 / 家族信托专户"
                />
              </div>
              <div className="form-group" style={{ flex: 1 }}>
                <label>当前年龄</label>
                <input
                  type="number"
                  value={age}
                  onChange={(e) => setAge(e.target.value)}
                  placeholder="如 45"
                  min={18}
                  max={95}
                />
              </div>
            </div>

            <div className="form-row">
              <div className="form-group" style={{ flex: 1 }}>
                <label>风险偏好定档</label>
                <select value={riskLabelZh} onChange={(e) => setRiskLabelZh(e.target.value)}>
                  <option value="保守防御型">保守防御型</option>
                  <option value="稳健偏收息">稳健偏收息</option>
                  <option value="均衡配置型">均衡配置型</option>
                  <option value="均衡稳健型">均衡稳健型</option>
                  <option value="积极成长型">积极成长型</option>
                  <option value="进取增值型">进取增值型</option>
                </select>
              </div>
              <div className="form-group" style={{ flex: 1 }}>
                <label>专属顾问 / 制作人</label>
                <input
                  type="text"
                  value={advisor}
                  onChange={(e) => setAdvisor(e.target.value)}
                  placeholder="例：WONDER Atelier 团队"
                />
              </div>
            </div>

            <div>
              <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '8px' }}>
                主要财务目标（可多选）
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '7px' }}>
                {GOAL_OPTIONS.map((opt) => {
                  const active = goals.includes(opt.value);
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => toggleGoal(opt.value)}
                      style={{
                        padding: '5px 12px',
                        borderRadius: '4px',
                        border: `1px solid ${active ? 'var(--accent-color)' : 'var(--border-subtle)'}`,
                        background: active ? 'rgba(var(--accent-color-rgb), 0.12)' : 'var(--surface-subtle)',
                        color: active ? 'var(--accent-color)' : 'var(--text-secondary)',
                        fontSize: '0.8rem',
                        fontWeight: active ? 700 : 500,
                        cursor: 'pointer',
                      }}
                    >
                      {active ? '✓ ' : ''}
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                客户特定诉求与家庭背景补充（选填，将写入建议书第一章及 AI 归因分析）
              </label>
              <textarea
                rows={3}
                value={extraNotes}
                onChange={(e) => setExtraNotes(e.target.value)}
                placeholder="例：计划 3 年后支出 15 万美元用于子女海外留学；已有足额分红险，本账户注重流动性与稳健派息；希望控制美股估值回调风险。"
                style={{
                  width: '100%',
                  padding: '10px 12px',
                  borderRadius: '6px',
                  border: '1px solid var(--border-subtle)',
                  background: 'var(--surface-subtle)',
                  color: 'var(--text-primary)',
                  fontSize: '0.84rem',
                  lineHeight: 1.5,
                  resize: 'vertical',
                }}
              />
            </div>

            {/* ── 模块三：报告交付版式选择（仅初建报告时展示） ── */}
            {!isReportOpen && (
              <div>
                <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '8px' }}>
                  03 · 选择报告交付版式
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px' }}>
                  <button
                    type="button"
                    onClick={() => setPreferredFormat('ips')}
                    style={{
                      textAlign: 'left',
                      padding: '10px 12px',
                      borderRadius: '6px',
                      border: `1.5px solid ${preferredFormat === 'ips' ? 'var(--accent-color)' : 'var(--border-subtle)'}`,
                      background: preferredFormat === 'ips' ? 'rgba(var(--accent-color-rgb), 0.09)' : 'var(--surface-subtle)',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700, fontSize: '0.84rem', color: preferredFormat === 'ips' ? 'var(--accent-color)' : 'var(--text-primary)' }}>
                      <BookOpen size={15} /> 完整投顾建议书 (6章 IPS)
                    </div>
                    <div style={{ fontSize: '0.73rem', color: 'var(--text-secondary)', marginTop: '3px', lineHeight: 1.45 }}>
                      含 AI 定制叙事、风测核验、蒙特卡洛指标解读、X-Ray 穿透及 Word/PDF 导出
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreferredFormat('brief')}
                    style={{
                      textAlign: 'left',
                      padding: '10px 12px',
                      borderRadius: '6px',
                      border: `1.5px solid ${preferredFormat === 'brief' ? 'var(--accent-color)' : 'var(--border-subtle)'}`,
                      background: preferredFormat === 'brief' ? 'rgba(var(--accent-color-rgb), 0.09)' : 'var(--surface-subtle)',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700, fontSize: '0.84rem', color: preferredFormat === 'brief' ? 'var(--accent-color)' : 'var(--text-primary)' }}>
                      <FileText size={15} /> 高管执行简报 (2页浓缩版)
                    </div>
                    <div style={{ fontSize: '0.73rem', color: 'var(--text-secondary)', marginTop: '3px', lineHeight: 1.45 }}>
                      适合微信快速沟通与两页 A4 打印，聚焦核心 KPI、配置图谱与压力测试
                    </div>
                  </button>
                </div>
              </div>
            )}

            <div style={{ display: 'flex', gap: '10px', marginTop: '6px' }}>
              <button type="submit" className="create-btn" style={{ flex: 2, justifyContent: 'center' }}>
                <Sparkles size={15} /> {isReportOpen ? '确认并同步更新建议书' : '确认并生成投顾建议书'}
              </button>
              <button
                type="button"
                onClick={onSkip}
                className="action-btn-secondary"
                style={{ flex: 1, justifyContent: 'center' }}
              >
                跳过（通用模板）
              </button>
            </div>
          </form>
        </div>
      </div>
    </>
  );
};

export default ClientInfoModal;
