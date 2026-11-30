import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Copy,
  Download,
  FlaskConical,
  Compass,
  CheckCircle2,
  FileText,
  ListChecks,
  BarChart3,
} from 'lucide-react';
import { buildRiskProfileMarkdown, extractFisConstraints } from '../../utils/riskConstraints';
import {
  QUESTIONS,
  formatQuestionAnswerSheet,
  reconstructProfileEvaluation,
} from '../../utils/riskProfilerEngine';

function ThreeAxisVisual({ res }) {
  const axes = [
    {
      label: '客观财务承受 (Capacity)',
      score: res.capScore,
      level: res.capLevel,
      color: '#2563A8',
    },
    {
      label: '主观心理容忍 (Tolerance)',
      score: res.tolScore,
      level: res.tolLevel,
      color: '#1B4D3E',
    },
    {
      label: '收益期望强度 (Required)',
      score: res.reqScore,
      level: res.reqLevel,
      color: '#B45309',
    },
  ];
  const barX = 185;
  const barW = 285;
  const effPct = Math.max(10, Math.min(95, (res.effectiveLevel - 1) * 22 + 12));
  const effX = barX + Math.round((effPct / 100) * barW);

  return (
    <svg viewBox="0 0 580 212" style={{ width: '100%', height: 'auto', display: 'block' }}>
      <line
        x1={effX}
        y1={14}
        x2={effX}
        y2={188}
        stroke="#8B263E"
        strokeWidth={2}
        strokeDasharray="4 3"
      />
      <rect x={Math.max(barX, effX - 66)} y={2} width={132} height={18} rx={3} fill="#8B263E" />
      <text
        x={Math.max(barX + 66, effX)}
        y={14}
        textAnchor="middle"
        fontSize={10.5}
        fontWeight={700}
        fill="#FFFFFF"
        fontFamily="monospace"
      >
        有效预算 min = L{res.effectiveLevel}
      </text>
      {axes.map((ax, idx) => {
        const y = 32 + idx * 54;
        const fillW = Math.max(12, Math.round((ax.score / 100) * barW));
        return (
          <g key={ax.label}>
            <text x={10} y={y + 16} fontSize={12.5} fontWeight={700} fill="currentColor">
              {ax.label}
            </text>
            <rect
              x={barX}
              y={y}
              width={barW}
              height={22}
              rx={4}
              fill="rgba(148, 163, 184, 0.22)"
              stroke="rgba(148, 163, 184, 0.4)"
            />
            <rect x={barX} y={y} width={fillW} height={22} rx={4} fill={ax.color} />
            <text
              x={barX + barW + 12}
              y={y + 16}
              fontSize={12.5}
              fontWeight={700}
              fill="currentColor"
              fontFamily="monospace"
            >
              L{ax.level} ({ax.score}分)
            </text>
          </g>
        );
      })}
      <text x={barX} y={204} fontSize={10.5} fill="#64748B">
        注：有效风险预算遵循“能力 × 意愿取较小者”原则（{res.bottleneck}），不作简单平均。
      </text>
    </svg>
  );
}

