/**
 * 策略实验室：标的与权重、蒙特卡洛参数、储蓄险/ILP、方案保存与加载、报告生成。
 * 从 App.jsx 原样搬出，行为不变。
 */
import { useRef, useState, useEffect, useCallback, useMemo } from 'react';
import { authHeaders } from '../utils/auth';
import { fetchLabAnalyze } from '../utils/labFetch';
import { buildRiskProfileReportContext, extractFisConstraints } from '../utils/riskConstraints';

export function useStrategyLab({
  activeTab,
  currentUser,
  activeRiskConstraint = null,
  setActiveRiskConstraint = null,
}) {
  // Strategy Lab State
  const [labIsins, setLabIsins] = useState(['VOO', 'QQQ', 'IE0033534557']);
  const [labInput, setLabInput] = useState('');
  const [labData, setLabData] = useState(null);
  const [labLoading, setLabLoading] = useState(false);
  const [labError, setLabError] = useState(null);
  const [labDaysBack, setLabDaysBack] = useState(1825);
  const [labBaseCurrency, setLabBaseCurrency] = useState('USD');
  const [stressTestData, setStressTestData] = useState(null);
  // 仅「自动优化」模式使用：单一资产权重上限（自定义模式恒按 1.0 提交，行为与之前一致）
  const [labMaxWeight, setLabMaxWeight] = useState(0.35);
  const [labMode, setLabMode] = useState('custom'); // 'auto' or 'custom'
  const [labCustomWeights, setLabCustomWeights] = useState({});
  const [insuranceEnabled, setInsuranceEnabled] = useState(false);
  const [insurancePlan, setInsurancePlan] = useState(null);
  const [insuranceAlphaLow, setInsuranceAlphaLow] = useState(0.80);
  const [insuranceAlphaHigh, setInsuranceAlphaHigh] = useState(1.20);
  const [labMcSettings, setLabMcSettings] = useState({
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
    cma_mode: 'forward_looking',
    rebalance_mode: 'annual',
    regime_scenario: 'baseline',
  });
  const [labTab, setLabTab] = useState('optimization'); // optimization, backtest
  const [showLabDebug, setShowLabDebug] = useState(false);
  const [labChartFontSize, setLabChartFontSize] = useState(14);
  const [reportLoading, setReportLoading] = useState(false);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [briefReportOpen, setBriefReportOpen] = useState(false);
  const [clientInfoModalOpen, setClientInfoModalOpen] = useState(false);
  const [clientInfo, setClientInfo] = useState(() => {
    try {
      const raw = localStorage.getItem('ww_lab_client_info_draft');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [reportNarrative, setReportNarrative] = useState(() => {
    try {
      const raw = localStorage.getItem('ww_lab_report_narrative_draft');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    try {
      if (clientInfo) {
        localStorage.setItem('ww_lab_client_info_draft', JSON.stringify(clientInfo));
      } else {
        localStorage.removeItem('ww_lab_client_info_draft');
      }
    } catch {
      // ignore storage quota errors
    }
  }, [clientInfo]);

  useEffect(() => {
    try {
      if (reportNarrative) {
        localStorage.setItem('ww_lab_report_narrative_draft', JSON.stringify(reportNarrative));
      } else {
        localStorage.removeItem('ww_lab_report_narrative_draft');
      }
    } catch {
      // ignore storage quota errors
    }
  }, [reportNarrative]);
  const [showMcDoc, setShowMcDoc] = useState(false);
  // Saved Scenarios State
  const [scenariosDrawer, setScenariosDrawer] = useState(false);
  const [savedScenarios, setSavedScenarios] = useState([]);
  const [saveDialogOpen, setSaveDialogOpen] = useState(false);
  const [scenarioName, setScenarioName] = useState('');
  const [scenarioSaving, setScenarioSaving] = useState(false);
  const [activeScenarioId, setActiveScenarioId] = useState(null);
  const [activeScenarioName, setActiveScenarioName] = useState('');
  const [saveMode, setSaveMode] = useState('new'); // 'update' | 'new'
  const [saveTargetId, setSaveTargetId] = useState(null);
  const [copiedPortfolioBanner, setCopiedPortfolioBanner] = useState(null);

  // ── ILP 投连险 State ────────────────────────────────────────────────────
  const [ilpEnabled, setIlpEnabled] = useState(false);
  const [ilpConfig, setIlpConfig] = useState({
    age: 35,
    gender: 'male',
    smoker: false,
    totalPremium: 0,
    currency: 'USD',
    enrollmentRate: null,
  });
  const [ilpEnrollmentModalOpen, setIlpEnrollmentModalOpen] = useState(false);

  // ── ILP ↔ MC 单向同步（防止循环触发 React Error #185） ─────────────────
  // 规则：ILP 是整付保费产品，保费 = Initial Capital，Annual Add = 0
  //
  // 设计原则：
  //   - 唯一数据流：capital → ILP保费（只在 capital 变化时同步保费，不反向）
  //   - 避免循环：不在 ilpConfig.totalPremium 变化时反写 capital
  //   - 用户直接修改保费时（在 ILPConfigPanel），仅更新 ilpConfig，不回写 capital
  //     （capital 是 MC 参数，保费跟随 capital，而非 capital 跟随保费）

  // ILP 开启时 / capital 改变时 → 同步保费，强制 contribution=0。
  // 渲染期按 key（仅 ILP 开启时有值，值为 capital）比较，代替 effect 里同步 setState；
  // 触发时机与原 effect（依赖 [ilpEnabled, capital]）完全一致，数据流仍是 capital → 保费的单向同步。
  const ilpSyncKey = ilpEnabled && labMcSettings ? String(labMcSettings.capital) : null;
  const [ilpSyncedKey, setIlpSyncedKey] = useState(null);
  if (ilpSyncKey !== ilpSyncedKey) {
    setIlpSyncedKey(ilpSyncKey);
    if (ilpSyncKey !== null) {
      const capital = parseFloat(labMcSettings.capital) || 0;
      setIlpConfig(prev => {
        if (prev.totalPremium === capital) return prev; // 值不变则不更新
        return { ...prev, totalPremium: capital };
      });
      setLabMcSettings(prev =>
        prev && prev.contribution !== 0 ? { ...prev, contribution: 0 } : prev
      );
    }
  }



  const revision = useRef(0);
  const restoring = useRef(false);
  const [stale, setStale] = useState(false);
  const inputs = JSON.stringify([labIsins, labMode, labCustomWeights, labMaxWeight, labDaysBack,
    labBaseCurrency, labMcSettings, insuranceEnabled, insurancePlan, insuranceAlphaLow, insuranceAlphaHigh]);
  const lastInputs = useRef(inputs);
  useEffect(() => {
    if (restoring.current) {
      restoring.current = false;
    } else if (lastInputs.current !== inputs) {
      revision.current++;
      setStale(true);
      setStressTestData(null);
      setReportNarrative(null);
      setReportModalOpen(false);
      setBriefReportOpen(false);
    }
    lastInputs.current = inputs;
  }, [inputs, labData]);
  const isStale = !!labData && stale;
  const displayedData = useMemo(() => isStale ? { ...labData, stale: true } : labData, [labData, isStale]);
  const checkStale = () => {
    if (isStale) alert('输入已更改，请重新测算后再使用结果。');
    return isStale;
  };

  // Real-time lab sum for validation
  const labSum = labMode === 'custom' 
    ? labIsins.reduce((acc, isin) => acc + (parseFloat(labCustomWeights[isin]) || 0), 0)
    : 100;
  const minAssets = labMode === 'auto' ? 2 : 1;
  const isLabReady = labIsins.length >= minAssets && (labMode === 'auto'
    ? labIsins.length * labMaxWeight >= 1 - 1e-9
    : Math.abs(labSum - 100) < 1e-6 && labIsins.every(id => Number(labCustomWeights[id] ?? 0) >= 0));

  // ── 登录后自动加载 ILP 配置 ──────────────────────────────────────────────────
  useEffect(() => {
    if (!currentUser) return;
    fetch('/api/ilp/config', { headers: authHeaders() })
      .then(r => r.ok ? r.json() : null)
      .then(data => {
        if (data && (data.premium > 0 || data.age)) {
          setIlpConfig({
            age: data.age ?? 35,
            gender: data.gender ?? 'male',
            smoker: data.smoker ?? false,
            totalPremium: data.premium ?? 0,
            currency: data.currency ?? 'USD',
            enrollmentRate: data.enrollment_rate ?? null,
          });
          if (data.premium > 0) setIlpEnabled(true);
        }
      })
      .catch(() => {});
  }, [currentUser]);


  // ── Strategy Lab Handlers ────────────────────────────────────────────────

  // 将实验室已载入的风测约束实时合并进客户画像上下文，确保报告与 AI 始终拿到最新风测信息
  const effectiveClientInfo = useMemo(() => {
    const base = clientInfo && typeof clientInfo === 'object' ? { ...clientInfo } : null;
    if (activeRiskConstraint) {
      const rpCtx = buildRiskProfileReportContext(activeRiskConstraint);
      if (!base) {
        return {
          name:
            activeRiskConstraint.respondent_name &&
            activeRiskConstraint.respondent_name !== '未命名问卷档案'
              ? activeRiskConstraint.respondent_name
              : '',
          risk_profile: rpCtx,
        };
      }
      if (!base.risk_profile || base.risk_profile.id !== activeRiskConstraint.id) {
        base.risk_profile = rpCtx;
      }
      return base;
    }
    return base;
  }, [clientInfo, activeRiskConstraint]);

  // 点击「生成投顾建议书」→ 若已有完整客户档案则按首选版式开启建议书；否则弹出一体化工作台（含问卷匹配与版式选择）
  const handleGenerateReport = () => {
    if (clientInfo?.preliminary) return alert('初步演示可保存为草稿，请核实资料后再生成正式报告。');
    if (labData && !labData.monte_carlo?.balance_drawdown) return alert('旧版模拟需重新计算后再生成报告。');
    if (checkStale()) return;
    if (!labData?.monte_carlo) {
      alert('请先执行蒙特卡洛测算，再生成报告。');
      return;
    }
    if (
      effectiveClientInfo &&
      (effectiveClientInfo.name || effectiveClientInfo.extra_notes || effectiveClientInfo.risk_label_zh || effectiveClientInfo.basket_title)
    ) {
      if (effectiveClientInfo.preferred_format === 'brief') {
        setBriefReportOpen(true);
      } else {
        setReportModalOpen(true);
      }
    } else {
      setClientInfoModalOpen(true);
    }
  };

  // 用户填写信息后确认 → 合并保存；若当前未打开报告则按所选版式打开建议书
  const handleClientInfoConfirm = (info) => {
    setClientInfo((prev) => ({ ...(prev || {}), ...info }));
    setClientInfoModalOpen(false);
    if (!briefReportOpen && !reportModalOpen) {
      if (info?.preferred_format === 'brief') {
        setBriefReportOpen(true);
      } else {
        setReportModalOpen(true);
      }
    }
  };

  // 用户点击跳过 → 清空客户信息，若当前未打开简报版则打开完整版报告
  const handleClientInfoSkip = () => {
    setClientInfo(null);
    setClientInfoModalOpen(false);
    if (!briefReportOpen) {
      setReportModalOpen(true);
    }
  };

  // 后端 Word 文档生成（支持把网页已生成的 AI/人工编辑文案直接写入 .docx）
  const handleGenerateWordReport = async (customNarrative = null, modelPref = 'deepseek-pro', clientInfoOverride = null) => {
    if (clientInfo?.preliminary) return alert('初步演示可保存为草稿，请核实资料后再生成正式报告。');
    if (labData && !labData.monte_carlo?.balance_drawdown) return alert('旧版模拟需重新计算后再生成报告。');
    if (checkStale()) return;
    if (!labData?.monte_carlo) {
      alert('请先执行蒙特卡洛测算，再生成报告。');
      return;
    }
    const effectiveNarrative =
      customNarrative && typeof customNarrative === 'object'
        ? customNarrative
        : reportNarrative && typeof reportNarrative === 'object'
          ? reportNarrative
          : null;
    const payloadClientInfo = clientInfoOverride || effectiveClientInfo || {};
    setReportLoading(true);
    try {
      const res = await fetch('/api/lab/generate-report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({
          model: modelPref || 'deepseek-pro',
          lab_result: labData,
          client_info: payloadClientInfo,
          stress_test: stressTestData || null,
          base_currency: labBaseCurrency || labData.base_currency || 'USD',
          ai_narrative: effectiveNarrative,
          mc_settings: {
            capital:            Number(labMcSettings.capital),
            years:              Number(labMcSettings.years),
            withdrawal:         Number(labMcSettings.withdrawal),
            withdrawal_start:   Number(labMcSettings.withdrawal_start),
            withdrawal_end:     Number(labMcSettings.withdrawal_end),
            withdrawal_2:       Number(labMcSettings.withdrawal_2 || 0),
            withdrawal_start_2: Number(labMcSettings.withdrawal_start_2 || 1),
            withdrawal_end_2:   Number(labMcSettings.withdrawal_end_2 || 100),
            withdrawal_inflation: Boolean(labMcSettings.withdrawal_inflation),
            contribution:       Number(labMcSettings.contribution),
            contribution_start: Number(labMcSettings.contribution_start),
            contribution_years: Number(labMcSettings.contribution_years),
            inflation_pct:      Number(labMcSettings.inflation),
            target:             Number(labMcSettings.target),
            stress:             labMcSettings.stress,
            rebalance_mode:     labMcSettings.rebalance_mode || 'annual',
            regime_scenario:    labMcSettings.regime_scenario || 'baseline',
          }
        })
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: 'Unknown error' }));
        throw new Error(err.detail || 'Report generation failed');
      }
      const blob = await res.blob();
      const url  = URL.createObjectURL(blob);
      const a    = document.createElement('a');
      a.href     = url;
      const clientSuffix = clientInfo?.name ? `_${clientInfo.name}` : '';
      a.download = `WONDER_Wealth_IPS${clientSuffix}_${new Date().toISOString().slice(0, 10)}.docx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      alert('报告生成失败：' + err.message);
    } finally {
      setReportLoading(false);
    }
  };

  const handleAddLabIsin = (e) => {
    e.preventDefault();
    if (!labInput.trim()) return;
    const isin = labInput.trim().toUpperCase();
    if (!labIsins.includes(isin)) {
      setLabIsins([...labIsins, isin]);
    }
    setLabInput('');
  };

  const handleAddMultipleLabIsins = (ids = [], replace = false) => {
    const cleaned = ids.map((x) => String(x || '').trim().toUpperCase()).filter(Boolean);
    if (cleaned.length === 0) return;
    setLabIsins((prev) => {
      const next = replace ? Array.from(new Set(cleaned)) : Array.from(new Set([...prev, ...cleaned]));
      return next;
    });
  };

  const handleRemoveLabIsin = (isin) => {
    setLabIsins(labIsins.filter(i => i !== isin));
  };

  // ─── Scenarios: Save / Load / Delete ───────────────────────────────────────
  const fetchSavedScenarios = useCallback(() => {
    if (!currentUser) return Promise.resolve();
    return fetch('/api/lab/scenarios', { headers: authHeaders() })
      .then(async (res) => {
        if (!res.ok) { console.warn('fetchSavedScenarios: backend not ready (status', res.status, ')'); return; }
        const data = await res.json();
        setSavedScenarios(Array.isArray(data) ? data : []);
      })
      .catch((e) => console.error('fetchSavedScenarios:', e));
  }, [currentUser]);

  useEffect(() => {
    if (activeTab === 'lab' && currentUser) {
      fetchSavedScenarios();
    }
  }, [activeTab, currentUser, fetchSavedScenarios]);

  const clearActiveScenario = useCallback(() => {
    setActiveScenarioId(null);
    setActiveScenarioName('');
  }, []);

  const openSaveScenarioDialog = (preferredMode = null) => {
    if (checkStale()) return;
    if (!Array.isArray(labIsins) || labIsins.length === 0) {
      alert('请先添加至少一项资产后再保存方案。');
      return;
    }
    const activeMatch =
      activeScenarioId != null
        ? savedScenarios.find((s) => Number(s.id) === Number(activeScenarioId))
        : null;
    if ((preferredMode === 'update' && savedScenarios.length > 0) || (preferredMode == null && activeMatch)) {
      const target = activeMatch || savedScenarios[0];
      setSaveMode('update');
      setSaveTargetId(target.id);
      setScenarioName(target.name || activeScenarioName || '');
    } else {
      setSaveMode('new');
      setSaveTargetId(savedScenarios[0]?.id ?? null);
      if (!scenarioName.trim() && clientInfo?.name) {
        setScenarioName(`${clientInfo.name} · ${clientInfo.basket_title || '配置方案'}`);
      }
    }
    setSaveDialogOpen(true);
  };

  const handleSaveScenario = async () => {
    if (checkStale()) return;
    const trimmedName = scenarioName.trim();
    if (!Array.isArray(labIsins) || labIsins.length === 0 || !trimmedName) return;
    setScenarioSaving(true);
    try {
      const target = labData ? labData[labData.mc_target_label] : null;
      const mc = labData?.monte_carlo;
      const optimizerWeightsPct = target?.allocations
        ? Object.fromEntries(
            Object.entries(target.allocations).map(([isin, w]) => [isin, Number((w * 100).toFixed(2))])
          )
        : Object.fromEntries(
            labIsins.map((id) => [id, Number((100 / Math.max(1, labIsins.length)).toFixed(2))])
          );
      const weightsPayload = labMode === 'auto' ? optimizerWeightsPct : labCustomWeights;
      const summary = {
        expected_return: target?.expected_return ?? labData?.expected_return ?? null,
        volatility: target?.volatility ?? labData?.volatility ?? null,
        sharpe_ratio: target?.sharpe_ratio ?? labData?.sharpe_ratio ?? null,
        dividend_yield: target?.dividend_yield ?? labData?.dividend_yield ?? null,
        irr_p50: mc?.irr?.p50 ?? null,
        irr_p10: mc?.irr?.p10 ?? null,
        irr_p90: mc?.irr?.p90 ?? null,
        success_rate: mc?.success_rate ?? null,
        payment_rate: mc?.payment_rate ?? null,
        balance_drawdown: mc?.balance_drawdown ?? null,
        solvency_rate: mc?.solvency_rate ?? null,
        drawdown: mc?.drawdown ?? null,
        combined_drawdown: mc?.combined_drawdown ?? null,
        insurance_stats: mc?.insurance_stats ?? null,
        asset_stats: labData?.asset_stats ?? null,
        portfolio_diagnostics: labData?.portfolio_diagnostics ?? null,
        capital: labMcSettings.capital,
        withdrawal: labMcSettings.withdrawal,
        years: labMcSettings.years,
      };
      const payload = {
        name: trimmedName,
        assets: labIsins,
        custom_weights: weightsPayload,
        mc_settings: labMcSettings,
        summary,
        chart_data: mc?.chart || [],
        base_currency: labBaseCurrency || 'USD',
        days_back: labDaysBack,
        max_weight: labMaxWeight,
        lab_mode: labMode,
        ilp_enabled: ilpEnabled,
        ilp_config: ilpEnabled ? ilpConfig : null,
        insurance_enabled: insuranceEnabled,
        insurance_plan: insuranceEnabled ? insurancePlan : null,
        insurance_alpha_low: insuranceEnabled ? insuranceAlphaLow : null,
        insurance_alpha_high: insuranceEnabled ? insuranceAlphaHigh : null,
        client_info: effectiveClientInfo || null,
        ai_narrative: reportNarrative || null,
        stress_test: stressTestData || null,
      };

      const isUpdate = saveMode === 'update' && saveTargetId != null;
      const res = await fetch(
        isUpdate ? `/api/lab/scenarios/${saveTargetId}` : '/api/lab/scenarios/save',
        {
          method: isUpdate ? 'PUT' : 'POST',
          headers: { 'Content-Type': 'application/json', ...authHeaders() },
          body: JSON.stringify(payload),
        }
      );
      if (!res.ok) throw new Error(await res.text());
      const saved = await res.json().catch(() => ({}));
      if (isUpdate) {
        setActiveScenarioId(Number(saveTargetId));
        setActiveScenarioName(trimmedName);
      } else if (saved?.id != null) {
        setActiveScenarioId(Number(saved.id));
        setActiveScenarioName(saved.name || trimmedName);
      }
      setSaveDialogOpen(false);
      fetchSavedScenarios();
      alert(isUpdate ? '✅ 方案已更新保存！' : '✅ 新方案已保存！');
    } catch (e) {
      alert('保存失败: ' + e.message);
    } finally {
      setScenarioSaving(false);
    }
  };

  const handleSaveReportToScenario = async (narrativeOverride = null, options = { silent: false }) => {
    if (checkStale()) return;
    const nextNarrative = narrativeOverride !== null ? narrativeOverride : reportNarrative;
    if (narrativeOverride !== null) {
      setReportNarrative(narrativeOverride);
    }
    if (activeScenarioId != null) {
      setScenarioSaving(true);
      try {
        const res = await fetch(`/api/lab/scenarios/${activeScenarioId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', ...authHeaders() },
          body: JSON.stringify({
            client_info: effectiveClientInfo || null,
            ai_narrative: nextNarrative || null,
            stress_test: stressTestData || null,
          }),
        });
        if (!res.ok) throw new Error(await res.text());
        fetchSavedScenarios();
        return { saved: true, scenarioName: activeScenarioName };
      } catch (e) {
        if (!options?.silent) {
          alert('保存报告失败: ' + e.message);
        }
        return { saved: false, error: e.message };
      } finally {
        setScenarioSaving(false);
      }
    }
    if (!options?.silent) {
      openSaveScenarioDialog('new');
    }
    return { saved: false, prompted: !options?.silent };
  };

  const handleLoadScenario = async (id) => {
    try {
      const res = await fetch(`/api/lab/scenarios/${id}`, { headers: authHeaders() });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();

      const rawSettings = data.mc_settings || data.settings || {};
      const cleanMcSettings = {};
      Object.entries(rawSettings).forEach(([k, v]) => {
        if (!k.startsWith('_')) cleanMcSettings[k] = v;
      });
      const mergedMcSettings = {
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
        cma_mode: 'forward_looking',
        ...cleanMcSettings,
      };

      const assets = Array.isArray(data.assets) ? data.assets : [];
      const rawWeights = data.weights || data.custom_weights || {};
      const uiWeights = {};
      const normAllocations = {};
      const weightSum = Object.values(rawWeights).reduce((s, v) => s + (parseFloat(v) || 0), 0);
      Object.entries(rawWeights).forEach(([isin, val]) => {
        const num = parseFloat(val) || 0;
        if (weightSum <= 1.5 && weightSum > 0) {
          uiWeights[isin] = Number((num * 100).toFixed(2));
          normAllocations[isin] = num;
        } else {
          uiWeights[isin] = num;
          normAllocations[isin] = weightSum > 0 ? num / weightSum : num / 100;
        }
      });

      const rawChart = data.chart_data || data.chart || [];
      const chartData = Array.isArray(rawChart) ? rawChart : [];
      const summary = data.summary || {};

      revision.current++;
      restoring.current = true;
      setStale(false);
      // Restore assets, weights, settings
      setLabIsins(assets);
      setLabCustomWeights(uiWeights);
      setLabMode('custom');
      setLabMcSettings(mergedMcSettings);
      if (data.base_currency) setLabBaseCurrency(data.base_currency);
      if (data.days_back) setLabDaysBack(Number(data.days_back));
      setActiveScenarioId(Number(data.id));
      setActiveScenarioName(data.name || '');
      setCopiedPortfolioBanner(null);
      setClientInfo(data.client_info || null);
      if (setActiveRiskConstraint) {
        const rp = data.client_info?.risk_profile;
        setActiveRiskConstraint(rp ? extractFisConstraints(rp) : null);
      }
      setReportNarrative(data.ai_narrative || null);
      setStressTestData(data.stress_test || null);
      // Restore chart data into labData structure
      setLabData({
        ...summary,
        asset_stats: summary.asset_stats || {},
        portfolio_diagnostics: summary.portfolio_diagnostics || null,
        mc_target_label: 'custom_portfolio',
        custom_portfolio: {
          allocations: normAllocations,
          expected_return: summary.expected_return ?? 0,
          volatility: summary.volatility ?? 0,
          sharpe_ratio: summary.sharpe_ratio ?? 0,
          dividend_yield: summary.dividend_yield ?? 0,
        },
        monte_carlo: {
          chart: chartData,
          irr: {
            p50: summary.irr_p50,
            p10: summary.irr_p10,
            ...(summary.irr_p90 !== undefined ? { p90: summary.irr_p90 } : {}),
          },
          success_rate: summary.success_rate ?? null,
          solvency_rate: summary.solvency_rate ?? null,
          payment_rate: summary.payment_rate ?? null,
          balance_drawdown: summary.balance_drawdown ?? null,
          drawdown: summary.drawdown ?? null,
          combined_drawdown: summary.combined_drawdown ?? null,
          insurance_stats: summary.insurance_stats ?? null,
        },
        _restored_from: data.name,
      });
      // ── 恢复 ILP 投连险配置 ──────────────────────────────────────────────
      const ilpEn = data.ilp_enabled ?? rawSettings._ilp_enabled;
      const ilpCfg = data.ilp_config ?? rawSettings._ilp_config;
      if (ilpEn != null) {
        setIlpEnabled(!!ilpEn);
        if (ilpCfg) setIlpConfig(ilpCfg);
      } else {
        setIlpEnabled(false);
      }
      // ── 恢复储蓄险配置 ──────────────────────────────────────────────────
      const insEn = data.insurance_enabled ?? rawSettings._ins_enabled;
      const insPlan = data.insurance_plan ?? rawSettings._ins_plan;
      const insLow = data.insurance_alpha_low ?? rawSettings._ins_alpha_low;
      const insHigh = data.insurance_alpha_high ?? rawSettings._ins_alpha_high;
      if (insEn != null) {
        setInsuranceEnabled(!!insEn);
        if (insPlan) setInsurancePlan(insPlan);
        if (insLow != null) setInsuranceAlphaLow(insLow);
        if (insHigh != null) setInsuranceAlphaHigh(insHigh);
      } else {
        setInsuranceEnabled(false);
      }
      setScenariosDrawer(false);
    } catch (e) {
      alert('加载失败: ' + e.message);
    }
  };

  const handleDeleteScenario = async (id) => {
    if (!window.confirm('确认删除此方案？此操作不可撤销。')) return;
    await fetch(`/api/lab/scenarios/${id}`, { method: 'DELETE', headers: authHeaders() });
    if (Number(id) === Number(activeScenarioId)) {
      clearActiveScenario();
    }
    fetchSavedScenarios();
  };

  const handleRenameScenario = async (id, newName) => {
    try {
      const res = await fetch(`/api/lab/scenarios/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ name: newName })
      });
      if (!res.ok) throw new Error("Rename failed");
      if (Number(id) === Number(activeScenarioId)) {
        setActiveScenarioName(String(newName || '').trim());
      }
      fetchSavedScenarios();
    } catch (e) {
      alert('重命名失败: ' + e.message);
    }
  };

  const handleNewBlankStrategy = () => {
    setClientInfo(null);
    setActiveRiskConstraint?.(null);
    setStressTestData(null);
    setLabIsins([]);
    setLabCustomWeights({});
    setLabData(null);
    setLabError(null);
    setLabMode('custom');
    clearActiveScenario();
    setCopiedPortfolioBanner(null);
    setScenarioName('');
    setReportNarrative(null);
  };
  // ───────────────────────────────────────────────────────────────────────────

  const handleRunLabAnalysis = async () => {

    if (labIsins.length < 1) {
      setLabError("Please add at least 1 asset to analyze.");
      return;
    }
    if (labMode === 'auto' && labIsins.length < 2) {
      setLabError("Please add at least 2 ISINs to run auto-optimization, or switch to Custom Weights.");
      return;
    }
    
    let submitCustomWeights = null;
    if (labMode === 'custom') {
      const sum = labIsins.reduce((acc, isin) => acc + (parseFloat(labCustomWeights[isin]) || 0), 0);
      if (!isLabReady) {
        setLabError(`Custom weights must sum to exactly 100%. Currently: ${sum.toFixed(1)}%`);
        return;
      }
      submitCustomWeights = {};
      labIsins.forEach(isin => {
        submitCustomWeights[isin] = (parseFloat(labCustomWeights[isin]) || 0) / 100;
      });
    }

    const request = ++revision.current;
    setStressTestData(null);
    setLabLoading(true);
    setLabError(null);
    try {
      const payload = { 
        isins: labIsins, 
        days_back: labDaysBack, 
        max_weight: labMode === 'auto' ? labMaxWeight : 1.0,
        risk_free_rate: 0.04,
        mc_capital: Number(labMcSettings.capital),
        mc_contribution: Number(labMcSettings.contribution),
        mc_contribution_start: Number(labMcSettings.contribution_start),
        mc_contribution_years: Number(labMcSettings.contribution_years),
        mc_withdrawal: Number(labMcSettings.withdrawal),
        mc_withdrawal_start: Number(labMcSettings.withdrawal_start),
        mc_withdrawal_end: Number(labMcSettings.withdrawal_end),
        mc_withdrawal_2: Number(labMcSettings.withdrawal_2 || 0),
        mc_withdrawal_start_2: Number(labMcSettings.withdrawal_start_2 || 1),
        mc_withdrawal_end_2: Number(labMcSettings.withdrawal_end_2 || 100),
        mc_withdrawal_inflation: labMcSettings.withdrawal_inflation,
        mc_years: Number(labMcSettings.years),
        mc_target: Number(labMcSettings.target),
        mc_stress: labMcSettings.stress,
        // 通胀按「百分数」透传（2.5 表示 2.5%），后端统一除以 100；
        // 之前这里也除了一次，等于按 0.025% 折现，真实购买力曲线失真。
        mc_inflation: Number(labMcSettings.inflation),
        cma_mode: labMcSettings.cma_mode || 'forward_looking',
        rebalance_mode: labMcSettings.rebalance_mode || 'annual',
        regime_scenario: labMcSettings.regime_scenario || 'baseline',
        base_currency: labBaseCurrency || 'USD',
        _ts: Date.now() // Bust cache
      };
      
      if (insuranceEnabled && insurancePlan) {
        payload.insurance_plan = insurancePlan.years.map(y => ({
          year:           y.year,
          guaranteed_cv:  y.guaranteed_cv,
          non_guaranteed: y.non_guaranteed,
          withdrawal:     y.withdrawal,
          total_cv_base:  y.total_cv_base,
        }));
        payload.insurance_alpha_low  = insuranceAlphaLow;
        payload.insurance_alpha_high = insuranceAlphaHigh;
        payload.insurance_label      = insurancePlan.policy_name || "储蓄分红险";
      }

      if (submitCustomWeights) payload.custom_weights = submitCustomWeights;
      
      const result = await fetchLabAnalyze(payload, {
        'Content-Type': 'application/json',
        ...authHeaders(),
      });
      if (request !== revision.current) return;
      setStale(false);
      setLabData(result);

      // Fire historical stress-test replay asynchronously on target allocations
      const targetPf = result[result.mc_target_label] || result.custom_portfolio || result.max_sharpe;
      if (targetPf?.allocations) {
        fetch('/api/quant/stress-test', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...authHeaders() },
          body: JSON.stringify({ allocations: targetPf.allocations, currency: labBaseCurrency || 'USD' }),
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((st) => { if (revision.current === request) setStressTestData(st); })
          .catch(() => { if (revision.current === request) setStressTestData(null); });
      }
    } catch (err) {
      setLabError(err.message);
    } finally {
      setLabLoading(false);
    }
  };

  const applyLabTemplate = (isins, specificWeights = null) => {
    setCopiedPortfolioBanner(null);
    setReportNarrative(null);
    setLabMode('custom'); // 套用模板意味着由模板给出权重
    setLabIsins(isins);
    if (specificWeights) {
      setLabCustomWeights(specificWeights);
    } else {
      const base = Math.floor(10000 / isins.length);
      const weights = {};
      isins.forEach((isin, i) => {
        weights[isin] = (base + (i < 10000 % isins.length ? 1 : 0)) / 100;
      });
      setLabCustomWeights(weights);
    }
  };

  return {
    labIsins,
    setLabIsins,
    labInput,
    setLabInput,
    labData: displayedData,
    setLabData,
    labLoading,
    setLabLoading,
    labError,
    setLabError,
    labDaysBack,
    setLabDaysBack,
    labBaseCurrency,
    setLabBaseCurrency,
    stressTestData,
    setStressTestData,
    copiedPortfolioBanner,
    setCopiedPortfolioBanner,
    labMaxWeight,
    setLabMaxWeight,
    labMode,
    setLabMode,
    labCustomWeights,
    setLabCustomWeights,
    insuranceEnabled,
    setInsuranceEnabled,
    insurancePlan,
    setInsurancePlan,
    insuranceAlphaLow,
    setInsuranceAlphaLow,
    insuranceAlphaHigh,
    setInsuranceAlphaHigh,
    labMcSettings,
    setLabMcSettings,
    labTab,
    setLabTab,
    showLabDebug,
    setShowLabDebug,
    labChartFontSize,
    setLabChartFontSize,
    reportLoading,
    setReportLoading,
    reportModalOpen,
    setReportModalOpen,
    briefReportOpen,
    setBriefReportOpen,
    clientInfoModalOpen,
    setClientInfoModalOpen,
    clientInfo: effectiveClientInfo,
    setClientInfo,
    reportNarrative,
    setReportNarrative,
    handleSaveReportToScenario,
    showMcDoc,
    setShowMcDoc,
    scenariosDrawer,
    setScenariosDrawer,
    savedScenarios,
    setSavedScenarios,
    saveDialogOpen,
    setSaveDialogOpen,
    scenarioName,
    setScenarioName,
    scenarioSaving,
    activeScenarioId,
    activeScenarioName,
    saveMode,
    setSaveMode,
    saveTargetId,
    setSaveTargetId,
    openSaveScenarioDialog,
    clearActiveScenario,
    setScenarioSaving,
    ilpEnabled,
    setIlpEnabled,
    ilpConfig,
    setIlpConfig,
    ilpEnrollmentModalOpen,
    setIlpEnrollmentModalOpen,
    labSum,
    isLabReady,
    handleGenerateReport,
    handleClientInfoConfirm,
    handleClientInfoSkip,
    handleGenerateWordReport,
    handleAddLabIsin,
    handleAddMultipleLabIsins,
    handleRemoveLabIsin,
    fetchSavedScenarios,
    handleSaveScenario,
    handleNewBlankStrategy,
    handleLoadScenario,
    handleDeleteScenario,
    handleRenameScenario,
    handleRunLabAnalysis,
    applyLabTemplate,
  };
}
