import React from 'react';
import { createPortal } from 'react-dom';
import { useLang } from '../i18n/langCore';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
  LineChart, Line, Area, ComposedChart, ReferenceLine, ScatterChart, Scatter, ZAxis
} from 'recharts';
import {
  AlertTriangle, Copy, Database, HelpCircle, History, Info, Plus, Search, ShieldAlert, ShieldCheck, Target, Trash2, Zap, FileText, Bookmark, FilePlus, Save, FolderOpen, X, ArrowRight, Clock
} from 'lucide-react';
import InsurancePlanPanel from './InsurancePlanPanel';
import ILPConfigPanel from './ILPConfigPanel';
import ClassicPortfoliosModal from './modals/ClassicPortfoliosModal';
import FundCatalogPickerModal from './modals/FundCatalogPickerModal';
import RiskProfilePickerModal from './modals/RiskProfilePickerModal';
import PortfolioXRayPanel from './PortfolioXRayPanel';
import { CLASSIC_PORTFOLIOS, toLabTemplate } from '../data/classicPortfolios';
import {
  GUIDED_CHANNELS,
  GUIDED_MISSIONS,
  computeGuidedEquityCap,
  resolveGuidedTemplate,
} from '../data/guidedAllocationTemplates';
import { evaluateLabAgainstConstraints, extractFisConstraints, WARNING_LABELS } from '../utils/riskConstraints';
import ILPSummaryCard from './ILPSummaryCard';
import ILPImpactPanel from './ILPImpactPanel';
import NumberInputWithCommas from './NumberInput';
import { CombinedCashFlowTooltip } from '../utils/chartHelpers';
import { getCurrencySymbol } from '../utils/currency';

/**
 * StrategyLabView — Nordic Gallery Minimal & Responsive Multi-Screen Edition.
 * Preserves 100% of calculations, props, and data contracts.
 */
// Helper: convert decimal weight map ({ CSPX: 0.42, IB01: 0.58 }) to clean percentage map summing to 100
const toPctWeightMap = (allocations = {}, fallbackAssets = []) => {
  const keys = Array.from(new Set([...(fallbackAssets || []), ...Object.keys(allocations || {})]));
  if (keys.length === 0) return {};
  const out = {};
  let sum = 0;
  let largestKey = keys[0];
  let largestVal = -1;
  keys.forEach((k) => {
    const raw = parseFloat(allocations?.[k]) || 0;
    const pct = Math.round((raw > 1.001 ? raw : raw * 100) * 10) / 10;
    out[k] = pct;
    sum += pct;
    if (pct > largestVal) {
      largestVal = pct;
      largestKey = k;
    }
  });
  const drift = Math.round((100 - sum) * 10) / 10;
  if (Math.abs(drift) > 0 && largestKey) {
    out[largestKey] = Math.round((out[largestKey] + drift) * 10) / 10;
  }
  return out;
};