function TriangleVisual({ q9 }) {
  const top = { x: 170, y: 28, label: '高当期现金流' };
  const left = { x: 46, y: 185, label: '高长期增值' };
  const right = { x: 294, y: 185, label: '低回撤波动' };

  let topActive = false;
  let leftActive = false;
  let rightActive = false;
  let sacrifice = '';

  if (q9 === 'A') {
    topActive = true;
    rightActive = true;
    sacrifice = '主动承担代价：长期本金增速放缓';
  } else if (q9 === 'B') {
    topActive = true;
    leftActive = true;
    sacrifice = '主动承担代价：承受较大净值回撤';
  } else if (q9 === 'C') {
    leftActive = true;
    rightActive = true;
    sacrifice = '主动承担代价：前多年几乎不派息';
  } else {
    topActive = true;
    leftActive = true;
    rightActive = true;
    sacrifice = '⚠️ 三者都要 → 风险将被迫后置';
  }

  const renderNode = (pt, active, anchor) => (
    <g key={pt.label}>
      <circle
        cx={pt.x}
        cy={pt.y}
        r={9}
        fill={active ? '#2563A8' : '#FFFFFF'}
        stroke={active ? '#1E293B' : '#CBD5E1'}
        strokeWidth={2.5}
      />
      <text
        x={pt.x}
        y={pt.y === 28 ? 14 : 210}
        textAnchor={anchor}
        fontSize={12}
        fontWeight={active ? 700 : 500}
        fill={active ? 'currentColor' : '#64748B'}
      >
        {pt.label}
      </text>
    </g>
  );

  return (
    <svg
      viewBox="0 0 340 242"
      style={{ width: '100%', maxWidth: 320, height: 'auto', display: 'block', margin: '0 auto' }}
    >
      <polygon
        points={`${top.x},${top.y} ${left.x},${left.y} ${right.x},${right.y}`}
        fill="rgba(148, 163, 184, 0.08)"
        stroke="#94A3B8"
        strokeWidth={1.5}
      />
      {q9 === 'A' && (
        <line x1={top.x} y1={top.y} x2={right.x} y2={right.y} stroke="#1B4D3E" strokeWidth={4} />
      )}
      {q9 === 'B' && (
        <line x1={top.x} y1={top.y} x2={left.x} y2={left.y} stroke="#B45309" strokeWidth={4} />
      )}
      {q9 === 'C' && (
        <line x1={left.x} y1={left.y} x2={right.x} y2={right.y} stroke="#2563A8" strokeWidth={4} />
      )}
      {q9 === 'D' && (
        <polygon
          points={`${top.x},${top.y} ${left.x},${left.y} ${right.x},${right.y}`}
          fill="rgba(139,38,62,0.12)"
          stroke="#8B263E"
          strokeWidth={3}
          strokeDasharray="5 3"
        />
      )}
      {renderNode(top, topActive, 'middle')}
      {renderNode(left, leftActive, 'start')}
      {renderNode(right, rightActive, 'end')}
      <text
        x={170}
        y={234}
        textAnchor="middle"
        fontSize={11.5}
        fontWeight={700}
        fill={q9 === 'D' ? '#8B263E' : '#1B4D3E'}
      >
        {sacrifice}
      </text>
    </svg>
  );
}

/**
 * 弹窗：一键还原客户完整可视化三维风险诊断报告 + 22 题逐题答卷明细
 */
export default function RiskProfileReportModal({
  open,
  profile,
  onClose,
  onSendToLab = null,
  onSendToAdvisory = null,
}) {
  const [activeTab, setActiveTab] = useState('all'); // 'all' | 'report' | 'answers'
  const [answerFilter, setAnswerFilter] = useState('all_options'); // 'all_options' | 'selected_only'
  const [toast, setToast] = useState('');

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const { evaluation, answers, answeredCount, hasFullAnswers } = useMemo(() => {
    if (!profile) {
      return { evaluation: null, answers: {}, answeredCount: 0, hasFullAnswers: false };
    }
    return reconstructProfileEvaluation(profile);
  }, [profile]);

  const answerSections = useMemo(() => formatQuestionAnswerSheet(answers), [answers]);
  const constraints = useMemo(() => (profile ? extractFisConstraints(profile) : null), [profile]);

  if (!open || !profile || !evaluation) return null;

  const notify = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2500);
  };

  const handleCopyMarkdown = async () => {
    const md = buildRiskProfileMarkdown(profile);
    try {
      await navigator.clipboard?.writeText(md);
      notify(`已复制 ${profile.id} 诊断摘要 Markdown`);
    } catch {
      alert('剪贴板不可用，请使用下载 JSON');
    }
  };

  const handleDownloadJson = () => {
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
    notify('已下载完整 JSON 档案');
  };

  const q9Choice = String(answers?.Q9 || constraints?.ips_prefill?.triangle_choice || 'C');
  const q21aList = Array.isArray(answers?.Q21A) ? answers.Q21A : [];
  const q21bList = Array.isArray(answers?.Q21B) ? answers.Q21B : [];
  const q22Opt = QUESTIONS.find((q) => q.id === 'Q22')?.options?.find(
    (o) => o.key === answers?.Q22
  );

  const cardStyle = {
    background: 'var(--surface-card)',
    border: '1px solid var(--border-subtle)',
    borderRadius: 12,
    padding: '16px 18px',
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1300,
        background: 'rgba(10, 15, 25, 0.65)',
        backdropFilter: 'blur(5px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px',
      }}
      onClick={onClose}
    >
      <div
        className="glass-card"
        style={{
          width: '100%',
          maxWidth: 1020,
          maxHeight: '92vh',
          display: 'flex',
          flexDirection: 'column',
          margin: 0,
          padding: 0,
          overflow: 'hidden',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* ── 顶部固定头部栏 ── */}
        <div
          style={{
            padding: '16px 20px',
            borderBottom: '1px solid var(--border-subtle)',
            background: 'var(--surface-card)',
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
          }}
        >
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'flex-start',
              gap: 12,
            }}
          >
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: 12,
                    fontWeight: 700,
                    padding: '2px 8px',
                    borderRadius: 4,
                    background: 'var(--surface-subtle)',
                    border: '1px solid var(--border-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  {profile.id}
                </span>
                <h3 style={{ margin: 0, fontSize: '1.15rem', color: 'var(--text-primary)' }}>
                  {profile.respondent_name || '未命名客户'} · 三维风险偏好完整评测报告
                </h3>
                <span
                  style={{
                    fontSize: 11.5,
                    fontWeight: 700,
                    padding: '2px 9px',
                    borderRadius: 4,
                    background: 'rgba(37, 99, 168, 0.12)',
                    color: '#2563A8',
                    fontFamily: 'var(--font-mono)',
                  }}
                >
                  {evaluation.meta.code} · {evaluation.meta.ipsTier}
                </span>
                <span
                  style={{
                    fontSize: 11.5,
                    padding: '2px 9px',
                    borderRadius: 4,
                    background: 'var(--surface-subtle)',
                    border: '1px solid var(--border-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  {evaluation.archetypeBadge} {evaluation.archetype}
                </span>
              </div>
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 14,
                  marginTop: 6,
                  fontSize: 12,
                  color: 'var(--text-muted)',
                }}
              >
                <span>联系方式：{profile.contact || profile.email || '未填'}</span>
                {profile.client_name && <span>绑定账号：{profile.client_name}</span>}
                <span>提交时间：{profile.created_at || '—'}</span>
                {profile.note && <span>资金备注：{profile.note}</span>}
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              {onSendToLab && (
                <button
                  type="button"
                  onClick={() => {
                    onSendToLab(profile);
                    onClose();
                  }}
                  className="action-btn-secondary"
                  style={{ fontSize: 12, padding: '6px 10px', color: 'var(--accent-color)', borderColor: 'var(--accent-color)' }}
                >
                  <FlaskConical size={13} /> 带入实验室
                </button>
              )}
              {onSendToAdvisory && (
                <button
                  type="button"
                  onClick={() => {
                    onSendToAdvisory(profile);
                    onClose();
                  }}
                  className="action-btn-secondary"
                  style={{ fontSize: 12, padding: '6px 10px' }}
                >
                  <Compass size={13} /> 智能配置
                </button>
              )}
              <button
                type="button"
                onClick={handleCopyMarkdown}
                className="action-btn-secondary"
                style={{ fontSize: 12, padding: '6px 10px' }}
              >
                <Copy size={13} /> 复制摘要
              </button>
              <button
                type="button"
                onClick={handleDownloadJson}
                className="action-btn-secondary"
                style={{ fontSize: 12, padding: '6px 10px' }}
              >
                <Download size={13} /> JSON
              </button>
              <button
                type="button"
                onClick={onClose}
                className="action-btn-secondary"
                style={{ fontSize: 12, padding: '6px 9px' }}
                title="关闭弹窗 (Esc)"
              >
                <X size={15} />
              </button>
            </div>
          </div>

          {/* 视图切换标签 */}
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {[
                { key: 'all', label: '📑 完整报告 + 22题答卷全览', icon: FileText },
                { key: 'report', label: '📊 仅看三维可视化报告', icon: BarChart3 },
                {
                  key: 'answers',
                  label: `📝 仅看 22 题逐题答卷 (${answeredCount}/22)`,
                  icon: ListChecks,
                },
              ].map((t) => {
                const Icon = t.icon;
                const active = activeTab === t.key;
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setActiveTab(t.key)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '6px 12px',
                      borderRadius: 6,
                      fontSize: 12.5,
                      fontWeight: active ? 700 : 500,
                      border: `1px solid ${active ? 'var(--accent-color)' : 'var(--border-subtle)'}`,
                      background: active ? 'var(--accent-color)' : 'var(--surface-base)',
                      color: active ? '#FFFFFF' : 'var(--text-secondary)',
                      cursor: 'pointer',
                    }}
                  >
                    <Icon size={13} />
                    {t.label}
                  </button>
                );
              })}
            </div>

            {toast && (
              <div
                style={{
                  fontSize: 12,
                  color: 'var(--success)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  fontWeight: 600,
                }}
              >
                <CheckCircle2 size={14} /> {toast}
              </div>
            )}
          </div>
        </div>

        {/* ── 滚动内容区 ── */}
        <div
          style={{
            overflowY: 'auto',
            padding: '18px 20px 24px',
            display: 'flex',
            flexDirection: 'column',
            gap: 16,
          }}
        >
          {/* ════════════════ 第一部分：完整三维可视化诊断报告 ════════════════ */}
          {(activeTab === 'all' || activeTab === 'report') && (
            <>
              {/* Hero KPI 卡片 */}
              <div
                style={{
                  ...cardStyle,
                  background:
                    'linear-gradient(135deg, var(--surface-card) 0%, var(--surface-subtle) 100%)',
                }}
              >
                <div
                  style={{
                    fontSize: 11,
                    fontFamily: 'var(--font-mono)',
                    color: 'var(--accent-color)',
                    fontWeight: 700,
                    letterSpacing: 0.6,
                    marginBottom: 4,
                  }}
                >
                  WONDER BEHAVIORAL DIAGNOSTIC SUMMARY · 适用分型：{evaluation.ipsType}
                </div>
                <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--text-primary)' }}>
                  有效风险预算归档：{evaluation.meta.name} ｜ 行为原型：{evaluation.archetypeBadge}{' '}
                  {evaluation.archetype}
                </div>
                <p
                  style={{
                    margin: '6px 0 0',
                    fontSize: 13,
                    color: 'var(--text-secondary)',
                    lineHeight: 1.55,
                  }}
                >
                  {evaluation.archetypeDesc}
                </p>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                    gap: 10,
                    marginTop: 14,
                  }}
                >
                  <div
                    style={{
                      padding: '11px 13px',
                      borderRadius: 8,
                      border: '1px solid var(--border-subtle)',
                      background: 'var(--surface-base)',
                    }}
                  >
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>有效风险预算 (取小)</div>
                    <div
                      style={{
                        fontSize: 17,
                        fontWeight: 700,
                        fontFamily: 'var(--font-mono)',
                        color: 'var(--accent-color)',
                        marginTop: 4,
                      }}
                    >
                      {evaluation.meta.code} · {evaluation.meta.ipsTier}
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                      能力 L{evaluation.capLevel} ({evaluation.capScore}分) × 心理 L
                      {evaluation.tolLevel} ({evaluation.tolScore}分)
                    </div>
                  </div>

                  <div
                    style={{
                      padding: '11px 13px',
                      borderRadius: 8,
                      border: '1px solid var(--border-subtle)',
                      background: 'var(--surface-base)',
                    }}
                  >
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>期限权益参考上限</div>
                    <div
                      style={{
                        fontSize: 17,
                        fontWeight: 700,
                        fontFamily: 'var(--font-mono)',
                        color: 'var(--text-primary)',
                        marginTop: 4,
                      }}
                    >
                      ≤ {evaluation.horizonInfo.cap}%
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                      {evaluation.horizonInfo.label}（有效硬顶 ≤{' '}
                      {constraints?.max_equity_pct ?? evaluation.horizonInfo.cap}%）
                    </div>
                  </div>

                  <div
                    style={{
                      padding: '11px 13px',
                      borderRadius: 8,
                      border: '1px solid var(--border-subtle)',
                      background: 'var(--surface-base)',
                    }}
                  >
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>统计年化波动区间</div>
                    <div
                      style={{
                        fontSize: 17,
                        fontWeight: 700,
                        fontFamily: 'var(--font-mono)',
                        color: 'var(--text-primary)',
                        marginTop: 4,
                      }}
                    >
                      {evaluation.meta.volRef}
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                      极端年份回撤参考：{evaluation.meta.ddRef}
                    </div>
                  </div>

                  <div
                    style={{
                      padding: '11px 13px',
                      borderRadius: 8,
                      border: '1px solid var(--border-subtle)',
                      background: 'var(--surface-base)',
                    }}
                  >
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>矛盾预警触发数</div>
                    <div
                      style={{
                        fontSize: 17,
                        fontWeight: 700,
                        fontFamily: 'var(--font-mono)',
                        color: evaluation.warnings.length > 0 ? 'var(--danger)' : 'var(--success)',
                        marginTop: 4,
                      }}
                    >
                      {evaluation.warnings.length} 项
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                      受限短板：{evaluation.bottleneck}
                    </div>
                  </div>
                </div>
              </div>

              {/* 双栏可视化：三轴 + 不可兼得三角 */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))',
                  gap: 14,
                }}
              >
                <div style={cardStyle}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: 10,
                    }}
                  >
                    <strong style={{ fontSize: 14.5 }}>1. 三轴分离测算与木桶短板识别</strong>
                    <span
                      style={{
                        fontSize: 11,
                        fontFamily: 'var(--font-mono)',
                        padding: '2px 7px',
                        borderRadius: 4,
                        background: 'var(--surface-subtle)',
                      }}
                    >
                      min(能力, 意愿)
                    </span>
                  </div>
                  <ThreeAxisVisual res={evaluation} />
                  <div
                    style={{
                      marginTop: 10,
                      paddingTop: 10,
                      borderTop: '1px dashed var(--border-subtle)',
                      fontSize: 12,
                      color: 'var(--text-secondary)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                    }}
                  >
                    <div>
                      <strong>客观能力修正项：</strong>
                      {evaluation.capCaps.length || evaluation.capPenalties.length
                        ? [...evaluation.capPenalties, ...evaluation.capCaps].join('；')
                        : '无硬性短板触发'}
                    </div>
                    <div>
                      <strong>心理容忍修正项：</strong>
                      {evaluation.tolCaps.length || evaluation.tolPenalties.length
                        ? [...evaluation.tolPenalties, ...evaluation.tolCaps].join('；')
                        : '无情绪天花板触发'}
                    </div>
                  </div>
                </div>

                <div style={cardStyle}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: 10,
                    }}
                  >
                    <strong style={{ fontSize: 14.5 }}>2. 不可兼得三角取舍图</strong>
                    <span
                      style={{
                        fontSize: 11,
                        fontFamily: 'var(--font-mono)',
                        padding: '2px 7px',
                        borderRadius: 4,
                        background: 'var(--surface-subtle)',
                      }}
                    >
                      Q9 · 选项 {q9Choice}
                    </span>
                  </div>
                  <TriangleVisual q9={q9Choice} />
                  {q9Choice === 'D' && (
                    <div
                      style={{
                        marginTop: 10,
                        padding: '10px 12px',
                        borderRadius: 8,
                        background: 'var(--danger-bg)',
                        border: '1px solid rgba(185, 28, 28, 0.25)',
                        fontSize: 11.5,
                        color: 'var(--text-secondary)',
                      }}
                    >
                      <div style={{ fontWeight: 700, color: 'var(--danger)', marginBottom: 4 }}>
                        ⚠️ 客户选择了“三者都希望同时实现”——需与客户沟通四条风险后置代价路径：
                      </div>
                      <div>1. 拉长久期（加息期剧烈利率回撤）｜ 2. 信用下沉（危机期违约暴露）</div>
                      <div>3. 嵌套杠杆（流动性冲击被动平仓）｜ 4. 本金返还式高派息（侵蚀长期购买力）</div>
                    </div>
                  )}
                </div>
              </div>

              {/* 七大行为偏差与矛盾预警雷达 */}
              <div style={cardStyle}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: 10,
                  }}
                >
                  <strong style={{ fontSize: 14.5 }}>3. 七大行为偏差与资产结构矛盾预警雷达</strong>
                  <span
                    style={{
                      fontSize: 11,
                      padding: '2px 8px',
                      borderRadius: 4,
                      background: 'var(--surface-subtle)',
                      color: 'var(--text-muted)',
                    }}
                  >
                    共扫描 7 类典型冲突
                  </span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {evaluation.warnings.length > 0 ? (
                    evaluation.warnings.map((w) => (
                      <div
                        key={w.code}
                        style={{
                          padding: '12px 14px',
                          borderRadius: 8,
                          border: `1px solid ${
                            w.severity === 'high'
                              ? 'rgba(185, 28, 28, 0.35)'
                              : 'rgba(180, 83, 9, 0.35)'
                          }`,
                          background:
                            w.severity === 'high' ? 'var(--danger-bg)' : 'var(--surface-subtle)',
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: 8,
                            marginBottom: 4,
                          }}
                        >
                          <strong style={{ fontSize: 13.5, color: 'var(--text-primary)' }}>
                            {w.title}
                          </strong>
                          <span
                            style={{
                              fontSize: 11,
                              fontFamily: 'var(--font-mono)',
                              padding: '1px 7px',
                              borderRadius: 4,
                              background: 'var(--surface-card)',
                              border: '1px solid var(--border-subtle)',
                            }}
                          >
                            {w.code}
                          </span>
                        </div>
                        <div
                          style={{
                            fontSize: 12.5,
                            color: 'var(--text-secondary)',
                            lineHeight: 1.55,
                          }}
                        >
                          {w.detail}
                        </div>
                      </div>
                    ))
                  ) : (
                    <div
                      style={{
                        padding: '12px 14px',
                        borderRadius: 8,
                        border: '1px solid var(--success)',
                        background: 'var(--success-bg)',
                        color: 'var(--success)',
                        fontSize: 13,
                        fontWeight: 600,
                      }}
                    >
                      ✅ 三维高度自洽 · 未触发行为与资产结构矛盾预警
                    </div>
                  )}
                </div>
              </div>

              {/* 理论资产角色参考结构 */}
              <div style={cardStyle}>
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 8,
                    marginBottom: 8,
                  }}
                >
                  <strong style={{ fontSize: 14.5 }}>4. 理论资产角色参考结构（学术统计模型）</strong>
                  <span
                    style={{
                      fontSize: 11,
                      fontFamily: 'var(--font-mono)',
                      padding: '2px 8px',
                      borderRadius: 4,
                      background: 'var(--surface-subtle)',
                    }}
                  >
                    权益参考区间 {evaluation.meta.eqRange}（受期限硬顶 ≤ {evaluation.horizonInfo.cap}% 约束）
                  </span>
                </div>

                {/* 角色堆叠条 */}
                <div
                  style={{
                    display: 'flex',
                    width: '100%',
                    height: 24,
                    borderRadius: 8,
                    overflow: 'hidden',
                    border: '1px solid var(--border-subtle)',
                    margin: '10px 0 12px',
                  }}
                >
                  {evaluation.meta.roles
                    .filter((r) => r.mid > 0)
                    .map((r) => (
                      <div
                        key={r.name}
                        style={{
                          width: `${r.mid}%`,
                          background: r.color,
                          color: '#FFFFFF',
                          fontSize: 11,
                          fontWeight: 700,
                          fontFamily: 'var(--font-mono)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                        title={`${r.name}: ${r.pct}`}
                      >
                        {r.mid >= 12 ? `${r.mid}%` : ''}
                      </div>
                    ))}
                </div>

                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
                    <thead>
                      <tr
                        style={{
                          borderBottom: '1px solid var(--border-subtle)',
                          color: 'var(--text-muted)',
                          textAlign: 'left',
                        }}
                      >
                        <th style={{ padding: '7px 10px 7px 0' }}>资产角色</th>
                        <th style={{ padding: '7px 10px' }}>理论参考区间</th>
                        <th style={{ padding: '7px 0' }}>主要经济职能与注意事项</th>
                      </tr>
                    </thead>
                    <tbody>
                      {evaluation.meta.roles.map((r) => (
                        <tr
                          key={r.name}
                          style={{ borderBottom: '1px solid var(--border-subtle)' }}
                        >
                          <td style={{ padding: '8px 10px 8px 0', fontWeight: 600 }}>
                            <span
                              style={{
                                display: 'inline-block',
                                width: 10,
                                height: 10,
                                borderRadius: 2,
                                background: r.color,
                                marginRight: 7,
                              }}
                            />
                            {r.name}
                          </td>
                          <td
                            style={{
                              padding: '8px 10px',
                              fontFamily: 'var(--font-mono)',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {r.pct}
                          </td>
                          <td style={{ padding: '8px 0', color: 'var(--text-secondary)' }}>
                            {r.note}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* 经验边界与冷静期契约归档 */}
              <div style={cardStyle}>
                <strong style={{ fontSize: 14.5, display: 'block', marginBottom: 10 }}>
                  5. 经验边界、结构偏好与冷静期契约归档
                </strong>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
                    gap: 10,
                    fontSize: 12.5,
                  }}
                >
                  <div
                    style={{
                      padding: '10px 12px',
                      borderRadius: 8,
                      background: 'var(--surface-subtle)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <div style={{ fontWeight: 700, marginBottom: 4 }}>真实跨周期经验 (21A)</div>
                    <div style={{ color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                      {q21aList
                        .map(
                          (k) =>
                            QUESTIONS.find((q) => q.id === 'Q21')?.groups?.[0]?.options?.find(
                              (o) => o.key === k
                            )?.main
                        )
                        .filter(Boolean)
                        .join('；') || '未勾选跨周期持有经验'}
                    </div>
                  </div>

                  <div
                    style={{
                      padding: '10px 12px',
                      borderRadius: 8,
                      background: 'var(--surface-subtle)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <div style={{ fontWeight: 700, marginBottom: 4 }}>结构与操作偏好 (21B)</div>
                    <div style={{ color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                      {q21bList
                        .map(
                          (k) =>
                            QUESTIONS.find((q) => q.id === 'Q21')?.groups?.[1]?.options?.find(
                              (o) => o.key === k
                            )?.main
                        )
                        .filter(Boolean)
                        .join('；') || '未勾选额外硬性结构约束'}
                    </div>
                  </div>

                  <div
                    style={{
                      padding: '10px 12px',
                      borderRadius: 8,
                      background: 'var(--surface-subtle)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <div style={{ fontWeight: 700, marginBottom: 4 }}>冷静期事前契约 (Q22)</div>
                    <div style={{ color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                      {q22Opt ? (
                        <>
                          <strong>{q22Opt.main}</strong> — {q22Opt.note}
                        </>
                      ) : (
                        '—'
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* ════════════════ 第二部分：22 题逐题答卷明细 ════════════════ */}
          {(activeTab === 'all' || activeTab === 'answers') && (
            <div style={cardStyle}>
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                  marginBottom: 14,
                  paddingBottom: 12,
                  borderBottom: '1px solid var(--border-subtle)',
                }}
              >
                <div>
                  <strong style={{ fontSize: 15 }}>
                    📝 客户 22 题原始答卷逐题还原（已作答 {answeredCount} / 22 题）
                  </strong>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                    完整展示客户在每个阶段勾选的真实选项及未选对照项
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 6 }}>
                  {[
                    { key: 'all_options', label: '显示全部选项对照' },
                    { key: 'selected_only', label: '仅看客户已选答案' },
                  ].map((mode) => {
                    const active = answerFilter === mode.key;
                    return (
                      <button
                        key={mode.key}
                        type="button"
                        onClick={() => setAnswerFilter(mode.key)}
                        style={{
                          padding: '5px 10px',
                          borderRadius: 6,
                          fontSize: 12,
                          fontWeight: active ? 700 : 500,
                          border: `1px solid ${
                            active ? 'var(--accent-color)' : 'var(--border-subtle)'
                          }`,
                          background: active ? 'rgba(37, 99, 168, 0.12)' : 'var(--surface-base)',
                          color: active ? 'var(--accent-color)' : 'var(--text-secondary)',
                          cursor: 'pointer',
                        }}
                      >
                        {mode.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {!hasFullAnswers && (
                <div
                  style={{
                    padding: 16,
                    borderRadius: 8,
                    background: 'var(--surface-subtle)',
                    color: 'var(--text-muted)',
                    fontSize: 12.5,
                    marginBottom: 12,
                  }}
                >
                  注：该档案未包含完整的原始 22 题选项映射数据（可能源自早期精简导入）。
                </div>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                {answerSections.map((sec) => (
                  <div
                    key={sec.id}
                    style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
                  >
                    <div
                      style={{
                        padding: '9px 13px',
                        borderRadius: 8,
                        background: 'var(--surface-subtle)',
                        border: '1px solid var(--border-subtle)',
                      }}
                    >
                      <div style={{ fontWeight: 700, fontSize: 13.5, color: 'var(--text-primary)' }}>
                        {sec.title}
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                        {sec.desc}
                      </div>
                    </div>

                    {sec.questions.map((q) => (
                      <div
                        key={q.id}
                        style={{
                          padding: '12px 14px',
                          borderRadius: 10,
                          border: '1px solid var(--border-subtle)',
                          background: 'var(--surface-base)',
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'flex-start',
                            gap: 10,
                            marginBottom: 8,
                          }}
                        >
                          <div style={{ fontSize: 13.5, fontWeight: 600, lineHeight: 1.45 }}>
                            <span
                              style={{
                                display: 'inline-block',
                                fontFamily: 'var(--font-mono)',
                                fontSize: 11.5,
                                fontWeight: 700,
                                padding: '1px 7px',
                                borderRadius: 4,
                                background: 'rgba(37, 99, 168, 0.12)',
                                color: '#2563A8',
                                marginRight: 8,
                              }}
                            >
                              {q.id}
                            </span>
                            {q.title}
                          </div>
                          <span
                            style={{
                              fontSize: 11,
                              padding: '2px 8px',
                              borderRadius: 999,
                              background: 'var(--surface-subtle)',
                              color: 'var(--text-muted)',
                              whiteSpace: 'nowrap',
                              flexShrink: 0,
                            }}
                          >
                            {q.tag}
                          </span>
                        </div>

                        {q.type === 'single' ? (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                            {(answerFilter === 'selected_only'
                              ? q.options.filter((o) => o.selected)
                              : q.options
                            ).map((opt) => (
                              <div
                                key={opt.key}
                                style={{
                                  display: 'flex',
                                  alignItems: 'flex-start',
                                  gap: 10,
                                  padding: '8px 11px',
                                  borderRadius: 8,
                                  border: opt.selected
                                    ? '1.5px solid #2563A8'
                                    : '1px solid var(--border-subtle)',
                                  background: opt.selected
                                    ? 'rgba(37, 99, 168, 0.08)'
                                    : 'transparent',
                                  opacity: opt.selected ? 1 : 0.68,
                                }}
                              >
                                <span
                                  style={{
                                    width: 22,
                                    height: 22,
                                    borderRadius: 6,
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    fontFamily: 'var(--font-mono)',
                                    fontSize: 11.5,
                                    fontWeight: 700,
                                    background: opt.selected ? '#2563A8' : 'var(--surface-subtle)',
                                    color: opt.selected ? '#FFFFFF' : 'var(--text-secondary)',
                                    flexShrink: 0,
                                  }}
                                >
                                  {opt.key}
                                </span>
                                <div style={{ flex: 1, fontSize: 12.5 }}>
                                  <div
                                    style={{
                                      fontWeight: opt.selected ? 700 : 400,
                                      color: 'var(--text-primary)',
                                    }}
                                  >
                                    {opt.main}
                                  </div>
                                  {opt.note && (
                                    <div
                                      style={{
                                        fontSize: 11.5,
                                        color: 'var(--text-muted)',
                                        marginTop: 2,
                                      }}
                                    >
                                      {opt.note}
                                    </div>
                                  )}
                                </div>
                                {opt.selected && (
                                  <span
                                    style={{
                                      fontSize: 11,
                                      fontWeight: 700,
                                      padding: '2px 7px',
                                      borderRadius: 4,
                                      background: '#2563A8',
                                      color: '#FFFFFF',
                                      whiteSpace: 'nowrap',
                                      flexShrink: 0,
                                    }}
                                  >
                                    ✓ 客户选择
                                  </span>
                                )}
                              </div>
                            ))}
                            {!q.answered && (
                              <div style={{ fontSize: 12, color: 'var(--danger)' }}>未作答</div>
                            )}
                          </div>
                        ) : (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                            {q.groups.map((g) => {
                              const visibleOpts =
                                answerFilter === 'selected_only'
                                  ? g.options.filter((o) => o.selected)
                                  : g.options;
                              return (
                                <div key={g.key}>
                                  <div
                                    style={{
                                      fontSize: 12.5,
                                      fontWeight: 600,
                                      marginBottom: 6,
                                      color: 'var(--text-secondary)',
                                    }}
                                  >
                                    {g.label}
                                  </div>
                                  <div
                                    style={{ display: 'flex', flexDirection: 'column', gap: 5 }}
                                  >
                                    {visibleOpts.length > 0 ? (
                                      visibleOpts.map((opt) => (
                                        <div
                                          key={opt.key}
                                          style={{
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: 10,
                                            padding: '7px 11px',
                                            borderRadius: 8,
                                            border: opt.selected
                                              ? '1.5px solid #2563A8'
                                              : '1px solid var(--border-subtle)',
                                            background: opt.selected
                                              ? 'rgba(37, 99, 168, 0.08)'
                                              : 'transparent',
                                            opacity: opt.selected ? 1 : 0.68,
                                            fontSize: 12.5,
                                          }}
                                        >
                                          <span
                                            style={{
                                              width: 22,
                                              height: 22,
                                              borderRadius: 6,
                                              display: 'inline-flex',
                                              alignItems: 'center',
                                              justifyContent: 'center',
                                              fontFamily: 'var(--font-mono)',
                                              fontSize: 11.5,
                                              fontWeight: 700,
                                              background: opt.selected
                                                ? '#2563A8'
                                                : 'var(--surface-subtle)',
                                              color: opt.selected
                                                ? '#FFFFFF'
                                                : 'var(--text-secondary)',
                                              flexShrink: 0,
                                            }}
                                          >
                                            {opt.selected ? '✓' : opt.key}
                                          </span>
                                          <span
                                            style={{
                                              flex: 1,
                                              fontWeight: opt.selected ? 700 : 400,
                                            }}
                                          >
                                            {opt.main}
                                          </span>
                                          {opt.selected && (
                                            <span
                                              style={{
                                                fontSize: 11,
                                                fontWeight: 700,
                                                padding: '2px 7px',
                                                borderRadius: 4,
                                                background: '#2563A8',
                                                color: '#FFFFFF',
                                              }}
                                            >
                                              ✓ 已勾选
                                            </span>
                                          )}
                                        </div>
                                      ))
                                    ) : (
                                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                                        本组未勾选任何项
                                      </div>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