// 单个组合的「配置卡片」：关键指标 + 权重明细 + 部署按钮。
// 自定义模式展示 1 张（自定义配置），自动优化模式展示 3 张（最大夏普 / 最小波动 / 风险平价）。
const AllocationCard = ({ portfolio, name, color, onDeploy, onApplyToCustom, assetStats }) => {
  const { t, lang } = useLang();
  return (
            <div className="glass-card" style={{ borderTop: `3px solid ${color}`, marginBottom: 0 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', gap: '8px', flexWrap: 'wrap' }}>
                <h3 style={{ margin: 0, color: color, fontSize: '1.2rem' }}>{name}</h3>
                <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                  {onApplyToCustom && (
                    <button
                      type="button"
                      onClick={() => onApplyToCustom(portfolio.allocations)}
                      className="action-btn-secondary"
                      style={{ fontSize: '0.74rem', padding: '5px 10px' }}
                      title={lang === 'en' ? 'Load these weights into Custom mode to edit' : '将该组比例填入自定义权重进行微调'}
                    >
                      {lang === 'en' ? 'Edit Weights' : '微调权重'}
                    </button>
                  )}
                  <button type="button" onClick={() => onDeploy(portfolio.allocations)} className="action-btn-secondary" style={{ fontSize: '0.76rem' }}>
                    {t('lab.deploy')}
                  </button>
                </div>
              </div>
              <div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(4, 1fr)',
                gap: '8px',
                marginBottom: '14px',
                fontSize: '0.74rem',
                color: 'var(--text-secondary)',
                background: 'var(--surface-subtle)',
                border: '1px solid var(--border-subtle)',
                padding: '12px',
                borderRadius: 'var(--card-radius)',
              }}>
                <div style={{ textAlign: 'center' }}>
                  <div>{t('lab.annualReturn')}</div>
                  <div style={{ fontWeight: 700, fontFamily: 'var(--font-mono)', color: 'var(--success)', marginTop: '4px', fontSize: '0.9rem' }}>
                    {((portfolio.expected_return || 0) * 100).toFixed(1)}%
                  </div>
                </div>
                <div style={{ textAlign: 'center' }}>
                  <div>{t('lab.volatility')}</div>
                  <div style={{ fontWeight: 700, fontFamily: 'var(--font-mono)', color: 'var(--warning)', marginTop: '4px', fontSize: '0.9rem' }}>
                    {((portfolio.volatility || 0) * 100).toFixed(1)}%
                  </div>
                </div>
                <div style={{ textAlign: 'center' }}>
                  <div>{t('lab.sharpeRatio')}</div>
                  <div style={{ fontWeight: 700, fontFamily: 'var(--font-mono)', color: 'var(--text-primary)', marginTop: '4px', fontSize: '0.9rem' }}>
                    {portfolio.sharpe_ratio?.toFixed(2)}
                  </div>
                </div>
                <div style={{ textAlign: 'center' }}>
                  <div>{t('lab.divYieldLabel')}</div>
                  <div style={{ fontWeight: 700, fontFamily: 'var(--font-mono)', color: 'var(--info)', marginTop: '4px', fontSize: '0.9rem' }}>
                    {((portfolio.dividend_yield || 0) * 100).toFixed(2)}%
                  </div>
                </div>
              </div>
              <div style={{ background: 'var(--surface-subtle)', border: '1px solid var(--border-subtle)', padding: '12px 14px', borderRadius: 'var(--card-radius)' }}>
                {Object.entries(portfolio.allocations || {}).sort((a,b) => b[1] - a[1]).map(([isin, w]) => {
                  const numW = parseFloat(w) || 0;
                  const pctW = numW > 1.001 ? numW : numW * 100;
                  const labelName = assetStats?.[isin]?.name;
                  return (
                    <div key={isin} style={{ padding: '6px 0', borderBottom: '1px dashed var(--border-subtle)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', fontSize: '0.84rem', fontFamily: 'var(--font-mono)', marginBottom: '4px' }}>
                        <span style={{ color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={labelName || isin}>
                          <strong style={{ color: 'var(--text-primary)' }}>{isin}</strong>
                          {labelName && labelName !== isin ? <span style={{ fontFamily: 'inherit', fontSize: '0.74rem', marginLeft: '6px' }}>{labelName}</span> : null}
                        </span>
                        <span style={{ fontWeight: 700, color: pctW > 0.05 ? color : 'var(--text-muted)', flexShrink: 0 }}>{pctW.toFixed(1)}%</span>
                      </div>
                      <div style={{ height: '4px', borderRadius: '999px', background: 'var(--border-subtle)', overflow: 'hidden' }}>
                        <div style={{ width: `${Math.min(100, Math.max(0, pctW))}%`, height: '100%', background: color, borderRadius: '999px', transition: 'width 0.25s ease' }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
  );
};

// 工具栏里直接展示的快捷模板（其余在「经典组合库」弹窗中）
const QUICK_TEMPLATE_IDS = ['all-weather', 'sixty-forty', 'golden-butterfly'];

const StrategyLabView = ({
  preliminary = false,
  currentUser = null,
  labIsins = [], labInput, setLabInput,
  labData, labLoading, labError,
  labDaysBack, setLabDaysBack,
  labBaseCurrency = 'USD', setLabBaseCurrency,
  stressTestData,
  quantFunds = [],
  labMaxWeight, setLabMaxWeight,
  labMode, setLabMode,
  labCustomWeights = {}, setLabCustomWeights,
  labTab, setLabTab,
  labChartFontSize, setLabChartFontSize,
  labMcSettings: rawLabMcSettings, setLabMcSettings,
  insuranceEnabled, setInsuranceEnabled,
  insurancePlan, setInsurancePlan,
  insuranceAlphaLow, setInsuranceAlphaLow,
  insuranceAlphaHigh, setInsuranceAlphaHigh,
  saveDialogOpen, setSaveDialogOpen,
  scenarioName, setScenarioName,
  scenarioSaving,
  savedScenarios = [],
  activeScenarioId,
  activeScenarioName,
  saveMode = 'new',
  setSaveMode,
  saveTargetId,
  setSaveTargetId,
  openSaveScenarioDialog,
  clearActiveScenario,
  handleNewBlankStrategy,
  handleLoadScenario,
  handleDeleteScenario,
  setShowMcDoc,
  handleAddLabIsin, handleAddMultipleLabIsins, handleRemoveLabIsin,
  handleRunLabAnalysis, handleDeployLabStrategy,
  handleSaveScenario, applyLabTemplate,
  handleGenerateReport,
  labSum, isLabReady,
  ilpEnabled, setIlpEnabled,
  ilpConfig, setIlpConfig,
  onOpenIlpEnrollmentModal,
  onXRayDataChange = null,
  labXRayData = null,
  activeRiskConstraint = null,
  setActiveRiskConstraint = null,
  portfolios = [],
  onCopyPortfolioToLab = null,
  copiedPortfolioBanner = null,
  setCopiedPortfolioBanner = null,
}) => {
  const labMcSettings = rawLabMcSettings || {
    capital: 1000000,
    contribution: 0,
    contribution_start: 1,
    contribution_years: 10,
    withdrawal: 0,
    withdrawal_start: 1,
    withdrawal_end: 30,
    withdrawal_2: 0,
    withdrawal_start_2: 31,
    withdrawal_end_2: 60,
    withdrawal_inflation: false,
    years: 30,
    target: 2000000,
    stress: false,
    inflation: 2.5,
  };
  const { t, lang } = useLang();
  const [showClassicLibrary, setShowClassicLibrary] = React.useState(false);
  const [showFundPicker, setShowFundPicker] = React.useState(false);
  const [showDivDoc, setShowDivDoc] = React.useState(false);
  const [showDdDoc, setShowDdDoc] = React.useState(false);
  const [showSavedListModal, setShowSavedListModal] = React.useState(false);
  const [showPortfolioPicker, setShowPortfolioPicker] = React.useState(false);
  const [showRiskPicker, setShowRiskPicker] = React.useState(false);
  const [showGuidedWizard, setShowGuidedWizard] = React.useState(false);
  const [wizardChannel, setWizardChannel] = React.useState('ucits');
  const [wizardMission, setWizardMission] = React.useState('compound');
  const [wizardYears, setWizardYears] = React.useState(12);
  const [wizardMaxDd, setWizardMaxDd] = React.useState(25);
  const [showHoldOverlay, setShowHoldOverlay] = React.useState(true);

  const guidedCap = React.useMemo(
    () =>
      computeGuidedEquityCap({
        horizonYears: wizardYears,
        maxDrawdownTolerancePct: wizardMaxDd,
        mission: wizardMission,
      }),
    [wizardYears, wizardMaxDd, wizardMission]
  );

  const activePrimaryPortfolio = !labData
    ? null
    : labData.custom_portfolio || labData.all_regime || labData.max_sharpe || labData.min_volatility || null;

  const constraintEval = React.useMemo(
    () =>
      evaluateLabAgainstConstraints({
        constraints: activeRiskConstraint,
        portfolioMetrics: activePrimaryPortfolio,
        diagnostics: labData?.portfolio_diagnostics || null,
        xrayData: labXRayData,
      }),
    [activeRiskConstraint, activePrimaryPortfolio, labData, labXRayData]
  );

  // 套用经典组合：转成实验室模板（美股版）并关闭弹窗；applyLabTemplate 会同时切到自定义权重模式
  // 结果区展示哪些组合：自定义模式 = 自定义配置一列；自动优化模式 = 优化器给出的四个方案（全周期稳健为推荐首列）
  const resultPortfolios = !labData ? [] : labData.custom_portfolio
    ? [{ key: 'custom_portfolio', name: t('lab.customAllocation'), color: 'var(--accent-color)' }]
    : [
        { key: 'all_regime', name: t('lab.allRegime'), color: '#0F766E' },
        { key: 'max_sharpe', name: t('lab.maxSharpe'), color: 'var(--accent-color)' },
        { key: 'min_volatility', name: t('lab.minVolatility'), color: 'var(--info)' },
        { key: 'risk_parity', name: t('lab.riskParity'), color: 'var(--accent-secondary)' },
      ].filter(p => labData[p.key]);

  const handleApplyClassic = (portfolio, variant = 'us') => {
    const tpl = toLabTemplate(portfolio, variant);
    if (!tpl) return;
    applyLabTemplate(tpl.isins, tpl.weights);
    setShowClassicLibrary(false);
  };

  const inputBoxStyle = {
    background: 'var(--surface-card)',
    border: '1px solid var(--border-strong)',
    color: 'var(--text-primary)',
    borderRadius: '4px',
    padding: '6px 8px',
    fontFamily: 'var(--font-mono)',
    fontSize: '0.86rem',
  };

  return (
    <>
      <ClassicPortfoliosModal
        open={showClassicLibrary}
        onClose={() => setShowClassicLibrary(false)}
        onApply={handleApplyClassic}
      />
      <FundCatalogPickerModal
        open={showFundPicker}
        funds={quantFunds}
        existingIds={labIsins}
        onClose={() => setShowFundPicker(false)}
        onConfirm={(ids) => handleAddMultipleLabIsins && handleAddMultipleLabIsins(ids, false)}
      />
      <RiskProfilePickerModal
        open={showRiskPicker}
        currentUser={currentUser}
        onClose={() => setShowRiskPicker(false)}
        onSelect={(profileOrJson) => {
          const parsed = extractFisConstraints(profileOrJson);
          if (parsed && setActiveRiskConstraint) setActiveRiskConstraint(parsed);
        }}
      />
      <div className="strategy-lab-scope" style={{ maxWidth: '1240px' }}>
        <header className="portfolio-hero-header">
          <div className="portfolio-hero-title-group">
            <h1 className="portfolio-hero-title" style={{ marginBottom: '8px' }}>{t('lab.title')}</h1>
            <p style={{ color: 'var(--text-secondary)', margin: 0, fontSize: '0.94rem' }}>{t('lab.subtitle')}</p>
          </div>
          <div className="portfolio-hero-actions">
            <div className="portfolio-hero-actions-row">
              {activeScenarioId != null && (
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    fontSize: '0.78rem',
                    padding: '5px 10px',
                    borderRadius: '4px',
                    background: 'rgba(var(--accent-color-rgb), 0.1)',
                    border: '1px solid var(--accent-color)',
                    color: 'var(--accent-color)',
                    fontWeight: 600,
                    maxWidth: 'min(100%, 360px)',
                    minWidth: 0,
                  }}
                >
                  <span
                    title={activeScenarioName}
                    style={{
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {lang === 'en' ? `Active: ${activeScenarioName}` : `当前方案: ${activeScenarioName}`}
                  </span>
                  {clearActiveScenario && (
                    <button
                      type="button"
                      onClick={clearActiveScenario}
                      aria-label="Detach active scenario"
                      title={lang === 'en' ? 'Detach from active scenario (next save creates new)' : '脱离当前已存方案（下次将另存为新方案）'}
                      style={{ background: 'transparent', border: 'none', color: 'inherit', cursor: 'pointer', padding: 0, display: 'inline-flex', alignItems: 'center', flexShrink: 0 }}
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>
              )}
              <div style={{
                fontFamily: 'var(--font-display)',
                fontWeight: 700,
                fontSize: '1.1rem',
                letterSpacing: '0.12em',
                color: 'var(--accent-color)',
                border: '1px solid var(--border-strong)',
                padding: '4px 10px',
                borderRadius: '4px',
                background: 'var(--surface-card)',
                whiteSpace: 'nowrap',
              }}>
                WONDER <span style={{ fontStyle: 'italic', fontWeight: 500, color: 'var(--accent-secondary)' }}>Atelier</span>
              </div>
            </div>
            <div className="portfolio-hero-actions-row">
              <button
                type="button"
                onClick={() => {
                  if (handleNewBlankStrategy) {
                    if (labIsins.length > 0 && !window.confirm(lang === 'en' ? 'Start a new blank strategy? (Current unsaved assets will be cleared)' : '确认创建全新空白策略？（当前沙盒未保存的标的将被清空）')) return;
                    handleNewBlankStrategy();
                  }
                }}
                className="action-btn-secondary"
                style={{ fontSize: '0.8rem', padding: '6px 12px' }}
                title="清空当前资产并开启全新策略设计"
              >
                <FilePlus size={14} /> {lang === 'en' ? 'New Blank Strategy' : '＋ 新建空白策略'}
              </button>
              <button
                type="button"
                onClick={() => (openSaveScenarioDialog ? openSaveScenarioDialog() : setSaveDialogOpen(true))}
                className="action-btn-secondary"
                style={{ fontSize: '0.8rem', padding: '6px 12px' }}
                title="更新当前已有方案，或另存为全新方案"
              >
                <Save size={14} />{' '}
                {lang === 'en'
                  ? activeScenarioId != null
                    ? 'Update / Save'
                    : 'Save Strategy'
                  : activeScenarioId != null
                  ? '💾 更新 / 保存方案'
                  : '💾 保存当前方案'}
              </button>
              <button
                type="button"
                onClick={() => setShowSavedListModal(true)}
                className="action-btn-secondary"
                style={{ fontSize: '0.8rem', padding: '6px 12px' }}
                title="浏览并加载此前保存的策略方案"
              >
                <FolderOpen size={14} /> {lang === 'en' ? `Saved (${savedScenarios.length})` : `已存方案 (${savedScenarios.length})`}
              </button>
              <button
                type="button"
                onClick={() => setShowRiskPicker(true)}
                className="action-btn-secondary"
                style={{
                  fontSize: '0.8rem',
                  padding: '6px 12px',
                  borderColor: activeRiskConstraint ? 'var(--accent-color)' : undefined,
                  color: activeRiskConstraint ? 'var(--accent-color)' : undefined,
                }}
                title="载入客户三维风险问卷约束，实时核对组合波动、回撤与权益红线"
              >
                <ShieldCheck size={14} /> {activeRiskConstraint ? `风测约束: L${activeRiskConstraint.effective_level}` : '🧭 载入风测约束'}
              </button>
              <button
                type="button"
                onClick={() => handleGenerateReport && handleGenerateReport()}
                disabled={!labData?.monte_carlo}
                className="action-btn-secondary"
                style={{
                  fontSize: '0.8rem',
                  padding: '6px 12px',
                  borderColor: 'var(--accent-secondary)',
                  color: 'var(--accent-secondary)',
                  opacity: !labData?.monte_carlo ? 0.45 : 1,
                  cursor: !labData?.monte_carlo ? 'not-allowed' : 'pointer',
                }}
                title={!labData?.monte_carlo ? '请先执行回测与蒙特卡洛测算，再生成投顾建议书' : '打开投顾建议书工作台（关联客户风险问卷、选择完整版/简报版）'}
              >
                <FileText size={14} /> {lang === 'en' ? 'Generate IPS Report' : '生成投顾建议书'}
              </button>
            </div>
          </div>
        </header>

        {preliminary && <p role="status">{lang === 'en'
          ? 'Preliminary illustration. Confirm cash flows, horizon, platform and assumptions before use.'
          : '初步演示 · 请核实现金流、期限、产品渠道和模拟假设。期末目标为演示参数，可调整。'}</p>}
        {/* ── Asset Sandbox Card ── */}
        <div className="glass-card" style={{ marginBottom: '20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '16px' }}>
            <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '8px', fontSize: '1.25rem' }}>
              <Target size={18} style={{ color: 'var(--accent-color)' }} aria-hidden="true" />
              {t('lab.assetSandbox')}
            </h3>
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="action-btn-secondary"
                onClick={() => setShowGuidedWizard((v) => !v)}
                style={{
                  borderColor: showGuidedWizard ? 'var(--accent-color)' : undefined,
                  color: showGuidedWizard ? 'var(--accent-color)' : undefined,
                  fontSize: '0.78rem',
                  padding: '5px 10px',
                }}
              >
                {showGuidedWizard
                  ? (lang === 'en' ? 'Hide 3-Step Guide' : '收起 30 秒配仓向导 ▲')
                  : (lang === 'en' ? '30s Guided Builder' : '🧭 30 秒三步智能配仓向导')}
              </button>
              {labMode === 'custom' && labIsins.length > 0 && (
                <button type="button" className="action-btn-secondary" onClick={() => applyLabTemplate(labIsins)}>
                  {lang === 'en' ? 'Set equal weights' : '全部等权分配'}
                </button>
              )}
              <div role="group" aria-label={t('lab.modeLabel')} className="lab-segmented">
                <button type="button" aria-pressed={labMode === 'auto'} onClick={() => setLabMode('auto')}>
                  {t('lab.modeAuto')}
                </button>
                <button type="button" aria-pressed={labMode === 'custom'} onClick={() => setLabMode('custom')}>
                  {t('lab.modeCustom')}
                </button>
              </div>
            </div>
          </div>

          {showGuidedWizard && (
            <div
              style={{
                background: 'var(--surface-subtle)',
                border: '1px solid var(--border-strong)',
                borderLeft: '3px solid var(--accent-color)',
                borderRadius: 'var(--card-radius)',
                padding: '14px 16px',
                marginBottom: '16px',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '12px' }}>
                <strong style={{ fontSize: '0.92rem', color: 'var(--accent-color)' }}>
                  {lang === 'en' ? '3-Step Guided Asset Allocation (Framework L1-L3)' : '🧭 三步极简配仓向导（基于基金配置框架 L1–L3）'}
                </strong>
                <span style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', fontFamily: 'var(--font-mono)' }}>
                  {lang === 'en'
                    ? `L1 Equity Cap: ≤ ${guidedCap.recommendedMaxEquityPct}% | Min Defense: ≥ ${guidedCap.recommendedMinDefensePct}%`
                    : `L1 建议权益上限：≤ ${guidedCap.recommendedMaxEquityPct}% ｜ 防御底仓：≥ ${guidedCap.recommendedMinDefensePct}%`}
                </span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px', marginBottom: '12px' }}>
                {/* Step 1: Channel */}
                <div>
                  <div style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                    1. 账户与税务通道
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                    {GUIDED_CHANNELS.map((ch) => (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => setWizardChannel(ch.id)}
                        style={{
                          textAlign: 'left',
                          padding: '6px 10px',
                          borderRadius: '5px',
                          border: `1px solid ${wizardChannel === ch.id ? 'var(--accent-color)' : 'var(--border-subtle)'}`,
                          background: wizardChannel === ch.id ? 'rgba(var(--accent-color-rgb), 0.1)' : 'var(--surface-card)',
                          color: 'var(--text-primary)',
                          fontSize: '0.76rem',
                          cursor: 'pointer',
                        }}
                      >
                        <div style={{ fontWeight: 700 }}>{ch.icon} {ch.label[lang] || ch.label.zh}</div>
                        <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', marginTop: '2px' }}>{ch.desc[lang] || ch.desc.zh}</div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Step 2: Horizon & Max Drawdown */}
                <div>
                  <div style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                    2. 资金使命、期限与回撤耐受
                  </div>
                  <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap', marginBottom: '10px' }}>
                    {GUIDED_MISSIONS.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          setWizardMission(m.id);
                          setWizardYears(m.defaultYears);
                          setWizardMaxDd(m.defaultMaxDdPct);
                        }}
                        className="action-btn-secondary"
                        style={{
                          fontSize: '0.72rem',
                          padding: '4px 8px',
                          borderColor: wizardMission === m.id ? 'var(--accent-color)' : undefined,
                          color: wizardMission === m.id ? 'var(--accent-color)' : undefined,
                          fontWeight: wizardMission === m.id ? 700 : 500,
                        }}
                      >
                        {m.label[lang] || m.label.zh}
                      </button>
                    ))}
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                    <label style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
                      可用年限 (年)
                      <input
                        type="number"
                        min={1}
                        max={40}
                        value={wizardYears}
                        onChange={(e) => setWizardYears(Math.max(1, Number(e.target.value) || 1))}
                        style={{ ...inputBoxStyle, width: '100%', marginTop: '4px' }}
                      />
                    </label>
                    <label style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
                      最大心理回撤 (%)
                      <input
                        type="number"
                        min={5}
                        max={55}
                        value={wizardMaxDd}
                        onChange={(e) => setWizardMaxDd(Math.max(5, Math.min(55, Number(e.target.value) || 20)))}
                        style={{ ...inputBoxStyle, width: '100%', marginTop: '4px' }}
                      />
                    </label>
                  </div>
                </div>

                {/* Step 3: Preview & Apply */}
                {(() => {
                  const previewTpl = resolveGuidedTemplate(wizardChannel, wizardMission, quantFunds);
                  const chMeta = GUIDED_CHANNELS.find((c) => c.id === wizardChannel);
                  return (
                    <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', background: 'var(--surface-card)', border: '1px solid var(--border-subtle)', borderRadius: '6px', padding: '10px 12px' }}>
                      <div>
                        <div style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '4px' }}>
                          3. 匹配推荐骨架
                        </div>
                        <div style={{ fontSize: '0.86rem', fontWeight: 700, color: 'var(--accent-color)', marginBottom: '4px' }}>
                          {previewTpl.title[lang] || previewTpl.title.zh}
                        </div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', lineHeight: 1.45, marginBottom: '8px' }}>
                          {previewTpl.summary[lang] || previewTpl.summary.zh}
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginBottom: '10px' }}>
                          {previewTpl.isins.map((code) => (
                            <span key={code} style={{ fontSize: '0.68rem', fontFamily: 'var(--font-mono)', padding: '2px 6px', borderRadius: '4px', background: 'var(--surface-subtle)', border: '1px solid var(--border-subtle)' }}>
                              {code} {previewTpl.weights[code]}%
                            </span>
                          ))}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="create-btn"
                        style={{ width: '100%', justifyContent: 'center', fontSize: '0.78rem', padding: '7px 12px' }}
                        onClick={() => {
                          if (setLabBaseCurrency && chMeta?.defaultCurrency) setLabBaseCurrency(chMeta.defaultCurrency);
                          if (setIlpEnabled && chMeta) setIlpEnabled(Boolean(chMeta.ilpDefault));
                          setLabMcSettings({
                            ...labMcSettings,
                            years: wizardYears,
                            cma_mode: 'forward_looking',
                            rebalance_mode: 'annual',
                            regime_scenario: 'baseline',
                          });
                          applyLabTemplate(previewTpl.isins, previewTpl.weights);
                          setShowGuidedWizard(false);
                        }}
                      >
                        <Zap size={14} aria-hidden="true" /> {lang === 'en' ? 'Load Skeleton into Sandbox' : '一键载入沙盒并匹配参数'}
                      </button>
                    </div>
                  );
                })()}
              </div>
            </div>
          )}

          {copiedPortfolioBanner && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '10px',
                padding: '9px 12px',
                marginBottom: '14px',
                borderRadius: '6px',
                background: 'rgba(var(--accent-color-rgb), 0.08)',
                border: '1px solid rgba(var(--accent-color-rgb), 0.35)',
                fontSize: '0.8rem',
                color: 'var(--text-primary)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <Copy size={14} style={{ color: 'var(--accent-color)', flexShrink: 0 }} aria-hidden="true" />
                <span>
                  {lang === 'en' ? 'Copied from portfolio ' : '已从实盘组合 '}
                  <strong style={{ color: 'var(--accent-color)' }}>{copiedPortfolioBanner.name}</strong>
                  {lang === 'en'
                    ? ` (${copiedPortfolioBanner.count} funds · ${copiedPortfolioBanner.source === 'target' ? t('lab.copiedTargetWeights') : t('lab.copiedActualWeights')} · ${copiedPortfolioBanner.baseCurrency})`
                    : ` 复制 ${copiedPortfolioBanner.count} 只基金（${copiedPortfolioBanner.source === 'target' ? t('lab.copiedTargetWeights') : t('lab.copiedActualWeights')} · ${copiedPortfolioBanner.baseCurrency}），可直接微调权重或点击「运行优化」`}
                </span>
              </div>
              {setCopiedPortfolioBanner && (
                <button
                  type="button"
                  aria-label="Dismiss copied banner"
                  onClick={() => setCopiedPortfolioBanner(null)}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: 'var(--text-muted)',
                    cursor: 'pointer',
                    padding: '2px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    minBlockSize: 'auto',
                  }}
                >
                  <X size={14} aria-hidden="true" />
                </button>
              )}
            </div>
          )}

          <div className="lab-asset-grid">
            {labIsins.map(isin => {
              const stats = labData?.asset_stats?.[isin];
              return (
                <div
                  key={isin}
                  style={{
                    background: 'var(--surface-subtle)',
                    color: 'var(--text-primary)',
                    border: '1px solid var(--border-subtle)',
                    borderTop: '2px solid var(--accent-color)',
                    padding: '12px 14px',
                    borderRadius: 'var(--card-radius)',
                    fontSize: '0.85rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px',
                    minWidth: 0,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '10px' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span style={{ fontWeight: 700, fontSize: '1.05rem', fontFamily: 'var(--font-mono)', color: 'var(--accent-color)' }}>{isin}</span>
                        {stats?.asset_class && (
                          <span style={{
                            fontSize: '0.66rem',
                            padding: '1px 5px',
                            borderRadius: '3px',
                            background: 'var(--surface-raised)',
                            border: '1px solid var(--border-subtle)',
                            color: 'var(--accent-secondary)',
                            fontWeight: 500,
                            whiteSpace: 'nowrap'
                          }}>
                            {stats.asset_class}
                          </span>
                        )}
                      </div>
                      {stats && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', marginTop: '2px' }}>
                          <span style={{
                            fontSize: '0.7rem',
                            color: 'var(--text-muted)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            maxWidth: '175px',
                          }}>
                            {stats.name}
                          </span>
                          {stats.sample_confidence && (() => {
                            const conf = stats.sample_confidence;
                            const badgeColor = conf === 'high' ? 'var(--success)' : conf === 'medium' ? '#B45309' : 'var(--danger)';
                            const badgeDot = conf === 'high' ? '🟢' : conf === 'medium' ? '🟡' : '🔴';
                            const histPct = stats.effective_history_weight != null ? Math.round(stats.effective_history_weight * 100) : null;
                            return (
                              <span
                                title={`样本置信度：${stats.sample_confidence_label || conf}${histPct != null ? ` · 历史权重 ${histPct}% / 跨周期先验 ${100 - histPct}%` : ''}`}
                                style={{
                                  fontSize: '0.62rem',
                                  padding: '1px 5px',
                                  borderRadius: '3px',
                                  border: `1px solid ${badgeColor}`,
                                  color: badgeColor,
                                  whiteSpace: 'nowrap',
                                  fontWeight: 600,
                                }}
                              >
                                {badgeDot} {stats.sample_confidence_label || conf}
                              </span>
                            );
                          })()}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      aria-label={`Remove ${isin}`}
                      onClick={() => handleRemoveLabIsin(isin)}
                      className="action-icon"
                      style={{ background: 'transparent', border: 'none', padding: '2px', minBlockSize: '24px', minInlineSize: '24px' }}
                    >
                      <Trash2 size={15} aria-hidden="true" />
                    </button>
                  </div>

                  {stats && (
                    <div style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: '0.74rem',
                      fontFamily: 'var(--font-mono)',
                      color: 'var(--text-primary)',
                      borderTop: '1px solid var(--border-subtle)',
                      paddingTop: '6px',
                      marginTop: '2px',
                    }}>
                      <div style={{ display: 'flex', flexDirection: 'column' }} title={stats.raw_return !== undefined ? `校准后预期: ${(stats.expected_return * 100).toFixed(1)}% (回测原始样本: ${(stats.raw_return * 100).toFixed(1)}%)` : undefined}>
                        <span style={{ fontSize: '0.62rem', color: 'var(--text-muted)' }}>Mean</span>
                        <span style={{ color: stats.expected_return >= 0 ? 'var(--success)' : 'var(--danger)', fontWeight: 600 }}>
                          {(stats.expected_return * 100).toFixed(1)}%
                        </span>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', textAlign: 'center' }}>
                        <span style={{ fontSize: '0.62rem', color: 'var(--text-muted)' }}>Std Dev</span>
                        <span>{(stats.volatility * 100).toFixed(1)}%</span>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', textAlign: 'right' }}>
                        <span style={{ fontSize: '0.62rem', color: 'var(--text-muted)' }}>Div Yield</span>
                        <span style={{ color: 'var(--info)', fontWeight: 600 }}>
                          {stats.dividend_yield !== undefined ? (stats.dividend_yield * 100).toFixed(1) + '%' : '-'}
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Weight input — 自动优化模式下直接展示优化权重汇总；运行前显示提示 */}
                  {labMode === 'auto' ? (
                    labData?.max_sharpe?.allocations && labData.max_sharpe.allocations[isin] !== undefined ? (
                      <div style={{
                        marginTop: 'auto',
                        borderTop: '1px solid var(--border-subtle)',
                        paddingTop: '8px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '3px',
                        fontFamily: 'var(--font-mono)',
                      }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.76rem' }}>
                          <span style={{ color: '#0F766E', fontFamily: 'inherit', fontWeight: 700 }}>
                            {labData.all_regime ? (lang === 'en' ? 'All-Regime ★' : '全周期推荐 ★') : t('lab.maxSharpe')}
                          </span>
                          <span style={{ fontWeight: 700, color: '#0F766E' }}>
                            {(((labData.all_regime?.allocations?.[isin] ?? labData.max_sharpe.allocations[isin] ?? 0) * 100)).toFixed(1)}%
                          </span>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                          <span>{lang === 'en' ? 'Sharpe' : '夏普'} {(((labData.max_sharpe?.allocations?.[isin] || 0) * 100)).toFixed(1)}%</span>
                          <span>{lang === 'en' ? 'MinVol' : '低波'} {(((labData.min_volatility?.allocations?.[isin] || 0) * 100)).toFixed(1)}%</span>
                          <span>{lang === 'en' ? 'RP' : '平价'} {(((labData.risk_parity?.allocations?.[isin] || 0) * 100)).toFixed(1)}%</span>
                        </div>
                      </div>
                    ) : (
                      <div style={{
                        marginTop: 'auto',
                        borderTop: '1px solid var(--border-subtle)',
                        paddingTop: '8px',
                        fontSize: '0.72rem',
                        color: 'var(--text-muted)',
                        fontStyle: 'italic',
                      }}>
                        {t('lab.autoWeightByOptimizer')}
                      </div>
                    )
                  ) : (
                  <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '6px',
                    marginTop: 'auto',
                    borderTop: '1px solid var(--border-subtle)',
                    paddingTop: '8px',
                  }}>
                    <span style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>Weight</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <input
                        type="number"
                        min="0" max="100" step="0.01"
                        placeholder="0"
                        value={labCustomWeights[isin] !== undefined ? labCustomWeights[isin] : ''}
                        onChange={e => setLabCustomWeights({ ...labCustomWeights, [isin]: e.target.value })}
                        style={{
                          ...inputBoxStyle,
                          width: '68px',
                          textAlign: 'right',
                        }}
                      />
                      <span style={{ fontSize: '0.8rem', fontFamily: 'var(--font-mono)', color: 'var(--text-secondary)' }}>%</span>
                    </div>
                  </div>
                  )}
                </div>
              );
            })}
          </div>

          <div style={{ display: 'flex', gap: '12px', marginBottom: '16px', flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', fontWeight: 600 }}>{t('lab.template')}:</span>
              {QUICK_TEMPLATE_IDS.map((id) => {
                const p = CLASSIC_PORTFOLIOS.find((x) => x.id === id);
                return (
                  <button key={id} type="button" onClick={() => handleApplyClassic(p)}
                    className="action-btn-secondary" style={{ fontSize: '0.76rem', padding: '4px 10px' }}>
                    {p.name[lang]}
                  </button>
                );
              })}
              <button type="button" onClick={() => setShowClassicLibrary(true)}
                className="action-btn-secondary" style={{ fontSize: '0.76rem', padding: '4px 10px', borderStyle: 'dashed' }}>
                {t('lab.classicMore')}
              </button>
              {onCopyPortfolioToLab && portfolios.length > 0 && (
                <div style={{ position: 'relative' }}>
                  <button
                    type="button"
                    onClick={() => setShowPortfolioPicker((v) => !v)}
                    className="action-btn-secondary"
                    style={{
                      fontSize: '0.76rem',
                      padding: '4px 10px',
                      borderColor: 'var(--accent-color)',
                      color: 'var(--accent-color)',
                    }}
                  >
                    <Copy size={13} aria-hidden="true" /> {t('lab.importFromPortfolio')}
                  </button>
                  {showPortfolioPicker && (
                    <div
                      style={{
                        position: 'absolute',
                        top: 'calc(100% + 6px)',
                        left: 0,
                        zIndex: 120,
                        minWidth: '240px',
                        maxWidth: '320px',
                        maxHeight: '280px',
                        overflowY: 'auto',
                        background: 'var(--surface-elevated)',
                        border: '1px solid var(--border-strong)',
                        borderRadius: 'var(--card-radius)',
                        boxShadow: 'var(--card-shadow)',
                        padding: '6px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '2px',
                      }}
                    >
                      {portfolios.map((pf) => (
                        <button
                          key={pf.id}
                          type="button"
                          onClick={() => {
                            setShowPortfolioPicker(false);
                            onCopyPortfolioToLab({ portfolioId: pf.id, portfolio: pf });
                          }}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '8px',
                            padding: '8px 10px',
                            background: 'transparent',
                            border: 'none',
                            borderRadius: '4px',
                            color: 'var(--text-primary)',
                            cursor: 'pointer',
                            textAlign: 'left',
                            fontSize: '0.82rem',
                            minBlockSize: 'auto',
                          }}
                        >
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 600 }}>
                            {pf.name}
                          </span>
                          <span style={{ fontSize: '0.7rem', fontFamily: 'var(--font-mono)', color: 'var(--text-muted)', flexShrink: 0 }}>
                            {pf.base_currency || 'USD'}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '14px', marginLeft: 'auto', flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', fontWeight: 600 }}>{t('lab.cmaMode')}:</span>
                <select
                  value={labMcSettings.cma_mode || 'forward_looking'}
                  onChange={e => setLabMcSettings({ ...labMcSettings, cma_mode: e.target.value })}
                  className="atelier-select"
                  style={{ width: 'auto', padding: '4px 10px', fontSize: '0.8rem' }}
                  title="预测收益率校准模型"
                >
                  <option value="forward_looking">{t('lab.cmaForwardLooking')}</option>
                  <option value="shrunk">{t('lab.cmaShrunk')}</option>
                  <option value="ltcma">{t('lab.cmaLtcma')}</option>
                  <option value="raw">{t('lab.cmaRaw')}</option>
                </select>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', fontWeight: 600 }}>{t('lab.backtestPeriod')}:</span>
                <select
                  value={labDaysBack}
                  onChange={e => setLabDaysBack(parseInt(e.target.value))}
                  className="atelier-select"
                  style={{ width: 'auto', padding: '4px 10px', fontSize: '0.8rem' }}
                >
                  <option value={1825}>{t('lab.years') === 'Years' ? '5 Years' : '5年'}</option>
                  <option value={3650}>{t('lab.years') === 'Years' ? '10 Years' : '10年'}</option>
                  <option value={5475}>{t('lab.years') === 'Years' ? '15 Years' : '15年'}</option>
                </select>
              </div>
              {setLabBaseCurrency && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', fontWeight: 600 }}>{lang === 'en' ? 'Base Ccy' : '基准币种'}:</span>
                  <select
                    value={labBaseCurrency}
                    onChange={e => setLabBaseCurrency(e.target.value)}
                    className="atelier-select"
                    style={{ width: 'auto', padding: '4px 10px', fontSize: '0.8rem' }}
                  >
                    <option value="USD">USD</option>
                    <option value="HKD">HKD</option>
                    <option value="CNY">CNY</option>
                  </select>
                </div>
              )}
            </div>
            {labMode === 'auto' && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }} title={t('lab.autoHint')}>
                <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', fontWeight: 600 }}>{t('lab.maxWeight')}:</span>
                <select
                  value={labMaxWeight}
                  onChange={e => setLabMaxWeight(parseFloat(e.target.value))}
                  className="atelier-select"
                  style={{ width: 'auto', padding: '4px 10px', fontSize: '0.8rem' }}
                >
                  {[0.2, 0.25, 0.3, 0.35, 0.4, 0.5].map(v => (
                    <option key={v} value={v}>{Math.round(v * 100)}%</option>
                  ))}
                  <option value={1}>{t('lab.maxWeightNone')}</option>
                </select>
              </div>
            )}
            {labMode === 'auto' && labIsins.length >= 2 && !isLabReady && (
              <span role="alert" style={{color:'var(--danger)'}}>{lang === 'en' ? 'Add more funds or raise the weight limit.' : '单只上限合计不足 100%，请增加基金或调整上限。'}</span>
            )}
            {labMode === 'custom' && labSum > 0 && (
              <div style={{
                fontSize: '0.78rem',
                fontFamily: 'var(--font-mono)',
                fontWeight: 600,
                padding: '4px 10px',
                borderRadius: '4px',
                background: isLabReady ? 'var(--success-bg)' : 'var(--warning-bg)',
                color: isLabReady ? 'var(--success)' : 'var(--warning)',
                border: `1px solid ${isLabReady ? 'var(--success)' : 'var(--warning)'}`,
              }}>
                {t('lab.totalWeight')}: {Number(labSum.toFixed(2))}%{isLabReady ? ' ✓' : ` (${t('lab.mustBe100')})`}
              </div>
            )}
          </div>

          <form onSubmit={handleAddLabIsin} style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            <input
              value={labInput}
              onChange={e => setLabInput(e.target.value)}
              placeholder={t('lab.isinPlaceholder')}
              className="atelier-input"
              style={{ flex: '1 1 200px', maxWidth: '320px' }}
            />
            <button
              type="submit"
              className="action-btn-secondary"
              disabled={labLoading}
            >
              <Plus size={16} aria-hidden="true" /> {t('lab.addAsset')}
            </button>
            <button
              type="button"
              onClick={() => setShowFundPicker(true)}
              className="action-btn-secondary"
              style={{ borderColor: 'var(--accent-color)', color: 'var(--accent-color)' }}
              disabled={labLoading}
            >
              <Database size={15} aria-hidden="true" /> {lang === 'en' ? `Pick from ${quantFunds.length} Funds` : `从 ${quantFunds.length} 只基金库选基`}
            </button>
            <button
              type="button"
              onClick={handleRunLabAnalysis}
              className="create-btn"
              style={{
                opacity: isLabReady ? 1 : 0.45,
                cursor: isLabReady ? 'pointer' : 'not-allowed',
              }}
              disabled={labLoading || !isLabReady}
            >
              {labLoading ? `${t('lab.analyzing')} ${Math.round(labDaysBack/365)}...` : <><Zap size={16} aria-hidden="true" /> {t('lab.runOptimization')}</>}
            </button>
          </form>

          {(labMcSettings.cma_mode || 'forward_looking') === 'raw' && (
            <div style={{
              color: '#92400E',
              background: '#FEF3C7',
              border: '1px solid #F59E0B',
              borderLeft: '3px solid #D97706',
              padding: '10px 14px',
              borderRadius: 'var(--card-radius)',
              marginTop: '12px',
              fontSize: '0.8rem',
            }}>
              <strong>⚠️ 后视镜偏差警示（纯过去历史线性外推）：</strong>
              您当前关闭了跨周期先验校准与幸存者偏差折扣。若过去 5 年恰逢单边加息或美股科技强周期，模型会严重低估中长期国债降息保护并高估次新成长 ETF 的未来均值收益。建议切回「跨周期宏观估值与久期校准」。
            </div>
          )}

          {labData?.stale && <strong role="alert" style={{color:'var(--warning)'}}>参数已改变，下方为上次结果。请重新测算。</strong>}
          {labError && (
            <div style={{
              color: 'var(--danger)',
              background: 'var(--danger-bg)',
              border: '1px solid var(--danger)',
              padding: '10px 14px',
              borderRadius: 'var(--card-radius)',
              marginTop: '14px',
              fontSize: '0.85rem',
            }}>
              {labError}
            </div>
          )}

          {labData && labData.data_warnings && labData.data_warnings.length > 0 && (
            <div style={{
              color: 'var(--warning)',
              background: 'var(--warning-bg)',
              border: '1px solid var(--border-strong)',
              borderLeft: '3px solid var(--warning)',
              padding: '14px 16px',
              borderRadius: 'var(--card-radius)',
              marginTop: '14px',
              fontSize: '0.84rem',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px', fontWeight: 700 }}>
                <AlertTriangle size={17} aria-hidden="true" />
                {t('lab.dataWarnings')}
              </div>
              <ul style={{ margin: 0, paddingLeft: '20px', lineHeight: 1.6, color: 'var(--text-secondary)' }}>
                {labData.data_warnings.map((msg, idx) => (
                  <li key={idx}>{msg}</li>
                ))}
              </ul>
            </div>
          )}

          {activeRiskConstraint && (
            <div
              style={{
                marginTop: '14px',
                padding: '14px 16px',
                borderRadius: 'var(--card-radius)',
                background:
                  constraintEval.overall === 'breach'
                    ? 'var(--danger-bg)'
                    : constraintEval.overall === 'warn'
                    ? 'var(--warning-bg)'
                    : 'rgba(var(--accent-color-rgb), 0.06)',
                border: `1px solid ${
                  constraintEval.overall === 'breach'
                    ? 'var(--danger)'
                    : constraintEval.overall === 'warn'
                    ? 'var(--warning)'
                    : 'var(--accent-color)'
                }`,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <ShieldCheck size={17} style={{ color: 'var(--accent-color)' }} />
                  <strong style={{ fontSize: '0.9rem', color: 'var(--text-primary)' }}>
                    客户风测红线对照：{activeRiskConstraint.respondent_name}（L{activeRiskConstraint.effective_level} · {activeRiskConstraint.ips_b3_tier}
                    {activeRiskConstraint.archetype ? ` · ${activeRiskConstraint.archetype}` : ''}）
                  </strong>
                  <span style={{ fontSize: '0.74rem', fontFamily: 'var(--font-mono)', color: 'var(--text-muted)' }}>
                    波动 {activeRiskConstraint.target_vol_min_pct}–{activeRiskConstraint.target_vol_max_pct}% ｜ 回撤预算 -{activeRiskConstraint.max_drawdown_budget_pct}% (失眠线 -{activeRiskConstraint.insomnia_drawdown_pct}%) ｜ 权益上限 ≤{activeRiskConstraint.max_equity_pct}%
                  </span>
                </div>
                {setActiveRiskConstraint && (
                  <button
                    type="button"
                    onClick={() => setActiveRiskConstraint(null)}
                    className="action-btn-secondary"
                    style={{ fontSize: '0.74rem', padding: '3px 9px' }}
                  >
                    <X size={12} /> 清除约束
                  </button>
                )}
              </div>

              {constraintEval.checks.length > 0 ? (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
                  {constraintEval.checks.map((chk) => {
                    const icon = chk.status === 'pass' ? '🟢' : chk.status === 'warn' ? '🟡' : '🔴';
                    const color = chk.status === 'pass' ? 'var(--success)' : chk.status === 'warn' ? 'var(--warning)' : 'var(--danger)';
                    return (
                      <div
                        key={chk.key}
                        style={{
                          padding: '6px 10px',
                          borderRadius: 6,
                          background: 'var(--surface-card)',
                          border: `1px solid ${color}`,
                          fontSize: '0.78rem',
                        }}
                      >
                        <span>{icon} </span>
                        <strong>{chk.label}：</strong>
                        <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, color }}>{chk.actualText}</span>
                        <span style={{ color: 'var(--text-muted)', marginLeft: 6 }}>(红线 {chk.limitText})</span>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div style={{ marginTop: 8, fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                  已载入客户约束参数，点击上方「开始回测优化」后将自动比对实测年化波动率、最大回撤与穿透权益占比。
                </div>
              )}

              {activeRiskConstraint.warnings?.length > 0 && (
                <div style={{ marginTop: 8, fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                  行为预警提示：{activeRiskConstraint.warnings.map((w) => WARNING_LABELS[w] || w).join('、')}
                </div>
              )}
            </div>
          )}
        </div>

        {/* ── Phase 2: Results Tabs + One-Click Create Portfolio ── */}
        {labData && (() => {
          const primaryAlloc =
            (labData.custom_portfolio || labData.max_sharpe || labData.min_volatility)?.allocations || null;
          return (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', marginBottom: '16px' }}>
              <div style={{
                display: 'inline-flex',
                gap: '4px',
                background: 'var(--surface-inset)',
                border: '1px solid var(--border-subtle)',
                padding: '4px',
                borderRadius: 'var(--card-radius)',
              }}>
                <button
                  type="button"
                  onClick={() => setLabTab('optimization')}
                  className={`sidebar-mode-btn ${labTab === 'optimization' ? 'active' : ''}`}
                  style={{ padding: '7px 18px' }}
                >
                  <Search size={14} aria-hidden="true" /> {t('lab.tabOptimization')}
                </button>
                <button
                  type="button"
                  onClick={() => setLabTab('backtest')}
                  className={`sidebar-mode-btn ${labTab === 'backtest' ? 'active' : ''}`}
                  style={{ padding: '7px 18px' }}
                >
                  <History size={14} aria-hidden="true" /> {t('lab.tabBacktest')}
                </button>
              </div>

              {primaryAlloc && handleDeployLabStrategy && (
                <button
                  type="button"
                  onClick={() => handleDeployLabStrategy(primaryAlloc)}
                  className="create-btn"
                  style={{ padding: '8px 16px', fontSize: '0.84rem' }}
                >
                  <Plus size={15} aria-hidden="true" />
                  {lang === 'en' ? 'Create Portfolio' : '一键创建组合'}
                </button>
              )}
            </div>
          );
        })()}

        {/* ── Portfolio Comparison Table ─────────────────────────────────── */}
        {labData && (
          <div className="glass-card" style={{ marginBottom: '20px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginBottom: '16px' }}>
              <h3 style={{ margin: 0, fontSize: '1.2rem' }}>{t('lab.portfolioComparison')}</h3>
              <span style={{
                fontSize: '0.72rem',
                fontFamily: 'var(--font-mono)',
                color: 'var(--text-secondary)',
                background: 'var(--surface-subtle)',
                border: '1px solid var(--border-subtle)',
                padding: '2px 10px',
                borderRadius: '4px',
              }}>
                {labData.sample_window?.start_date
                  ? `${labData.sample_window.start_date} ~ ${labData.sample_window.end_date} · `
                  : ''}
                {labData.data_points} {t('lab.tradingDays')}
              </span>
              {labData.mc_target_label && (
                <span style={{
                  fontSize: '0.72rem',
                  color: 'var(--accent-color)',
                  background: 'rgba(var(--accent-color-rgb), 0.08)',
                  border: '1px solid var(--border-subtle)',
                  padding: '2px 10px',
                  borderRadius: '4px',
                  marginLeft: 'auto',
                }}>
                  {labData.custom_portfolio ? t('lab.mcActiveOn') : t('lab.mcActiveOnMaxSharpe')}
                </span>
              )}
            </div>
            <div className="table-container">
              <table>
                <thead>
                  <tr>
                    <th>{t('lab.metric')}</th>
                    {resultPortfolios.map(p => (
                      <th key={p.key} style={{ color: p.color, textAlign: 'center' }}>{p.name}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {[
                    { label: t('lab.annualReturn'), key: 'expected_return', fmt: v => v != null ? (v*100).toFixed(2)+'%' : '–', col: 'var(--success)' },
                    { label: t('lab.volatility'),    key: 'volatility',      fmt: v => v != null ? (v*100).toFixed(2)+'%' : '–', col: 'var(--danger)' },
                    { label: t('lab.sharpeRatio'),   key: 'sharpe_ratio',    fmt: v => v != null ? v.toFixed(3) : '–',            col: 'var(--text-primary)' },
                  ].map(row => (
                    <tr key={row.label}>
                      <td style={{ color: 'var(--text-secondary)' }}>{row.label}</td>
                      {resultPortfolios.map(p => (
                        <td key={p.key} style={{ textAlign: 'center', fontWeight: 700, fontFamily: 'var(--font-mono)', color: row.col }}>
                          {row.fmt(labData[p.key][row.key])}
                        </td>
                      ))}
                    </tr>
                  ))}
                  {(() => {
                    if (!labData.monte_carlo || !Array.isArray(labData.monte_carlo.chart) || labData.monte_carlo.chart.length === 0) return null;
                    const last = labData.monte_carlo.chart.slice(-1)[0];
                    if (!last || last.p50 == null) return null;
                    const srColor = labData.monte_carlo.success_rate > 0.8 ? 'var(--success)' : labData.monte_carlo.success_rate > 0.5 ? 'var(--warning)' : 'var(--danger)';

                    return (
                      <>
                        <tr>
                          <td style={{ color: 'var(--text-secondary)', background: 'var(--surface-subtle)' }}>{t('lab.mcMedian')} ({labMcSettings.years}yr)</td>
                          {resultPortfolios.map(p => (
                            <td key={p.key} style={{ textAlign: 'center', fontWeight: 700, fontFamily: 'var(--font-mono)', color: 'var(--accent-color)', background: 'var(--surface-subtle)' }}>
                              {p.key === labData.mc_target_label ? `$${(last.p50/1000).toFixed(0)}K` : '–'}
                            </td>
                          ))}
                        </tr>
                        {labData.monte_carlo.success_rate !== null && labData.monte_carlo.success_rate !== undefined && (
                          <tr>
                            <td style={{ color: 'var(--text-secondary)', background: 'var(--surface-subtle)' }}>{t('lab.successRate')}</td>
                            {resultPortfolios.map(p => (
                              <td key={p.key} style={{ textAlign: 'center', fontWeight: 700, fontFamily: 'var(--font-mono)', color: srColor, background: 'var(--surface-subtle)' }}>
                                {p.key === labData.mc_target_label ? `${(labData.monte_carlo.success_rate*100).toFixed(1)}%` : '–'}
                              </td>
                            ))}
                          </tr>
                        )}
                      </>
                    );
                  })()}
                  {(() => {
                    const assetKeys = labData.valid_assets || labIsins || [];
                    if (assetKeys.length === 0 || resultPortfolios.length === 0) return null;
                    return (
                      <>
                        <tr>
                          <td
                            colSpan={resultPortfolios.length + 1}
                            style={{
                              fontSize: '0.72rem',
                              fontWeight: 700,
                              color: 'var(--accent-color)',
                              background: 'rgba(var(--accent-color-rgb), 0.06)',
                              letterSpacing: '0.04em',
                            }}
                          >
                            {lang === 'en' ? 'Allocation Weights' : '组合配置比例 (%)'}
                          </td>
                        </tr>
                        {assetKeys.map((isin) => {
                          const assetName = labData.asset_stats?.[isin]?.name;
                          return (
                            <tr key={`alloc-${isin}`}>
                              <td style={{ color: 'var(--text-secondary)' }} title={assetName || isin}>
                                <strong style={{ color: 'var(--text-primary)', fontFamily: 'var(--font-mono)' }}>{isin}</strong>
                                {assetName && assetName !== isin ? (
                                  <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginLeft: '6px' }}>
                                    {assetName.length > 22 ? `${assetName.slice(0, 22)}…` : assetName}
                                  </span>
                                ) : null}
                              </td>
                              {resultPortfolios.map((p) => {
                                const rawW = Number(labData[p.key]?.allocations?.[isin] || 0);
                                const pctW = rawW > 1.001 ? rawW : rawW * 100;
                                return (
                                  <td
                                    key={p.key}
                                    style={{
                                      textAlign: 'center',
                                      fontFamily: 'var(--font-mono)',
                                      fontWeight: pctW > 0.05 ? 700 : 400,
                                      color: pctW > 0.05 ? p.color : 'var(--text-muted)',
                                    }}
                                  >
                                    {pctW.toFixed(1)}%
                                  </td>
                                );
                              })}
                            </tr>
                          );
                        })}
                        <tr>
                          <td style={{ color: 'var(--text-muted)', fontSize: '0.74rem' }}>
                            {lang === 'en' ? 'Quick Action' : '快捷操作'}
                          </td>
                          {resultPortfolios.map((p) => {
                            const alloc = labData[p.key]?.allocations;
                            return (
                              <td key={`act-${p.key}`} style={{ textAlign: 'center' }}>
                                <div style={{ display: 'inline-flex', gap: '6px', flexWrap: 'wrap', justifyContent: 'center' }}>
                                  {applyLabTemplate && alloc && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        applyLabTemplate(
                                          labData.valid_assets || Object.keys(alloc),
                                          toPctWeightMap(alloc, labData.valid_assets)
                                        )
                                      }
                                      className="action-btn-secondary"
                                      style={{ fontSize: '0.7rem', padding: '3px 8px' }}
                                    >
                                      {lang === 'en' ? 'Edit Weights' : '填入自定义'}
                                    </button>
                                  )}
                                  {handleDeployLabStrategy && alloc && (
                                    <button
                                      type="button"
                                      onClick={() => handleDeployLabStrategy(alloc)}
                                      className="action-btn-secondary"
                                      style={{ fontSize: '0.7rem', padding: '3px 8px', borderColor: p.color, color: p.color }}
                                    >
                                      {lang === 'en' ? 'Deploy' : '部署建仓'}
                                    </button>
                                  )}
                                </div>
                              </td>
                            );
                          })}
                        </tr>
                      </>
                    );
                  })()}
                </tbody>
              </table>
            </div>

            {/* Optimizer Cross-Cycle & Rate Regime Diagnostics */}
            {labData.optimizer_diagnostics && (
              <div style={{
                marginTop: '14px',
                padding: '12px 14px',
                borderRadius: '6px',
                background: 'rgba(15, 118, 110, 0.06)',
                border: '1px solid rgba(15, 118, 110, 0.25)',
                borderLeft: '3px solid #0F766E',
                fontSize: '0.78rem',
                color: 'var(--text-secondary)',
                lineHeight: 1.55,
              }}>
                <div style={{ fontWeight: 700, color: '#0F766E', marginBottom: '4px' }}>
                  🧭 优化器周期诊断与权重解释：{labData.optimizer_diagnostics.rate_regime_note}
                </div>
                {Array.isArray(labData.optimizer_diagnostics.weight_rationale) && labData.optimizer_diagnostics.weight_rationale.length > 0 && (
                  <ul style={{ margin: '4px 0 0 18px', padding: 0 }}>
                    {labData.optimizer_diagnostics.weight_rationale.map((line, i) => (
                      <li key={i}>{line}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {/* Portfolio Quantitative Diagnostics Strip */}
            {labData.portfolio_diagnostics && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '10px', marginTop: '14px' }}>
                {[
                  { k: lang === 'en' ? 'Historical Max DD' : '历史最大回撤', v: `${(labData.portfolio_diagnostics.max_drawdown * 100).toFixed(2)}%`, c: 'var(--danger)' },
                  { k: 'Sortino', v: labData.portfolio_diagnostics.sortino_ratio?.toFixed(2), c: 'var(--text-primary)' },
                  { k: 'Calmar', v: labData.portfolio_diagnostics.calmar_ratio?.toFixed(2), c: 'var(--text-primary)' },
                  {
                    k: lang === 'en' ? 'Weighted Fee (ER)' : '加权年费率 (ER)',
                    v: labData.portfolio_diagnostics.weighted_fee_pct != null ? `${labData.portfolio_diagnostics.weighted_fee_pct.toFixed(2)}%` : '—',
                    c: 'var(--info)',
                  },
                ].map((d) => (
                  <div key={d.k} style={{ background: 'var(--surface-subtle)', border: '1px solid var(--border-subtle)', borderRadius: '6px', padding: '10px 12px', textAlign: 'center' }}>
                    <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>{d.k}</div>
                    <div style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, fontSize: '0.95rem', color: d.c, marginTop: '4px' }}>{d.v}</div>
                  </div>
                ))}
              </div>
            )}

            {/* Efficient Frontier & Historical Stress-Test Replay */}
            {((labData.efficient_frontier && labData.efficient_frontier.length >= 3) || (stressTestData?.scenarios && stressTestData.scenarios.some((s) => s.available))) && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '16px', marginTop: '16px' }}>
                {labData.efficient_frontier && labData.efficient_frontier.length >= 3 && (() => {
                  const frontierData = labData.efficient_frontier.map((p, idx) => ({
                    pointLabel: lang === 'en' ? `Frontier #${idx + 1}` : `有效前沿组合 #${idx + 1}`,
                    volPct: Number((p.vol * 100).toFixed(2)),
                    retPct: Number((p.ret * 100).toFixed(2)),
                    sharpe: p.sharpe,
                    allocations: p.allocations || null,
                    isKeyPortfolio: false,
                  }));
                  const keyPortfolioData = resultPortfolios.map((p) => ({
                    pointLabel: p.name,
                    volPct: Number(((labData[p.key]?.volatility || 0) * 100).toFixed(2)),
                    retPct: Number(((labData[p.key]?.expected_return || 0) * 100).toFixed(2)),
                    sharpe: labData[p.key]?.sharpe_ratio,
                    allocations: labData[p.key]?.allocations || null,
                    isKeyPortfolio: true,
                    color: p.color,
                  }));

                  const handleFrontierPointClick = (entry) => {
                    const pt = entry?.payload || entry;
                    if (!pt?.allocations || !applyLabTemplate) return;
                    const assetsOrder = labData.valid_assets || Object.keys(pt.allocations);
                    applyLabTemplate(assetsOrder, toPctWeightMap(pt.allocations, assetsOrder));
                  };

                  const renderFrontierTooltip = ({ active, payload }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    // Prefer named key portfolio point if both overlap at same coordinate
                    const preferred = payload.find((item) => item?.payload?.isKeyPortfolio) || payload[0];
                    const pt = preferred?.payload;
                    if (!pt) return null;
                    const allocEntries = Object.entries(pt.allocations || {})
                      .map(([isin, rawW]) => [isin, Number(rawW) > 1.001 ? Number(rawW) : Number(rawW) * 100])
                      .filter(([, pct]) => pct >= 0.05)
                      .sort((a, b) => b[1] - a[1]);

                    return (
                      <div style={{
                        background: 'var(--tooltip-bg, var(--surface-card))',
                        border: '1px solid var(--tooltip-border, var(--border-strong))',
                        color: 'var(--tooltip-text, var(--text-primary))',
                        borderRadius: '8px',
                        padding: '10px 12px',
                        fontSize: '0.76rem',
                        boxShadow: '0 8px 24px rgba(0, 0, 0, 0.18)',
                        minWidth: '220px',
                        maxWidth: '300px',
                      }}>
                        <div style={{ fontWeight: 700, fontSize: '0.82rem', color: pt.isKeyPortfolio ? (pt.color || 'var(--info)') : 'var(--accent-color)', marginBottom: '4px' }}>
                          {pt.pointLabel}
                        </div>
                        <div style={{ display: 'flex', gap: '10px', fontFamily: 'var(--font-mono)', fontSize: '0.72rem', color: 'var(--text-secondary)', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '6px', marginBottom: '6px' }}>
                          <span>{lang === 'en' ? 'Ret' : '收益'} <strong style={{ color: 'var(--success)' }}>{Number(pt.retPct).toFixed(2)}%</strong></span>
                          <span>{lang === 'en' ? 'Vol' : '波动'} <strong style={{ color: 'var(--warning)' }}>{Number(pt.volPct).toFixed(2)}%</strong></span>
                          {pt.sharpe != null && (
                            <span>SR <strong style={{ color: 'var(--text-primary)' }}>{Number(pt.sharpe).toFixed(2)}</strong></span>
                          )}
                        </div>
                        {allocEntries.length > 0 ? (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                            {allocEntries.map(([isin, pct]) => {
                              const nm = labData.asset_stats?.[isin]?.name;
                              return (
                                <div key={isin} style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', fontFamily: 'var(--font-mono)', fontSize: '0.72rem' }}>
                                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                      <strong>{isin}</strong>
                                      {nm && nm !== isin ? (
                                        <span style={{ fontFamily: 'var(--font-sans)', fontSize: '0.68rem', color: 'var(--text-muted)', marginLeft: '5px' }}>
                                          {nm.length > 16 ? `${nm.slice(0, 16)}…` : nm}
                                        </span>
                                      ) : null}
                                    </span>
                                    <span style={{ fontWeight: 700, color: 'var(--text-primary)', flexShrink: 0 }}>{pct.toFixed(1)}%</span>
                                  </div>
                                  <div style={{ height: '3px', borderRadius: '999px', background: 'var(--border-subtle)', overflow: 'hidden' }}>
                                    <div style={{ width: `${Math.min(100, pct)}%`, height: '100%', background: pt.isKeyPortfolio ? (pt.color || 'var(--info)') : 'var(--accent-color)' }} />
                                  </div>
                                </div>
                              );
                            })}
                            {applyLabTemplate && (
                              <div style={{ marginTop: '4px', fontSize: '0.66rem', color: 'var(--accent-color)', textAlign: 'right' }}>
                                {lang === 'en' ? 'Click point to edit these weights' : '点击圆点填入自定义权重微调'}
                              </div>
                            )}
                          </div>
                        ) : (
                          <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                            {lang === 'en' ? 'No allocation breakdown' : '暂无配置权重明细'}
                          </div>
                        )}
                      </div>
                    );
                  };

                  return (
                  <div style={{ background: 'var(--surface-subtle)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--card-radius)', padding: '14px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: '6px', marginBottom: '8px' }}>
                      <div style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
                        {lang === 'en' ? 'Efficient Frontier (Vol vs Return)' : '有效前沿（年化波动率 vs 预期收益）'}
                      </div>
                      <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                        {lang === 'en' ? 'Hover point for weights · Click to apply' : '悬停查看组合比例 · 点击可一键微调'}
                      </span>
                    </div>
                    <ResponsiveContainer width="100%" height={240}>
                      <ScatterChart margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                        <XAxis type="number" dataKey="volPct" name="Vol" unit="%" tick={{ fontSize: 10 }} />
                        <YAxis type="number" dataKey="retPct" name="Return" unit="%" tick={{ fontSize: 10 }} />
                        <ZAxis range={[50, 50]} />
                        <Tooltip cursor={{ strokeDasharray: '3 3' }} content={renderFrontierTooltip} />
                        <Scatter
                          name={lang === 'en' ? 'Frontier' : '有效前沿'}
                          data={frontierData}
                          fill="var(--accent-color)"
                          line={{ stroke: 'var(--accent-color)', strokeWidth: 2 }}
                          style={{ cursor: applyLabTemplate ? 'pointer' : 'default' }}
                          onClick={handleFrontierPointClick}
                        />
                        <Scatter
                          name={lang === 'en' ? 'Key Portfolios' : '核心方案'}
                          data={keyPortfolioData}
                          fill="var(--info)"
                          style={{ cursor: applyLabTemplate ? 'pointer' : 'default' }}
                          onClick={handleFrontierPointClick}
                        />
                      </ScatterChart>
                    </ResponsiveContainer>
                  </div>
                  );
                })()}

                {stressTestData?.scenarios && stressTestData.scenarios.some((s) => s.available) && (
                  <div style={{ background: 'var(--surface-subtle)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--card-radius)', padding: '14px' }}>
                    <div style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <ShieldAlert size={14} style={{ color: 'var(--warning)' }} />
                      {lang === 'en' ? 'Historical Stress-Test Replay' : '历史极端压力测试回放'}
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      {stressTestData.scenarios.filter((s) => s.available).map((s) => (
                        <div key={s.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 10px', borderRadius: '6px', background: 'var(--surface-card)', border: '1px solid var(--border-subtle)', fontSize: '0.78rem' }}>
                          <div>
                            <div style={{ fontWeight: 600 }}>{lang === 'en' ? s.label_en : s.label}</div>
                            <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>{s.start} → {s.end} (覆盖 {s.coverage_weight}%)</div>
                          </div>
                          <div style={{ textAlign: 'right', fontFamily: 'var(--font-mono)' }}>
                            <div style={{ fontWeight: 700, color: (s.total_return_pct || 0) >= 0 ? 'var(--success)' : 'var(--danger)' }}>
                              {s.total_return_pct >= 0 ? '+' : ''}{s.total_return_pct}%
                            </div>
                            <div style={{ fontSize: '0.68rem', color: 'var(--danger)' }}>MaxDD {s.max_drawdown_pct}%</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ── Backtest Tab ── */}
        {labTab === 'backtest' && labData && (
          <div className="glass-card" style={{ marginBottom: '20px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px', marginBottom: '24px' }}>
              <div>
                <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '8px', fontSize: '1.35rem' }}>
                  <History size={22} style={{ color: 'var(--accent-color)' }} aria-hidden="true" />
                  {t('lab.historicalPerf')}
                </h3>
                <p style={{ fontSize: '0.88rem', color: 'var(--text-secondary)', margin: '6px 0 0' }}>
                  {t('lab.historicalPerfSub')} {labData.data_points} {t('lab.tradingDays')}.
                </p>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ display: 'flex', background: 'var(--surface-subtle)', borderRadius: '6px', overflow: 'hidden', border: '1px solid var(--border-subtle)' }}>
                  <button type="button" onClick={() => setLabChartFontSize(p => Math.max(10, p - 2))} style={{ padding: '4px 10px', background: 'transparent', border: 'none', color: 'var(--text-primary)', cursor: 'pointer', borderRight: '1px solid var(--border-subtle)' }}>A-</button>
                  <div style={{ padding: '4px 10px', fontSize: '0.8rem', fontFamily: 'var(--font-mono)', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center' }}>{labChartFontSize}px</div>
                  <button type="button" onClick={() => setLabChartFontSize(p => Math.min(24, p + 2))} style={{ padding: '4px 10px', background: 'transparent', border: 'none', color: 'var(--text-primary)', cursor: 'pointer', borderLeft: '1px solid var(--border-subtle)' }}>A+</button>
                </div>
              </div>
            </div>

            {(() => {
              const combinedChartData = labData.benchmark_history ? labData.benchmark_history.map((b, i) => ({
                date: b.date,
                benchmark: b.value,
                all_regime: labData.all_regime?.backtest?.[i]?.value || null,
                max_sharpe: labData.max_sharpe?.backtest?.[i]?.value || null,
                min_volatility: labData.min_volatility?.backtest?.[i]?.value || null,
                risk_parity: labData.risk_parity?.backtest?.[i]?.value || null,
                custom: labData.custom_portfolio?.backtest?.[i]?.value || null
              })) : [];

              if (combinedChartData.length === 0) {
                return (
                  <div style={{
                    height: 380, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                    color: 'var(--text-muted)', background: 'var(--surface-subtle)', borderRadius: 'var(--card-radius)',
                    border: '1px dashed var(--border-subtle)', padding: '20px', textAlign: 'center',
                  }}>
                    <Info size={32} style={{ marginBottom: '10px', opacity: 0.6 }} aria-hidden="true" />
                    <p style={{ margin: 0, fontWeight: 600, color: 'var(--text-primary)' }}>Insufficient Historical Data for Chart</p>
                    <p style={{ margin: '5px 0 0', fontSize: '0.82rem' }}>Assets in this portfolio do not have enough overlapping price history to synthesize a backtest.</p>
                  </div>
                );
              }

              const lines = [
                <Line key="bench" type="monotone" dataKey="benchmark" stroke="var(--text-muted)" strokeWidth={1.25} strokeDasharray="3 3" dot={false} name="Benchmark (SPY)" />
              ];

              if (labData.all_regime?.backtest) {
                lines.push(<Line key="ar" type="monotone" dataKey="all_regime" stroke="#0F766E" strokeWidth={2.25} dot={false} name={lang === 'en' ? 'All-Regime Robust' : '全周期稳健'} />);
              }
              if (labData.max_sharpe?.backtest) {
                lines.push(<Line key="ms" type="monotone" dataKey="max_sharpe" stroke="#1E4D3B" strokeWidth={2} dot={false} name="Max Sharpe" />);
              }
              if (labData.min_volatility?.backtest) {
                lines.push(<Line key="mv" type="monotone" dataKey="min_volatility" stroke="#28547A" strokeWidth={2} dot={false} name="Min Volatility" />);
              }
              if (labData.risk_parity?.backtest) {
                lines.push(<Line key="rp" type="monotone" dataKey="risk_parity" stroke="#9A6F38" strokeWidth={2} dot={false} name="Risk Parity" />);
              }
              if (labData.custom_portfolio?.backtest) {
                lines.push(<Line key="cp" type="monotone" dataKey="custom" stroke="#8C3B32" strokeWidth={2.75} dot={false} name="Custom Portfolio" />);
              }

              return (
                <ResponsiveContainer width="100%" height={420}>
                  <LineChart data={combinedChartData} margin={{ top: 10, right: 20, left: 10, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                    <XAxis dataKey="date" hide type="category" allowDuplicatedCategory={false} />
                    <YAxis stroke="var(--border-subtle)" tick={{ fontSize: labChartFontSize, fill: 'var(--chart-axis)', fontFamily: 'var(--font-mono)' }} domain={['auto', 'auto']} tickFormatter={v => '$' + (v/1000).toFixed(0) + 'k'} />
                    <Tooltip
                      labelFormatter={v => v}
                      formatter={(v, name) => ['$' + Math.round(v).toLocaleString(), name]}
                      contentStyle={{ background: 'var(--tooltip-bg)', border: '1px solid var(--tooltip-border)', color: 'var(--tooltip-text)', borderRadius: '6px', fontSize: `${labChartFontSize}px` }}
                    />
                    <Legend wrapperStyle={{ fontSize: `${labChartFontSize}px`, paddingBottom: '10px' }} verticalAlign="top" height={Math.max(42, labChartFontSize * 2 + 10)} />
                    {lines}
                  </LineChart>
                </ResponsiveContainer>
              );
            })()}

            <div style={{ display: 'flex', gap: '15px', marginTop: '20px', borderTop: '1px solid var(--border-subtle)', paddingTop: '20px', flexWrap: 'wrap' }}>
              {resultPortfolios.map(p => {
                const bt = labData[p.key]?.backtest;
                if (!bt || bt.length === 0) return null;
                const end = bt[bt.length-1].value;
                const totalRet = (end/10000 - 1) * 100;
                return (
                  <div key={p.key} style={{ flex: 1, minWidth: '180px', padding: '14px 16px', borderRadius: 'var(--card-radius)', background: 'var(--surface-subtle)', border: '1px solid var(--border-subtle)' }}>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>{p.name}</div>
                    <div style={{ fontSize: '1.35rem', fontWeight: 700, fontFamily: 'var(--font-mono)', color: p.color }}>{totalRet > 0 ? '+' : ''}{totalRet.toFixed(1)}%</div>
                    <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>Total Return</div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ── Optimization Tab (Custom Allocation + Correlation Matrix) ── */}
        {labTab === 'optimization' && labData && (
          <div className="lab-two-col">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              {resultPortfolios.map(p => (
                <AllocationCard key={p.key} portfolio={labData[p.key]} name={p.name} color={p.color} assetStats={labData?.asset_stats}
                  onApplyToCustom={applyLabTemplate ? (alloc) => applyLabTemplate(labData.valid_assets || Object.keys(alloc), toPctWeightMap(alloc, labData.valid_assets)) : undefined}
                  onDeploy={handleDeployLabStrategy} />
              ))}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              {labData.correlation_matrix && labData.valid_assets && (
                <div className="glass-card" style={{ marginBottom: 0, overflowX: 'auto' }}>
                  <h3 style={{ marginTop: 0, marginBottom: '15px', fontSize: '1.2rem' }}>Correlation Matrix</h3>
                  <div style={{
                    display: 'grid',
                    gridTemplateColumns: `minmax(65px, 80px) repeat(${labData.valid_assets.length}, minmax(42px, 1fr))`,
                    gap: '3px',
                    fontSize: '0.72rem',
                    fontFamily: 'var(--font-mono)',
                  }}>
                    <div />
                    {labData.valid_assets.map(a => (
                      <div key={a} style={{ textAlign: 'center', color: 'var(--text-secondary)', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis' }}>{a}</div>
                    ))}
                    {labData.valid_assets.map(a1 => (
                      <React.Fragment key={a1}>
                        <div style={{ color: 'var(--text-secondary)', fontWeight: 600, textAlign: 'right', paddingRight: '6px', alignSelf: 'center', overflow: 'hidden', textOverflow: 'ellipsis' }}>{a1}</div>
                        {labData.valid_assets.map(a2 => {
                          const val = labData.correlation_matrix.find(c => (c.asset1 === a1 && c.asset2 === a2) || (c.asset1 === a2 && c.asset2 === a1))?.value || 0;
                          const alpha = Math.max(0.06, Math.abs(val) * 0.35);
                          return (
                            <div
                              key={a2}
                              style={{
                                background: `rgba(var(--accent-color-rgb), ${alpha})`,
                                border: '1px solid var(--border-subtle)',
                                color: 'var(--text-primary)',
                                aspectRatio: '1/1',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                borderRadius: '3px',
                                fontWeight: 600,
                              }}
                            >
                              {val.toFixed(1)}
                            </div>
                          );
                        })}
                      </React.Fragment>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── 晨星组合透视（X-Ray） ── */}
        {labData && (() => {
          const activeAllocs =
            (labData.custom_portfolio || labData.max_sharpe || labData.min_volatility)?.allocations || {};
          const holdings = Object.entries(activeAllocs)
            .filter(([, w]) => Number(w) > 0)
            .map(([isin, weight]) => ({ isin, weight: Number(weight) }));
          return (
            <PortfolioXRayPanel
              currentUser={currentUser}
              holdings={holdings}
              quantFunds={quantFunds}
              totalNav={Number(labMcSettings?.capital) || 0}
              currency={labBaseCurrency}
              currencySymbol={getCurrencySymbol(labBaseCurrency)}
              portfolioName={activeScenarioName || (lang === 'en' ? 'Strategy Lab Portfolio' : '策略实验室组合方案')}
              title={lang === 'en' ? 'Morningstar Portfolio X-Ray' : '晨星组合透视 · Portfolio X-Ray v2'}
              onXRayDataChange={onXRayDataChange}
            />
          );
        })()}

        {/* ── Monte Carlo Projection Full-Width Module ── */}
        {labData && labData.monte_carlo && (
          <div className="glass-card" style={{ marginTop: '20px', display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px', marginBottom: '20px' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <h3 style={{ marginTop: 0, marginBottom: '4px', fontSize: '1.35rem' }}>{labMcSettings.years}{t('lab.mcProjection')}</h3>
                  <button
                    type="button"
                    aria-label="View Monte Carlo Documentation"
                    onClick={() => setShowMcDoc(true)}
                    style={{
                      background: 'var(--surface-subtle)',
                      border: '1px solid var(--border-subtle)',
                      color: 'var(--accent-color)',
                      borderRadius: '50%',
                      width: '24px', height: '24px', minBlockSize: '24px', minInlineSize: '24px',
                      display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
                    }}
                    title="View Documentation"
                  >
                    <HelpCircle size={14} aria-hidden="true" />
                  </button>
                </div>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', margin: 0 }}>
                  {labData.custom_portfolio
                    ? `多资产 Cholesky 蒙特卡洛（1,000 条对偶降方差路径 · 含均值回归与样本年限收缩）· 应用于：自定义配置`
                    : `多资产 Cholesky 蒙特卡洛（1,000 条对偶降方差路径 · 含均值回归与样本年限收缩）· 应用于：最大夏普组合`}
                  {labData.monte_carlo.stressed_volatility && (
                    <span style={{ color: 'var(--danger)', fontWeight: 600, marginLeft: '6px' }}>(压力波动率放大模式已启用)</span>
                  )}
                </p>
              </div>
            </div>

            {/* Simulation Control Panels Container */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '18px', marginBottom: '20px' }}>
              {/* Block 1: 波动资产假设 (Portfolio Assumptions) */}
              <div style={{ background: 'var(--surface-subtle)', padding: '18px', borderRadius: 'var(--card-radius)', border: '1px solid var(--border-subtle)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px', marginBottom: '16px' }}>
                  <h3 style={{ margin: 0, fontSize: '1.05rem', color: 'var(--accent-color)' }}>
                    01 / 波动投资组合配置 (Portfolio Cash Flows)
                  </h3>
                  {Array.isArray(labData?.monte_carlo?.chart) && labData.monte_carlo.chart.length > 0 && (
                    <div style={{ display: 'flex', gap: '18px', flexWrap: 'wrap' }}>
                      {[
                        { label: '乐观 (90th)', key: 'p90', color: 'var(--success)' },
                        { label: '中性 (50th)', key: 'p50', color: 'var(--accent-color)' },
                        { label: '悲观 (10th)', key: 'p10', color: 'var(--danger)' }
                      ].map(s => {
                        const mcChart = labData.monte_carlo.chart;
                        const lastVal = mcChart[mcChart.length - 1]?.[s.key] ?? 0;
                        const cagr = (Math.pow(lastVal / (parseFloat(labMcSettings.capital) || 1), 1 / (parseFloat(labMcSettings.years) || 1)) - 1) * 100;
                        const rawIrr = labData.monte_carlo.irr?.[s.key];
                        const irrVal = rawIrr !== undefined && rawIrr !== null && !isNaN(rawIrr) ? rawIrr * 100 : undefined;

                        return (
                          <div key={s.key} style={{ textAlign: 'right', fontFamily: 'var(--font-mono)' }}>
                            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontFamily: 'var(--font-sans)' }}>{s.label}</div>
                            <div style={{ fontSize: '0.92rem', fontWeight: 700, color: cagr <= -99.9 ? 'var(--danger)' : s.color }}>
                              {cagr <= -99.9 ? (
                                <>{t('lab.depleted')} <span style={{ fontSize: '0.62rem', color: 'var(--text-muted)', fontWeight: 400 }}>{t('lab.depletedSub')}</span></>
                              ) : (
                                <>{cagr > 0 ? '+' : ''}{cagr.toFixed(2)}% <span style={{ fontSize: '0.62rem', color: 'var(--text-muted)', fontWeight: 400 }}>CAGR</span></>
                              )}
                              {irrVal !== undefined && (
                                <div style={{ fontSize: '0.76rem', fontWeight: 600, marginTop: '1px', color: 'var(--text-secondary)' }}>
                                  {irrVal > 0 ? '+' : ''}{irrVal.toFixed(2)}% <span style={{ fontSize: '0.62rem', color: 'var(--text-muted)', fontWeight: 400 }}>IRR</span>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="mc-cashflow-inputs">
                  {/* Initial Capital */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <span style={{ fontSize: '0.76rem', fontWeight: 600, color: ilpEnabled ? 'var(--accent-color)' : 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                      Initial Capital ($)
                      {ilpEnabled && <span style={{ fontSize: '0.65rem', color: 'var(--accent-secondary)' }}>= 整付保费</span>}
                    </span>
                    <NumberInputWithCommas
                      value={labMcSettings.capital}
                      onChange={v => setLabMcSettings({ ...labMcSettings, capital: v })}
                      style={{
                        ...inputBoxStyle,
                        width: '100%',
                        borderColor: ilpEnabled ? 'var(--accent-color)' : 'var(--border-strong)',
                      }}
                    />
                  </div>

                  {/* Annual Add */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <span style={{ fontSize: '0.76rem', fontWeight: 600, color: ilpEnabled ? 'var(--warning)' : 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                      Annual Add ($) | Yr Start-End
                      {ilpEnabled && <span style={{ fontSize: '0.65rem', color: 'var(--warning)' }}>已锁定 = 0</span>}
                    </span>
                    <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                      <NumberInputWithCommas
                        value={ilpEnabled ? 0 : labMcSettings.contribution}
                        onChange={v => !ilpEnabled && setLabMcSettings({ ...labMcSettings, contribution: v })}
                        style={{
                          ...inputBoxStyle,
                          flex: 1,
                          minWidth: '80px',
                          opacity: ilpEnabled ? 0.5 : 1,
                          cursor: ilpEnabled ? 'not-allowed' : 'text',
                        }}
                      />
                      <input
                        type="number"
                        value={labMcSettings.contribution_start}
                        onChange={e => !ilpEnabled && setLabMcSettings({ ...labMcSettings, contribution_start: e.target.value })}
                        disabled={ilpEnabled}
                        style={{ ...inputBoxStyle, width: '52px', opacity: ilpEnabled ? 0.5 : 1 }}
                        title="Start Year"
                      />
                      <span style={{ color: 'var(--text-muted)' }}>–</span>
                      <input
                        type="number"
                        value={labMcSettings.contribution_years}
                        onChange={e => !ilpEnabled && setLabMcSettings({ ...labMcSettings, contribution_years: e.target.value })}
                        disabled={ilpEnabled}
                        style={{ ...inputBoxStyle, width: '52px', opacity: ilpEnabled ? 0.5 : 1 }}
                        title="End Year"
                      />
                    </div>
                    {ilpEnabled && (
                      <span style={{ fontSize: '0.65rem', color: 'var(--warning)' }}>
                        ILP 为整付保费产品，无后续追加
                      </span>
                    )}
                  </div>

                  {/* Annual Draw */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <span style={{ fontSize: '0.76rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Annual Draw ($) | Yr Start-End</span>
                    <div style={{ display: 'flex', gap: '6px', alignItems: 'center', marginBottom: '4px' }}>
                      <NumberInputWithCommas
                        value={labMcSettings.withdrawal}
                        onChange={v => setLabMcSettings({ ...labMcSettings, withdrawal: v })}
                        style={{ ...inputBoxStyle, flex: 1, minWidth: '80px' }}
                      />
                      <input type="number" value={labMcSettings.withdrawal_start} onChange={e => setLabMcSettings({ ...labMcSettings, withdrawal_start: e.target.value })} style={{ ...inputBoxStyle, width: '52px' }} title="Start Year" />
                      <span style={{ color: 'var(--text-muted)' }}>–</span>
                      <input type="number" value={labMcSettings.withdrawal_end} onChange={e => setLabMcSettings({ ...labMcSettings, withdrawal_end: e.target.value })} style={{ ...inputBoxStyle, width: '52px' }} title="End Year" />
                    </div>
                    <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                      <NumberInputWithCommas
                        value={labMcSettings.withdrawal_2 || 0}
                        onChange={v => setLabMcSettings({ ...labMcSettings, withdrawal_2: v })}
                        style={{ ...inputBoxStyle, flex: 1, minWidth: '80px' }}
                      />
                      <input type="number" value={labMcSettings.withdrawal_start_2 || 1} onChange={e => setLabMcSettings({ ...labMcSettings, withdrawal_start_2: e.target.value })} style={{ ...inputBoxStyle, width: '52px' }} title="Start Year (Stage 2)" />
                      <span style={{ color: 'var(--text-muted)' }}>–</span>
                      <input type="number" value={labMcSettings.withdrawal_end_2 || 100} onChange={e => setLabMcSettings({ ...labMcSettings, withdrawal_end_2: e.target.value })} style={{ ...inputBoxStyle, width: '52px' }} title="End Year (Stage 2)" />
                    </div>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', fontSize: '0.74rem', color: labMcSettings.withdrawal_inflation ? 'var(--accent-color)' : 'var(--text-secondary)', marginTop: '2px' }}>
                      <input
                        type="checkbox"
                        checked={labMcSettings.withdrawal_inflation}
                        onChange={e => setLabMcSettings({ ...labMcSettings, withdrawal_inflation: e.target.checked })}
                        style={{ accentColor: 'var(--accent-color)' }}
                      />
                      随通胀调整 (Adjust w/ Inflation)
                    </label>
                  </div>

                  {/* Years */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <span style={{ fontSize: '0.76rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Simulation Years</span>
                    <input
                      type="number"
                      value={labMcSettings.years}
                      onChange={e => setLabMcSettings({ ...labMcSettings, years: e.target.value })}
                      style={{ ...inputBoxStyle, width: '90px' }}
                    />
                  </div>
                </div>

                {/* ILP 投连险 Toggle */}
                <div style={{ marginTop: '16px', paddingTop: '14px', borderTop: '1px solid var(--border-subtle)' }}>
                  <div
                    style={{
                      display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px',
                      cursor: 'pointer', padding: '10px 14px', borderRadius: 'var(--card-radius)',
                      background: ilpEnabled ? 'rgba(var(--accent-color-rgb), 0.08)' : 'var(--surface-card)',
                      border: `1px solid ${ilpEnabled ? 'var(--accent-color)' : 'var(--border-subtle)'}`,
                      transition: '0.2s',
                    }}
                    onClick={() => setIlpEnabled(!ilpEnabled)}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <span style={{ fontWeight: 700, color: ilpEnabled ? 'var(--accent-color)' : 'var(--text-primary)' }}>
                        通过投连险（ILP）实现本组合
                      </span>
                      <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                        费用自动从回报中扣减，叠加奖赏收益
                      </span>
                    </div>
                    <div style={{
                      width: '40px', height: '22px', borderRadius: '11px',
                      background: ilpEnabled ? 'var(--accent-color)' : 'var(--border-strong)',
                      position: 'relative', transition: 'background 0.2s', flexShrink: 0,
                    }}>
                      <div style={{
                        width: '18px', height: '18px', borderRadius: '50%', background: '#fff',
                        position: 'absolute', top: '2px', left: ilpEnabled ? '20px' : '2px',
                        transition: 'left 0.2s',
                      }} />
                    </div>
                  </div>

                  {ilpEnabled && (
                    <ILPConfigPanel
                      ilpConfig={ilpConfig}
                      onConfigChange={setIlpConfig}
                      onOpenEnrollmentModal={onOpenIlpEnrollmentModal}
                      initialCapital={parseFloat(labMcSettings.capital) || 0}
                    />
                  )}
                </div>
              </div>

              {/* Block 2: 稳健保险配置 */}
              <div style={{ background: 'var(--surface-subtle)', padding: '18px', borderRadius: 'var(--card-radius)', border: '1px solid var(--border-subtle)' }}>
                <h3 style={{ margin: '0 0 12px 0', fontSize: '1.05rem', color: 'var(--accent-secondary)' }}>
                  02 / 稳健保险产品配置 (Insurance Plan Integration)
                </h3>
                <InsurancePlanPanel
                  enabled={insuranceEnabled}
                  onToggle={() => setInsuranceEnabled(!insuranceEnabled)}
                  insurancePlan={insurancePlan}
                  onPlanLoaded={(plan) => setInsurancePlan(plan)}
                  alphaLow={insuranceAlphaLow}
                  alphaHigh={insuranceAlphaHigh}
                  onAlphaChange={(low, high) => {
                    setInsuranceAlphaLow(low);
                    setInsuranceAlphaHigh(high);
                  }}
                />
              </div>

              {/* Block 3 & 4: Combined Cash Flow & Dividend Lifecycle */}
              {(() => {
                const maxYears = parseInt(labMcSettings.years) || 40;
                const initialCapital = parseFloat(labMcSettings.capital) || 0;
                const cfData = [];
                cfData.push({
                  name: 'Yr 0',
                  portOutflow: initialCapital > 0 ? -initialCapital : 0,
                  insOutflow: 0,
                  portInflow: 0,
                  insInflow: 0,
                });
                for (let y = 1; y <= maxYears; y++) {
                  let portAdd = 0, portDraw = 0, insPrem = 0, insDraw = 0;
                  if (y >= parseInt(labMcSettings.contribution_start) && y <= parseInt(labMcSettings.contribution_years)) portAdd = parseFloat(labMcSettings.contribution || 0);
                  if (y >= parseInt(labMcSettings.withdrawal_start) && y <= parseInt(labMcSettings.withdrawal_end)) {
                    portDraw = parseFloat(labMcSettings.withdrawal || 0);
                    if (labMcSettings.withdrawal_inflation) {
                      portDraw = portDraw * Math.pow(1 + (parseFloat(labMcSettings.inflation) || 0) / 100, y - 1);
                    }
                  }

                  if (insuranceEnabled && insurancePlan && insurancePlan.years && y <= insurancePlan.years.length) {
                    const py = insurancePlan.years[y-1];
                    insPrem = py.premium || 0;
                    insDraw = py.withdrawal || 0;
                  }

                  cfData.push({
                    name: `Yr ${y}`,
                    portOutflow: portAdd > 0 ? -portAdd : 0,
                    insOutflow: insPrem > 0 ? -insPrem : 0,
                    portInflow: portDraw > 0 ? portDraw : 0,
                    insInflow: insDraw > 0 ? insDraw : 0,
                  });
                }

                const divData = [];
                let cumTotalDiv = 0;
                let breakevenYear = null;
                let firstYearDiv = 0;
                let lastYearDiv = 0;
                let maxDivYears = 0;
                const targetWithdrawal = parseFloat(labMcSettings.withdrawal) || 0;

                const contribPerYear = parseFloat(labMcSettings.contribution) || 0;
                const contribStart   = parseInt(labMcSettings.contribution_start) || 1;
                const contribEnd     = parseInt(labMcSettings.contribution_years) || 0;
                const numContribYears = contribEnd >= contribStart ? contribEnd - contribStart + 1 : 0;
                const totalContributions = contribPerYear * numContribYears;
                const totalCapitalInvested = initialCapital + totalContributions;

                if (labData?.monte_carlo?.chart) {
                  labData.monte_carlo.chart.forEach((d, i) => {
                    if (i === 0) return;
                    maxDivYears = i;
                    const divOff = d.div_offset || 0;
                    const divRe = d.div_reinvested || 0;
                    const divGen = divOff + divRe;

                    if (i === 1) firstYearDiv = divGen;
                    lastYearDiv = divGen;

                    cumTotalDiv += divGen;

                    if (breakevenYear === null && totalCapitalInvested > 0 && cumTotalDiv >= totalCapitalInvested) {
                      breakevenYear = d.year;
                    }

                    divData.push({
                      name: `Yr ${d.year}`,
                      divOffset: divOff,
                      divReinvested: divRe,
                      cumReinvestedValue: cumTotalDiv,
                      cumReinvestedPct: totalCapitalInvested > 0 ? (cumTotalDiv / totalCapitalInvested) * 100 : 0,
                      yoc: totalCapitalInvested > 0 ? (divGen / totalCapitalInvested) * 100 : 0
                    });
                  });
                }

                const yocFinal = totalCapitalInvested > 0 ? (lastYearDiv / totalCapitalInvested) * 100 : 0;
                const incomeReplacement = targetWithdrawal > 0 ? (lastYearDiv / targetWithdrawal) * 100 : 0;
                const dgr = (firstYearDiv > 0 && maxDivYears > 1) ? (Math.pow(lastYearDiv / firstYearDiv, 1 / (maxDivYears - 1)) - 1) * 100 : 0;
                const breakevenText = breakevenYear ? `第 ${breakevenYear} 年` : `> ${maxDivYears} 年`;

                return (
                  <>
                    <div style={{ background: 'var(--surface-subtle)', padding: '18px', borderRadius: 'var(--card-radius)', border: '1px solid var(--border-subtle)' }}>
                      <h3 style={{ margin: '0 0 15px 0', fontSize: '1.05rem', color: 'var(--info)' }}>
                        03 / 综合现金流预览 (Combined Cash Flow to Pocket)
                      </h3>
                      <div style={{ height: 220, width: '100%' }}>
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={cfData}>
                            <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                            <XAxis dataKey="name" stroke="var(--border-subtle)" tick={{ fill: 'var(--chart-axis)', fontSize: 11, fontFamily: 'var(--font-mono)' }} />
                            <YAxis stroke="var(--border-subtle)" tick={{ fill: 'var(--chart-axis)', fontSize: 11, fontFamily: 'var(--font-mono)' }} tickFormatter={(v) => '$' + v/1000 + 'k'} />
                            <Tooltip content={<CombinedCashFlowTooltip />} />
                            <Legend wrapperStyle={{ fontSize: '0.8rem' }} />
                            <Bar dataKey="portInflow" stackId="a" fill="#1E4D3B" name="组合流入 (Portfolio Draw)" />
                            <Bar dataKey="insInflow" stackId="a" fill="#28547A" name="保险流入 (Insurance Draw)" />
                            <Bar dataKey="portOutflow" stackId="a" fill="#8C3B32" name="组合定投 (Portfolio Contrib)" />
                            <Bar dataKey="insOutflow" stackId="a" fill="#9A6F38" name="保险保费 (Insurance Premium)" />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </div>

                    {divData.length > 0 && (
                      <div style={{ background: 'var(--surface-subtle)', padding: '18px', borderRadius: 'var(--card-radius)', border: '1px solid var(--border-subtle)' }}>
                        <h3 style={{ margin: '0 0 15px 0', fontSize: '1.05rem', color: 'var(--accent-color)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                          04 / 内生分红与复投追踪 (Dividend Lifecycle)
                          <button
                            type="button"
                            aria-label="Toggle Dividend Lifecycle Documentation"
                            onClick={() => setShowDivDoc(!showDivDoc)}
                            style={{ background: 'none', border: 'none', color: 'var(--accent-secondary)', cursor: 'pointer', padding: 0, display: 'flex', minBlockSize: 'auto', minInlineSize: 'auto' }}
                            title="什么是累计复投差额比？"
                          >
                            <HelpCircle size={16} aria-hidden="true" />
                          </button>
                        </h3>

                        {showDivDoc && (
                          <div style={{
                            background: 'var(--surface-card)',
                            border: '1px solid var(--border-strong)',
                            borderLeft: '3px solid var(--info)',
                            padding: '12px 16px',
                            borderRadius: 'var(--card-radius)',
                            marginBottom: '15px',
                            fontSize: '0.84rem',
                            color: 'var(--text-secondary)',
                            lineHeight: 1.65,
                          }}>
                            <strong style={{ color: 'var(--text-primary)' }}>财务指标与内生分红追踪指南</strong><br />
                            <ul style={{ margin: '8px 0 0 20px', padding: 0 }}>
                              <li style={{ marginBottom: '4px' }}><strong style={{ color: 'var(--accent-color)' }}>期末成本收益率 (YOC)</strong>: 模拟期末当年的总分红金额，占最初投入总本金的比例。</li>
                              <li style={{ marginBottom: '4px' }}><strong style={{ color: 'var(--info)' }}>分红复合增长率 (DGR)</strong>: 模拟周期内，每年分红金额的年化复合增长率。</li>
                              <li style={{ marginBottom: '4px' }}><strong style={{ color: 'var(--accent-secondary)' }}>期末目标支出覆盖率</strong>: 期末当年的总分红除以您设定的年度提款需求。</li>
                              <li style={{ marginBottom: '4px' }}><strong style={{ color: 'var(--text-primary)' }}>零成本拐点 (Breakeven)</strong>: 累计内生分红总额达到初始投入本金所需的年数。</li>
                              <li><strong style={{ color: 'var(--info)' }}>累计总分红比 (vs Capital %)</strong>: 图表蓝线，表示累计总分红占初始本金的百分比。</li>
                            </ul>
                          </div>
                        )}

                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '12px', marginBottom: '16px' }}>
                          <div style={{ background: 'var(--surface-card)', padding: '12px 14px', borderRadius: 'var(--card-radius)', border: '1px solid var(--border-subtle)', borderLeft: '3px solid var(--accent-color)' }}>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginBottom: '4px', display: 'flex', alignItems: 'center', gap: '4px', cursor: 'pointer' }} onClick={() => setShowDivDoc(!showDivDoc)}>
                              期末成本收益率 (YOC) <HelpCircle size={12} aria-hidden="true" />
                            </div>
                            <div style={{ fontSize: '1.25rem', fontWeight: 700, fontFamily: 'var(--font-mono)', color: 'var(--accent-color)' }}>{yocFinal.toFixed(2)}%</div>
                          </div>
                          <div style={{ background: 'var(--surface-card)', padding: '12px 14px', borderRadius: 'var(--card-radius)', border: '1px solid var(--border-subtle)', borderLeft: '3px solid var(--info)' }}>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginBottom: '4px', display: 'flex', alignItems: 'center', gap: '4px', cursor: 'pointer' }} onClick={() => setShowDivDoc(!showDivDoc)}>
                              分红复合增长率 (DGR) <HelpCircle size={12} aria-hidden="true" />
                            </div>
                            <div style={{ fontSize: '1.25rem', fontWeight: 700, fontFamily: 'var(--font-mono)', color: 'var(--info)' }}>{dgr.toFixed(2)}%</div>
                          </div>
                          <div style={{ background: 'var(--surface-card)', padding: '12px 14px', borderRadius: 'var(--card-radius)', border: '1px solid var(--border-subtle)', borderLeft: '3px solid var(--accent-secondary)' }}>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginBottom: '4px', display: 'flex', alignItems: 'center', gap: '4px', cursor: 'pointer' }} onClick={() => setShowDivDoc(!showDivDoc)}>
                              期末目标支出覆盖率 <HelpCircle size={12} aria-hidden="true" />
                            </div>
                            <div style={{ fontSize: '1.25rem', fontWeight: 700, fontFamily: 'var(--font-mono)', color: 'var(--accent-secondary)' }}>{targetWithdrawal > 0 ? incomeReplacement.toFixed(1) + '%' : 'N/A'}</div>
                          </div>
                          <div style={{ background: 'var(--surface-card)', padding: '12px 14px', borderRadius: 'var(--card-radius)', border: '1px solid var(--border-subtle)', borderLeft: '3px solid var(--success)' }}>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginBottom: '4px', display: 'flex', alignItems: 'center', gap: '4px', cursor: 'pointer' }} onClick={() => setShowDivDoc(!showDivDoc)}>
                              零成本拐点 (Breakeven) <HelpCircle size={12} aria-hidden="true" />
                            </div>
                            <div style={{ fontSize: '1.25rem', fontWeight: 700, fontFamily: 'var(--font-mono)', color: 'var(--text-primary)' }}>{breakevenText}</div>
                          </div>
                        </div>

                        <div style={{ height: 220, width: '100%' }}>
                          <ResponsiveContainer width="100%" height="100%">
                            <ComposedChart data={divData}>
                              <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                              <XAxis dataKey="name" stroke="var(--border-subtle)" tick={{ fill: 'var(--chart-axis)', fontSize: 11, fontFamily: 'var(--font-mono)' }} />
                              <YAxis yAxisId="left" stroke="var(--border-subtle)" tick={{ fill: 'var(--chart-axis)', fontSize: 11, fontFamily: 'var(--font-mono)' }} tickFormatter={(v) => '$' + (v/1000).toFixed(0) + 'k'} />
                              <YAxis yAxisId="right" orientation="right" stroke="var(--border-subtle)" tick={{ fill: 'var(--chart-axis)', fontSize: 11, fontFamily: 'var(--font-mono)' }} tickFormatter={(v) => v.toFixed(1) + '%'} />
                              <Tooltip
                                contentStyle={{ backgroundColor: 'var(--tooltip-bg)', borderColor: 'var(--tooltip-border)', color: 'var(--tooltip-text)', borderRadius: '6px' }}
                                formatter={(val, name) => {
                                  if (name.includes('比') || name.includes('YOC')) return val.toFixed(1) + '%';
                                  return '$' + Math.abs(val).toLocaleString();
                                }}
                              />
                              <Legend wrapperStyle={{ fontSize: '0.8rem' }} />
                              <Bar yAxisId="left" dataKey="divOffset" stackId="div" fill="#9A6F38" name="抵扣提取 (Offset)" />
                              <Bar yAxisId="left" dataKey="divReinvested" stackId="div" fill="#1E4D3B" name="滚雪球复投 (Reinvested)" />
                              <Line yAxisId="right" type="monotone" dataKey="cumReinvestedPct" stroke="#28547A" strokeWidth={2} dot={false} name="累计总分红比 (vs Capital %)" />
                              <Line yAxisId="left" type="monotone" dataKey="cumReinvestedValue" stroke="rgba(40, 84, 122, 0.35)" strokeDasharray="3 3" dot={false} name="累计总分红绝对值 ($)" />
                              <Line yAxisId="right" type="monotone" dataKey="yoc" stroke="#1E4D3B" strokeWidth={0} dot={false} activeDot={false} isAnimationActive={false} legendType="none" name="当年分红占初始投入 (YOC)" />
                            </ComposedChart>
                          </ResponsiveContainer>
                        </div>
                      </div>
                    )}
                  </>
                );
              })()}

              {/* Actions & Global Settings */}
              <div style={{
                display: 'flex', gap: '14px', flexWrap: 'wrap', alignItems: 'center',
                background: 'var(--surface-subtle)', padding: '16px 18px',
                borderRadius: 'var(--card-radius)', border: '1px solid var(--border-subtle)',
              }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', fontSize: '0.84rem', fontWeight: 600, color: labMcSettings.stress ? 'var(--danger)' : 'var(--text-primary)' }}>
                  <input
                    type="checkbox"
                    checked={labMcSettings.stress}
                    onChange={e => setLabMcSettings({ ...labMcSettings, stress: e.target.checked })}
                    style={{ cursor: 'pointer', accentColor: 'var(--danger)' }}
                  />
                  Enable Stress Mode (Correlation Spike)
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', fontSize: '0.84rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                  Inflation %:
                  <input
                    type="number"
                    step="0.1"
                    value={labMcSettings.inflation}
                    onChange={e => setLabMcSettings({ ...labMcSettings, inflation: e.target.value })}
                    style={{ ...inputBoxStyle, width: '64px' }}
                  />
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', fontSize: '0.84rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                  综合目标 (Target Goal):
                  <NumberInputWithCommas
                    value={labMcSettings.target}
                    onChange={v => setLabMcSettings({ ...labMcSettings, target: v })}
                    style={{ ...inputBoxStyle, width: '115px' }}
                  />
                </label>

                <div style={{ marginLeft: 'auto', display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
                  {labData?.stale && <strong role="status">上次结果 · 待重算</strong>}
                  {!labData?.stale && labData?.monte_carlo?.success_rate !== undefined && labData.monte_carlo.success_rate !== null && (() => {
                    const hasDraws =
                      (parseFloat(labMcSettings.withdrawal) || 0) > 0 ||
                      (parseFloat(labMcSettings.withdrawal_2) || 0) > 0;
                    const solvency = labData.monte_carlo.payment_rate;
                    const useSolvencyPrimary = hasDraws && solvency !== undefined && solvency !== null;
                    const primaryProb = useSolvencyPrimary ? solvency : labData.monte_carlo.success_rate;
                    const statusColor =
                      primaryProb >= 0.85
                        ? 'var(--success)'
                        : primaryProb >= 0.6
                          ? 'var(--warning)'
                          : 'var(--danger)';
                    const statusBg =
                      primaryProb >= 0.85
                        ? 'var(--success-bg)'
                        : primaryProb >= 0.6
                          ? 'var(--warning-bg)'
                          : 'var(--danger-bg)';
                    return (
                      <div style={{
                        textAlign: 'center',
                        background: statusBg,
                        padding: '6px 14px',
                        borderRadius: 'var(--card-radius)',
                        border: `1px solid ${statusColor}`,
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        minWidth: '132px',
                      }}>
                        <div style={{ fontSize: '0.6rem', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                          {useSolvencyPrimary
                            ? (lang === 'en' ? 'All withdrawals met' : '全程足额支付率')
                            : (lang === 'en' ? 'Goal met' : '目标达标率')}
                        </div>
                        <div style={{ fontSize: '1.15rem', fontWeight: 700, fontFamily: 'var(--font-mono)', color: statusColor }}>
                          {(primaryProb * 100).toFixed(1)}%
                        </div>
                        <div style={{ fontSize: '0.6rem', color: 'var(--text-muted)' }}>
                          {useSolvencyPrimary
                            ? `含期末目标达标 ${(labData.monte_carlo.success_rate * 100).toFixed(0)}%`
                            : 'Target Reach Prob'}
                        </div>
                      </div>
                    );
                  })()}

                  <button
                    type="button"
                    onClick={handleRunLabAnalysis}
                    className="create-btn"
                    disabled={labLoading}
                  >
                    {labLoading ? 'Updating...' : <><Zap size={15} aria-hidden="true" /> 执行综合测试 / Run Monte Carlo</>}
                  </button>

                  <button
                    type="button"
                    onClick={handleGenerateReport}
                    disabled={!labData?.monte_carlo}
                    className="action-btn-secondary"
                    style={{
                      borderColor: 'var(--accent-secondary)',
                      color: 'var(--accent-secondary)',
                      opacity: !labData?.monte_carlo ? 0.4 : 1,
                      cursor: !labData?.monte_carlo ? 'not-allowed' : 'pointer',
                    }}
                  >
                    <FileText size={15} aria-hidden="true" /> 生成投顾建议书
                  </button>

                  {labData?.monte_carlo && (
                    <button
                      type="button"
                      onClick={() => { setScenarioName(''); setSaveDialogOpen(true); }}
                      className="action-btn-secondary"
                      style={{
                        borderColor: 'var(--accent-color)',
                        color: 'var(--accent-color)',
                      }}
                    >
                      <Bookmark size={15} aria-hidden="true" /> 保存此方案
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Monte Carlo Main Chart + 30s Feel Ledger + 4-Regime & Rebalance Controls */}
            {(() => {
              if (!labData.monte_carlo.chart || labData.monte_carlo.chart.length === 0) return null;
              const mcChartRaw = labData.monte_carlo.chart;
              const lastObj = mcChartRaw[mcChartRaw.length - 1];
              const holdSeries = labData.monte_carlo.rebalance_comparison?.buy_and_hold_p50_series || [];
              const mcChartMerged = mcChartRaw.map((row, idx) => ({
                ...row,
                hold_p50: holdSeries[idx] !== undefined ? holdSeries[idx] : undefined,
              }));
              const ccySym = getCurrencySymbol(labBaseCurrency || labData.base_currency || 'USD');
              const intraDd = labData.monte_carlo.intraday_drawdown || labData.monte_carlo.drawdown;
              const rebCmp = labData.monte_carlo.rebalance_comparison;
              const regCmp = labData.monte_carlo.regime_comparison || [];
              const hasInflation = labMcSettings.inflation > 0;
              const insuranceIsActive = insuranceEnabled && insurancePlan && (mcChartRaw.length > 1 ? mcChartRaw[1].ins_cv_p50 !== undefined : false);
              const probeRow = mcChartRaw.length > 1 ? mcChartRaw[1] : lastObj;

              const mcLines = [];

              if (insuranceIsActive) {
                mcLines.push(
                  <Bar key="ins_cv_p50" dataKey="ins_cv_p50" stackId="1" fill="#9A6F38" fillOpacity={0.88} name="保底资产基石 (Insurance CV P50)" />,
                  <Bar key="p50" dataKey="p50" stackId="1" fill="#28547A" fillOpacity={0.88} name="叠加投资组合波段 (Portfolio P50)" />
                );
                mcLines.push(
                  <Line key="combined_p90" type="monotone" dataKey="combined_p90" stroke="#1E4D3B" strokeWidth={2} strokeDasharray="5 5" dot={false} name="合并资产乐观极值 (Combined 90th)" />,
                  <Line key="combined_p10" type="monotone" dataKey="combined_p10" stroke="#8C3B32" strokeWidth={2} strokeDasharray="5 5" dot={false} name="合并资产悲观底线 (Combined 10th)" />
                );
              } else {
                mcLines.push(
                  <Area key="area" type="monotone" dataKey="range" stroke="none" fill="#1E4D3B" fillOpacity={0.08} />,
                  <Line key="p90" type="monotone" dataKey="p90" stroke="#1E4D3B" strokeWidth={2} strokeDasharray="5 5" dot={false} name="乐观 (Optimistic 90th)" />,
                  <Line key="p50" type="monotone" dataKey="p50" stroke="#28547A" strokeWidth={2.75} dot={false} name={labData.custom_portfolio ? "自定义中性 (Neutral 50th)" : "推荐中性 (Neutral 50th)"} />,
                  <Line key="p10" type="monotone" dataKey="p10" stroke="#8C3B32" strokeWidth={2} strokeDasharray="5 5" dot={false} name="悲观 (Pessimistic 10th)" />
                );
              }

              if (!insuranceIsActive && showHoldOverlay && holdSeries.length === mcChartRaw.length && (labMcSettings.rebalance_mode || 'annual') !== 'none') {
                mcLines.push(
                  <Line key="hold_p50" type="monotone" dataKey="hold_p50" stroke="#64748B" strokeWidth={1.75} strokeDasharray="4 4" dot={false} name="买入死拿对比 (Buy & Hold P50)" />
                );
              }

              if (hasInflation) {
                if (insuranceIsActive && probeRow.combined_real_p50 !== undefined) {
                  mcLines.push(
                    <Line key="rp50" type="monotone" dataKey="combined_real_p50" stroke="#9A6F38" strokeWidth={2} strokeDasharray="3 3" dot={false} name={`合并资产真实购买力 (Real Value @${labMcSettings.inflation}%)`} />
                  );
                } else if (probeRow.real_p50 !== undefined) {
                  mcLines.push(
                    <Line key="rp50" type="monotone" dataKey="real_p50" stroke="#9A6F38" strokeWidth={2} strokeDasharray="3 3" dot={false} name={`真实购买力 (Real Value @${labMcSettings.inflation}%)`} />
                  );
                }
              }

              const renderMcTooltip = ({ active, payload, label }) => {
                if (active && payload && payload.length) {
                  const dataRow = payload[0]?.payload || {};
                  const actual_draw = dataRow.actual_draw_p50;
                  const target_draw = labMcSettings.withdrawal || 0;
                  const isShortfall = actual_draw !== undefined && target_draw > 0 && actual_draw < target_draw * 0.9;
                  return (
                    <div style={{
                      backgroundColor: 'var(--tooltip-bg)',
                      border: '1px solid var(--tooltip-border)',
                      padding: '12px 14px',
                      borderRadius: '6px',
                      boxShadow: 'var(--card-shadow)',
                      color: 'var(--tooltip-text)',
                      minWidth: '220px',
                    }}>
                      <div style={{ borderBottom: '1px solid var(--border-subtle)', paddingBottom: '6px', marginBottom: '8px', fontWeight: 700, fontFamily: 'var(--font-display)', fontSize: '0.95rem' }}>
                        第 {label} 年
                      </div>
                      {payload.map((entry, index) => (
                        <div key={index} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '16px', padding: '2px 0' }}>
                          <span style={{ fontSize: '0.72rem', color: entry.color, fontWeight: 600 }}>{entry.name}</span>
                          <span style={{ fontWeight: 700, color: entry.color, fontFamily: 'var(--font-mono)', fontSize: '0.84rem' }}>
                            ${Math.round(entry.value).toLocaleString()}
                          </span>
                        </div>
                      ))}
                      {(dataRow.div_generated > 0 || (actual_draw !== undefined && target_draw > 0)) && (
                        <div style={{ marginTop: '8px', paddingTop: '8px', borderTop: '1px dashed var(--border-subtle)' }}>
                          {dataRow.div_generated > 0 && (
                            <div style={{ marginBottom: (actual_draw !== undefined && target_draw > 0) ? '8px' : '0' }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2px' }}>
                                <span style={{ fontSize: '0.72rem', color: 'var(--success)' }}>分红总收益 (P50)</span>
                                <span style={{ fontWeight: 700, color: 'var(--success)', fontFamily: 'var(--font-mono)', fontSize: '0.84rem' }}>+${Math.round(dataRow.div_generated).toLocaleString()}</span>
                              </div>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingLeft: '8px' }}>
                                <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)' }}>↪ 抵扣提取需求</span>
                                <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>${Math.round(dataRow.div_offset || 0).toLocaleString()}</span>
                              </div>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingLeft: '8px' }}>
                                <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)' }}>↪ 并入本金复投</span>
                                <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>${Math.round(dataRow.div_reinvested || 0).toLocaleString()}</span>
                              </div>
                            </div>
                          )}
                          {actual_draw !== undefined && target_draw > 0 && (
                            <>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                <span style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>预计实际可提取 (P50)</span>
                                <span style={{ fontWeight: 700, color: isShortfall ? 'var(--danger)' : 'var(--accent-secondary)', fontFamily: 'var(--font-mono)', fontSize: '0.84rem' }}>
                                  ${Math.round(actual_draw).toLocaleString()}
                                </span>
                              </div>
                              {isShortfall && (
                                <div style={{ fontSize: '0.65rem', color: 'var(--danger)', marginTop: '3px', textAlign: 'right' }}>⚠ 资金不足，提取受限</div>
                              )}
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  );
                }
                return null;
              };

              const startCap = Number(labMcSettings.capital || 0);
              const intraAmount = intraDd?.p50_amount != null
                ? intraDd.p50_amount
                : Math.round(startCap * Math.abs(intraDd?.p50 || 0));

              return (
                <div style={{ width: '100%', marginTop: '12px' }}>
                  {/* 🧾 30 秒人话体感账本 */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px', marginBottom: '14px' }}>
                    <div style={{ background: 'var(--surface-subtle)', border: '1px solid var(--border-subtle)', borderTop: '3px solid var(--accent-color)', borderRadius: 'var(--card-radius)', padding: '12px 14px' }}>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', fontWeight: 600 }}>🧾 50% 中位预期终值 ({labMcSettings.years}年后)</div>
                      <div style={{ fontSize: '1.25rem', fontWeight: 700, fontFamily: 'var(--font-mono)', color: 'var(--accent-color)', marginTop: '4px' }}>
                        {ccySym}{Math.round(lastObj.p50).toLocaleString()}
                      </div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '3px' }}>
                        {lastObj.real_p50 != null
                          ? `折合今日购买力 ${ccySym}${Math.round(lastObj.real_p50).toLocaleString()} · 年化 IRR ${((labData.monte_carlo.irr?.p50 || 0) * 100).toFixed(1)}%`
                          : `中位年化 IRR ${((labData.monte_carlo.irr?.p50 || 0) * 100).toFixed(1)}%`}
                      </div>
                    </div>

                    <div style={{ background: 'var(--surface-subtle)', border: '1px solid var(--border-subtle)', borderTop: '3px solid var(--info)', borderRadius: 'var(--card-radius)', padding: '12px 14px' }}>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', fontWeight: 600 }}>🛡️ 恶劣市况安全底线 (90% 概率不低于)</div>
                      <div style={{ fontSize: '1.25rem', fontWeight: 700, fontFamily: 'var(--font-mono)', color: 'var(--info)', marginTop: '4px' }}>
                        {ccySym}{Math.round(lastObj.p10).toLocaleString()}
                      </div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '3px' }}>
                        悲观 10th 年化 IRR {((labData.monte_carlo.irr?.p10 || 0) * 100).toFixed(1)}% · 不断流概率 {((labData.monte_carlo.solvency_rate ?? 1) * 100).toFixed(0)}%
                      </div>
                    </div>

                    <div style={{ background: 'var(--danger-bg)', border: '1px solid var(--border-subtle)', borderTop: '3px solid var(--danger)', borderRadius: 'var(--card-radius)', padding: '12px 14px' }}>
                      <div style={{ fontSize: '0.72rem', color: 'var(--danger)', fontWeight: 700 }}>🌊 持有期盘中最大深蹲心理预算</div>
                      <div style={{ fontSize: '1.25rem', fontWeight: 700, fontFamily: 'var(--font-mono)', color: 'var(--danger)', marginTop: '4px' }}>
                        {((intraDd?.p50 || 0) * 100).toFixed(1)}% ({ccySym}{intraAmount.toLocaleString()})
                      </div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: '3px' }}>
                        极端 10% 情形盘中最大浮撤 {((intraDd?.p10 || 0) * 100).toFixed(1)}%，事先认可方能拿得住
                      </div>
                    </div>
                  </div>

                  {/* 四大宏观剧本与再平衡纪律控制器 */}
                  <div style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '10px',
                    background: 'var(--surface-subtle)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 'var(--card-radius)',
                    padding: '10px 14px',
                    marginBottom: '12px',
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                      <span style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--text-secondary)' }}>宏观情景开关:</span>
                      {[
                        { id: 'baseline', label: '🌤️ 跨周期常态' },
                        { id: 'rate_cut', label: '📉 降息避险期' },
                        { id: 'stagflation', label: '🔥 滞胀二次加息' },
                        { id: 'early_bear', label: '🌊 前3年熊市冲击' },
                      ].map((reg) => {
                        const active = (labMcSettings.regime_scenario || 'baseline') === reg.id;
                        return (
                          <button
                            key={reg.id}
                            type="button"
                            onClick={() => setLabMcSettings({ ...labMcSettings, regime_scenario: reg.id })}
                            className="action-btn-secondary"
                            style={{
                              fontSize: '0.72rem',
                              padding: '4px 9px',
                              borderColor: active ? 'var(--accent-color)' : undefined,
                              background: active ? 'rgba(var(--accent-color-rgb), 0.12)' : undefined,
                              color: active ? 'var(--accent-color)' : undefined,
                              fontWeight: active ? 700 : 500,
                            }}
                          >
                            {reg.label}
                          </button>
                        );
                      })}
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                      <span style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--text-secondary)' }}>再平衡纪律:</span>
                      {[
                        { id: 'annual', label: '🔄 年度再平衡' },
                        { id: 'corridor', label: '🎯 ±5% 走廊逆向' },
                        { id: 'none', label: '🔒 买入死拿' },
                      ].map((rm) => {
                        const active = (labMcSettings.rebalance_mode || 'annual') === rm.id;
                        return (
                          <button
                            key={rm.id}
                            type="button"
                            onClick={() => setLabMcSettings({ ...labMcSettings, rebalance_mode: rm.id })}
                            className="action-btn-secondary"
                            style={{
                              fontSize: '0.72rem',
                              padding: '4px 9px',
                              borderColor: active ? '#0F766E' : undefined,
                              background: active ? 'rgba(15, 118, 110, 0.12)' : undefined,
                              color: active ? '#0F766E' : undefined,
                              fontWeight: active ? 700 : 500,
                            }}
                          >
                            {rm.label}
                          </button>
                        );
                      })}
                      {!insuranceIsActive && (
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '0.72rem', color: 'var(--text-secondary)', cursor: 'pointer', marginLeft: '4px' }}>
                          <input type="checkbox" checked={showHoldOverlay} onChange={(e) => setShowHoldOverlay(e.target.checked)} />
                          叠加死拿对比线
                        </label>
                      )}
                    </div>
                  </div>

                  {rebCmp && (
                    <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', marginBottom: '10px', padding: '7px 12px', borderRadius: '6px', background: 'rgba(15, 118, 110, 0.06)', border: '1px solid rgba(15, 118, 110, 0.2)' }}>
                      <strong style={{ color: '#0F766E' }}>📐 再平衡复利增益检验：</strong>
                      相比被动「买入死拿」（{ccySym}{Math.round(rebCmp.buy_and_hold_p50).toLocaleString()}），采用纪律年度再平衡中位终值达 {ccySym}{Math.round(rebCmp.annual_rebalance_p50).toLocaleString()}（
                      {rebCmp.annual_vs_hold_gain >= 0 ? '+' : ''}
                      {ccySym}{Math.round(rebCmp.annual_vs_hold_gain).toLocaleString()}，年化波动收割约 {rebCmp.annual_vs_hold_irr_bps >= 0 ? '+' : ''}{rebCmp.annual_vs_hold_irr_bps} bps）。
                    </div>
                  )}

                  <div style={{ height: '430px', background: 'var(--surface-subtle)', border: '1px solid var(--border-subtle)', padding: '18px', borderRadius: 'var(--card-radius)', marginBottom: '15px' }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart data={mcChartMerged}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                        <XAxis dataKey="year" stroke="var(--border-subtle)" tick={{ fill: 'var(--chart-axis)', fontSize: 11, fontFamily: 'var(--font-mono)' }} />
                        <YAxis stroke="var(--border-subtle)" tick={{ fill: 'var(--chart-axis)', fontSize: 11, fontFamily: 'var(--font-mono)' }} tickFormatter={(val) => '$' + (val/1000).toFixed(0) + 'k'} domain={insuranceIsActive ? [0, 'auto'] : ['auto', 'auto']} />
                        <Tooltip content={renderMcTooltip} />
                        <Legend wrapperStyle={{ fontSize: '0.8rem' }} />
                        {labMcSettings.target > 0 && (
                          <ReferenceLine y={labMcSettings.target} stroke="var(--accent-secondary)" strokeDasharray="5 5" label={{ position: 'insideTopLeft', value: '目标 (Target)', fill: 'var(--accent-secondary)', fontSize: 12 }} />
                        )}
                        {mcLines}
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>

                  {/* 四大宏观剧本一页全景压测速览表 */}
                  {regCmp.length > 0 && (
                    <div style={{ marginBottom: '15px' }}>
                      <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                        🌪️ 四大前瞻宏观周期剧本压测对照（即刻全览，切换上方剧本可查看详情分位锥）
                      </div>
                      <div className="table-container">
                        <table>
                          <thead>
                            <tr>
                              <th>宏观周期剧本</th>
                              <th style={{ textAlign: 'right' }}>中位终值 (P50)</th>
                              <th style={{ textAlign: 'right' }}>今日购买力</th>
                              <th style={{ textAlign: 'right' }}>安全底线 (P10)</th>
                              <th style={{ textAlign: 'right' }}>中位 IRR</th>
                              <th style={{ textAlign: 'right' }}>盘中峰值回撤</th>
                            </tr>
                          </thead>
                          <tbody>
                            {regCmp.map((row) => (
                              <tr
                                key={row.id}
                                style={row.id === labData.monte_carlo.active_regime ? { background: 'rgba(var(--accent-color-rgb), 0.06)', fontWeight: 700 } : undefined}
                              >
                                <td>
                                  {row.label_zh}
                                  {row.id === labData.monte_carlo.active_regime && (
                                    <span style={{ fontSize: '0.66rem', marginLeft: '6px', color: 'var(--accent-color)' }}>当前主图</span>
                                  )}
                                </td>
                                <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono)' }}>{ccySym}{Math.round(row.terminal_p50).toLocaleString()}</td>
                                <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono)' }}>{ccySym}{Math.round(row.terminal_real_p50).toLocaleString()}</td>
                                <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono)', color: 'var(--info)' }}>{ccySym}{Math.round(row.terminal_p10).toLocaleString()}</td>
                                <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono)' }}>{(row.irr_p50 * 100).toFixed(1)}%</td>
                                <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono)', color: 'var(--danger)' }}>{(row.intraday_dd_p50 * 100).toFixed(1)}%</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {hasInflation && lastObj.real_p50 && (
                    <div style={{ textAlign: 'center', marginBottom: '15px', padding: '10px 14px', background: 'var(--warning-bg)', border: '1px solid var(--border-strong)', borderRadius: 'var(--card-radius)' }}>
                      <span style={{ color: 'var(--accent-secondary)', fontSize: '0.88rem', fontWeight: 600 }}>
                        {labMcSettings.years} 年后预测中性值为 ${Math.round(lastObj.p50).toLocaleString()}，折算今日购买力约 ${Math.round(lastObj.real_p50).toLocaleString()}。
                      </span>
                    </div>
                  )}

                  {insuranceEnabled && labData.monte_carlo.insurance_stats && (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px', marginBottom: '15px' }}>
                      <div style={{ padding: '12px 14px', background: 'var(--surface-subtle)', border: '1px solid var(--border-subtle)', borderTop: '2px solid var(--accent-color)', borderRadius: 'var(--card-radius)' }}>
                        <div style={{ color: 'var(--text-secondary)', fontSize: '0.76rem', marginBottom: '4px' }}>保险提取分摊抵扣率</div>
                        <div style={{ fontSize: '1.25rem', fontWeight: 700, fontFamily: 'var(--font-mono)', color: 'var(--accent-color)' }}>{labData.monte_carlo.insurance_stats.withdrawal_coverage_pct.toFixed(1)}%</div>
                        <div style={{ color: 'var(--text-muted)', fontSize: '0.72rem' }}>占全部提款需求</div>
                      </div>
                      <div style={{ padding: '12px 14px', background: 'var(--surface-subtle)', border: '1px solid var(--border-subtle)', borderTop: '2px solid var(--info)', borderRadius: 'var(--card-radius)' }}>
                        <div style={{ color: 'var(--text-secondary)', fontSize: '0.76rem', marginBottom: '4px' }}>{labMcSettings.years} 年期末保单剩余CV (中性)</div>
                        <div style={{ fontSize: '1.25rem', fontWeight: 700, fontFamily: 'var(--font-mono)', color: 'var(--info)' }}>${Math.round(labData.monte_carlo.insurance_stats.avg_cv_at_year_end.mid).toLocaleString()}</div>
                      </div>
                      <div style={{ padding: '12px 14px', background: 'var(--surface-subtle)', border: '1px solid var(--border-subtle)', borderTop: '2px solid var(--accent-secondary)', borderRadius: 'var(--card-radius)' }}>
                        <div style={{ color: 'var(--text-secondary)', fontSize: '0.76rem', marginBottom: '4px' }}>模拟期内保险总提取</div>
                        <div style={{ fontSize: '1.25rem', fontWeight: 700, fontFamily: 'var(--font-mono)', color: 'var(--accent-secondary)' }}>${Math.round(labData.monte_carlo.insurance_stats.total_insurance_withdrawal).toLocaleString()}</div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Max Drawdown Comparison */}
            {labData.monte_carlo.balance_drawdown && <p style={{fontSize:13}}>
              {lang === 'en' ? 'Median balance drawdown including cash flows' : '含投入及提款的账户最大降幅中位数'} {Math.abs(labData.monte_carlo.balance_drawdown.p50 * 100).toFixed(1)}%
              {lang === 'en' ? ' · Annual withdrawals precede contributions.' : ' · 每年先提款再投入，后到资金不能补足当期缺口。'}
            </p>}
            {labData.monte_carlo.drawdown && (
              <>
                <div
                  style={{ marginTop: '20px', display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', color: 'var(--danger)', fontSize: '0.88rem', fontWeight: 600, width: 'fit-content' }}
                  onClick={() => setShowDdDoc(!showDdDoc)}
                >
                  如何理解最大回撤 (Max Drawdown)? <HelpCircle size={15} aria-hidden="true" />
                </div>

                {showDdDoc && (
                  <div style={{
                    background: 'var(--surface-subtle)',
                    border: '1px solid var(--border-strong)',
                    borderLeft: '3px solid var(--danger)',
                    padding: '12px 16px',
                    borderRadius: 'var(--card-radius)',
                    marginTop: '10px',
                    fontSize: '0.84rem',
                    color: 'var(--text-secondary)',
                    lineHeight: 1.65,
                  }}>
                    <strong style={{ color: 'var(--danger)' }}>最大回撤 (Max Drawdown)：年度净值 vs 盘中峰值口径</strong><br />
                    「市场净值 · 年度」为每年末点对点采样最大回撤，剔除投入和提款；「盘中峰值体感 · 布朗桥校准」则按组合实时波动率推算年内盘中可能出现的最深高点回撤，更贴近实盘持仓体验。账户余额降幅则包含计划提款。
                  </div>
                )}

                {labData.monte_carlo.intraday_drawdown && (
                  <div className="drawdown-bar-row" style={{ background: 'rgba(140, 59, 50, 0.08)', border: '1px solid var(--border-subtle)', borderLeft: '3px solid #991B1B', marginBottom: '8px' }}>
                    <div style={{ color: '#991B1B', fontWeight: 700, fontSize: '0.84rem' }}>
                      盘中峰值回撤预算<br/>
                      <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 400 }}>布朗桥校准 · 实盘体感</span>
                    </div>
                    {[
                      { label: '极端 10% (P10)', key: 'p10', tip: 'Severe intra-year peak-to-trough' },
                      { label: '中位常态 (P50)', key: 'p50', tip: 'Typical worst drawdown in period' },
                      { label: '温和 10% (P90)', key: 'p90', tip: 'Mildest path drawdown' },
                    ].map(s => (
                      <div key={`intra-${s.key}`} style={{ textAlign: 'center' }}>
                        <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', marginBottom: '2px' }}>{s.label}</div>
                        <div style={{ fontSize: '1.15rem', fontWeight: 700, fontFamily: 'var(--font-mono)', color: s.key === 'p90' ? 'var(--warning)' : '#991B1B' }}>
                          {((labData.monte_carlo.intraday_drawdown[s.key] || 0) * 100).toFixed(1)}%
                        </div>
                        <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)' }}>{s.tip}</div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="drawdown-bar-row" style={{ background: 'var(--danger-bg)', border: '1px solid var(--border-subtle)', borderLeft: '3px solid var(--danger)' }}>
                  <div style={{ color: 'var(--danger)', fontWeight: 700, fontSize: '0.84rem' }}>
                    Max Drawdown<br/>
                    <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 400 }}>{labData.monte_carlo.balance_drawdown ? '市场净值 · 年度' : '旧版账户口径 · 请重算'}</span>
                  </div>
                  {[
                    { label: '悲观 (10th)', key: 'p10', tip: 'Worst 10% of paths' },
                    { label: '中性 (50th)', key: 'p50', tip: 'Median path' },
                    { label: '乐观 (90th)', key: 'p90', tip: 'Best 10% of paths' },
                  ].map(s => (
                    <div key={s.key} style={{ textAlign: 'center' }}>
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', marginBottom: '2px' }}>{s.label}</div>
                      {labData.monte_carlo.drawdown[s.key] <= -0.999 ? (
                        <>
                          <div style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--danger)' }}>接近全部跌幅</div>
                          <div style={{ fontSize: '0.65rem', color: 'var(--danger)' }}>Near-total decline</div>
                        </>
                      ) : (
                        <>
                          <div style={{ fontSize: '1.15rem', fontWeight: 700, fontFamily: 'var(--font-mono)', color: s.key === 'p90' ? 'var(--warning)' : 'var(--danger)' }}>
                            {(labData.monte_carlo.drawdown[s.key] * 100).toFixed(1)}%
                          </div>
                          <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)' }}>{s.tip}</div>
                        </>
                      )}
                    </div>
                  ))}
                </div>

                {labData.monte_carlo.combined_drawdown && (
                  <div className="drawdown-bar-row" style={{ background: 'var(--warning-bg)', border: '1px solid var(--border-subtle)', borderLeft: '3px solid var(--accent-secondary)' }}>
                    <div style={{ color: 'var(--accent-secondary)', fontWeight: 700, fontSize: '0.84rem' }}>
                      Max Drawdown<br/>
                      <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 400 }}>(合并账户余额 · 含现金流)</span>
                    </div>
                    {[
                      { label: '悲观 (10th)', key: 'p10', tip: 'Worst 10% of paths' },
                      { label: '中性 (50th)', key: 'p50', tip: 'Median path' },
                      { label: '乐观 (90th)', key: 'p90', tip: 'Best 10% of paths' },
                    ].map(s => (
                      <div key={s.key} style={{ textAlign: 'center' }}>
                        <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', marginBottom: '2px' }}>{s.label}</div>
                        {labData.monte_carlo.combined_drawdown[s.key] <= -0.999 ? (
                          <>
                            <div style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--danger)' }}>完全耗尽</div>
                            <div style={{ fontSize: '0.65rem', color: 'var(--danger)' }}>Portfolio Depleted</div>
                          </>
                        ) : (
                          <>
                            <div style={{ fontSize: '1.15rem', fontWeight: 700, fontFamily: 'var(--font-mono)', color: s.key === 'p90' ? 'var(--success)' : 'var(--accent-secondary)' }}>
                              {(labData.monte_carlo.combined_drawdown[s.key] * 100).toFixed(1)}%
                            </div>
                            <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)' }}>{s.tip}</div>
                          </>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {/* ILP 保障与传承展示区块 */}
            {ilpEnabled && ilpConfig && ilpConfig.totalPremium > 0 && (
              <ILPSummaryCard
                ilpConfig={ilpConfig}
                currentCV={(() => {
                  const mc = labData?.monte_carlo?.chart;
                  if (!mc || mc.length === 0) return parseFloat(labMcSettings.capital) || 0;
                  return mc[mc.length - 1]?.p50 || parseFloat(labMcSettings.capital) || 0;
                })()}
                currentMonth={(() => {
                  const mc = labData?.monte_carlo?.chart;
                  if (!mc || mc.length === 0) return 0;
                  return (mc[mc.length - 1]?.year || 0) * 12;
                })()}
                p50EstimateEnd={(() => {
                  const mc = labData?.monte_carlo?.chart;
                  if (!mc || mc.length === 0) return 0;
                  return mc[mc.length - 1]?.p50 || 0;
                })()}
              />
            )}

            {/* ILP 费用影响分析面板 */}
            {ilpEnabled && ilpConfig && ilpConfig.totalPremium > 0 && labData?.monte_carlo?.chart && (
              <ILPImpactPanel
                mcChart={labData.monte_carlo.chart}
                ilpConfig={ilpConfig}
                labMcSettings={labMcSettings}
              />
            )}
          </div>
        )}
      </div>

      {/* ── Save Scenario Dialog ────────────────────────────────────────────── */}
      {saveDialogOpen && createPortal(
        <div className="modal-overlay" onClick={() => setSaveDialogOpen(false)}>
          <div className="glass-card modal-content" style={{ maxWidth: '440px' }} onClick={e => e.stopPropagation()}>
            <h3 style={{ margin: '0 0 6px', fontSize: '1.3rem' }}>
              {lang === 'en'
                ? saveMode === 'update'
                  ? 'Update Existing Scenario'
                  : 'Save Strategy Scenario'
                : saveMode === 'update'
                ? '更新已有方案'
                : '保存策略方案'}
            </h3>
            <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginBottom: '14px' }}>
              将保存当前资产标的、权重配置、MC 参数、ILP/储蓄险及客户建议书与 AI 定制叙事
            </div>

            {savedScenarios.length > 0 && setSaveMode && (
              <div className="lab-segmented" style={{ marginBottom: '14px', width: '100%' }}>
                <button
                  type="button"
                  aria-pressed={saveMode === 'update'}
                  style={{ flex: 1 }}
                  onClick={() => {
                    setSaveMode('update');
                    const target =
                      savedScenarios.find((s) => Number(s.id) === Number(saveTargetId || activeScenarioId)) ||
                      savedScenarios[0];
                    if (target) {
                      if (setSaveTargetId) setSaveTargetId(target.id);
                      setScenarioName(target.name || '');
                    }
                  }}
                >
                  {lang === 'en' ? 'Update Existing' : '更新已有方案'}
                </button>
                <button
                  type="button"
                  aria-pressed={saveMode === 'new'}
                  style={{ flex: 1 }}
                  onClick={() => {
                    setSaveMode('new');
                    const currentTarget = savedScenarios.find((s) => Number(s.id) === Number(saveTargetId));
                    if (currentTarget && scenarioName.trim() === currentTarget.name) {
                      setScenarioName(`${currentTarget.name}${lang === 'en' ? ' (Copy)' : ' (副本)'}`);
                    }
                  }}
                >
                  {lang === 'en' ? 'Save as New' : '另存为新方案'}
                </button>
              </div>
            )}

            {saveMode === 'update' && savedScenarios.length > 0 && setSaveTargetId && (
              <div style={{ marginBottom: '12px' }}>
                <label style={{ display: 'block', fontSize: '0.76rem', color: 'var(--text-secondary)', marginBottom: '5px' }}>
                  {lang === 'en' ? 'Target Scenario to Overwrite' : '选择要覆盖更新的已有方案'}
                </label>
                <select
                  className="atelier-select"
                  value={saveTargetId ?? savedScenarios[0].id}
                  onChange={(e) => {
                    const nextId = Number(e.target.value);
                    setSaveTargetId(nextId);
                    const picked = savedScenarios.find((s) => Number(s.id) === nextId);
                    if (picked) setScenarioName(picked.name || '');
                  }}
                >
                  {savedScenarios.map((sc) => (
                    <option key={sc.id} value={sc.id}>
                      {sc.name}
                      {activeScenarioId != null && Number(sc.id) === Number(activeScenarioId)
                        ? lang === 'en'
                          ? ' (Active)'
                          : ' (当前)'
                        : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <label style={{ display: 'block', fontSize: '0.76rem', color: 'var(--text-secondary)', marginBottom: '5px' }}>
              {lang === 'en'
                ? saveMode === 'update'
                  ? 'Scenario Name (editable)'
                  : 'New Scenario Name'
                : saveMode === 'update'
                ? '方案名称（可同步修改）'
                : '新方案名称'}
            </label>
            <input
              autoFocus
              type="text"
              placeholder="方案名称，如：稳健50/50 退休规划"
              value={scenarioName}
              onChange={e => setScenarioName(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) handleSaveScenario();
                if (e.key === 'Escape') setSaveDialogOpen(false);
              }}
              className="atelier-input"
            />

            {!labData && (
              <div style={{ marginTop: '10px', fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                提示：当前尚未运行回测测算，将直接保存当前标的、权重与参数设置。
              </div>
            )}

            <div style={{ display: 'flex', gap: '10px', marginTop: '18px', justifyContent: 'flex-end' }}>
              <button type="button" onClick={() => setSaveDialogOpen(false)} className="action-btn-secondary">
                取消
              </button>
              <button
                type="button"
                onClick={handleSaveScenario}
                disabled={!scenarioName.trim() || scenarioSaving}
                className="create-btn"
                style={{ opacity: scenarioName.trim() ? 1 : 0.45 }}
              >
                {scenarioSaving
                  ? '保存中...'
                  : saveMode === 'update'
                  ? lang === 'en'
                    ? 'Update Scenario'
                    : '确认覆盖更新'
                  : lang === 'en'
                  ? 'Save as New'
                  : '确认新增保存'}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {showSavedListModal && (
        <div className="modal-overlay" onClick={() => setShowSavedListModal(false)}>
          <div className="glass-card modal-content" style={{ maxWidth: '640px', maxHeight: '85vh', overflowY: 'auto' }} onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '10px', marginBottom: '14px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <FolderOpen size={18} style={{ color: 'var(--accent-color)' }} />
                <h3 style={{ margin: 0, fontSize: '1.25rem' }}>{lang === 'en' ? 'Saved Strategy Scenarios' : '已保存的策略方案'}</h3>
              </div>
              <button type="button" onClick={() => setShowSavedListModal(false)} className="action-icon" style={{ background: 'transparent', border: 'none' }}>
                <X size={18} />
              </button>
            </div>

            {savedScenarios.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '40px 20px', color: 'var(--text-muted)' }}>
                {lang === 'en' ? 'No saved scenarios yet. Click "Save Strategy" to create one.' : '暂无已存策略方案。配置好标的与权重后，点击上方「💾 保存当前方案」即可留存。'}
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {savedScenarios.map((sc) => {
                  const isCurrent = activeScenarioId != null && Number(sc.id) === Number(activeScenarioId);
                  return (
                  <div
                    key={sc.id}
                    onClick={() => {
                      if (handleLoadScenario) handleLoadScenario(sc.id);
                      setShowSavedListModal(false);
                    }}
                    style={{
                      padding: '12px 14px',
                      borderRadius: '6px',
                      background: isCurrent ? 'rgba(var(--accent-color-rgb), 0.08)' : 'var(--surface-subtle)',
                      border: `1px solid ${isCurrent ? 'var(--accent-color)' : 'var(--border-subtle)'}`,
                      cursor: 'pointer',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '12px',
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.borderColor = 'var(--accent-color)')}
                    onMouseLeave={(e) => (e.currentTarget.style.borderColor = isCurrent ? 'var(--accent-color)' : 'var(--border-subtle)')}
                  >
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                      <div style={{ fontWeight: 700, fontSize: '0.96rem', display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                        <span>{sc.name}</span>
                        {isCurrent && (
                          <span style={{ fontSize: '0.68rem', padding: '1px 6px', borderRadius: '4px', background: 'var(--accent-color)', color: '#fff', fontWeight: 600 }}>
                            {lang === 'en' ? 'Active' : '当前方案'}
                          </span>
                        )}
                        {sc.has_ai_narrative && (
                          <span style={{ fontSize: '0.68rem', padding: '1px 6px', borderRadius: '4px', background: 'rgba(154,111,56,0.16)', border: '1px solid rgba(154,111,56,0.38)', color: 'var(--accent-secondary)', fontWeight: 700 }}>
                            ✦ 含 AI 建议书
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                        {Array.isArray(sc.assets) ? sc.assets.join(' · ') : ''}
                      </div>
                      <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                        <Clock size={12} /> {sc.created_at ? new Date(sc.created_at).toLocaleString() : ''}
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <button
                        type="button"
                        className="action-btn-secondary"
                        style={{ fontSize: '0.76rem', padding: '4px 10px', color: 'var(--accent-color)', borderColor: 'var(--accent-color)' }}
                      >
                        加载 <ArrowRight size={12} />
                      </button>
                      {handleDeleteScenario && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteScenario(sc.id);
                          }}
                          className="action-icon"
                          style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)' }}
                          title="删除"
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                    </div>
                  </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
};

export default StrategyLabView;
