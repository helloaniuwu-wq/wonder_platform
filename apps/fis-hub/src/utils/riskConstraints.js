/**
 * Wonder Behavioral Risk Profiler v2.0 与 FIS Hub 联动工具函数
 * - 统一解析后端 risk_profiles 行对象与离线导出的 wonder-risk-profiler-v2.0 JSON
 * - 策略实验室实测指标 vs 客户风险红线体检对照
 * - 映射到 AdvisoryView 智能配置参数
 */

export const LEVEL_LABELS = {
  1: 'L1 保守防御型',
  2: 'L2 稳健现金流型',
  3: 'L3 平衡复利型',
  4: 'L4 成长进取型',
  5: 'L5 积极权益型',
};

export const WARNING_LABELS = {
  GAP_EXPECTATION: '预期错配预警',
  PAPER_LONG_TERM: '伪长期主义者预警',
  HIDDEN_DOUBLE_BETA: '隐性双倍高波动预警',
  CONCENTRATED_EXTERNAL: '外部资产重复暴露预警',
  FOMO_DEFECTOR: '牛市踏空漂移预警',
  SPOUSAL_VETO: '家庭否决权陷阱预警',
  TRIANGLE_GREED: '三角贪心 / 亏损域冲动预警',
};

const LEVEL_TO_ADVISORY_TIER = {
  1: 'conservative',
  2: 'moderate_conservative',
  3: 'balanced',
  4: 'growth',
  5: 'aggressive',
};

export const PACT_LABELS = {
  PREEMPTIVE_LOW_VOL: '事前防线优先（低波上限）',
  TRANSPARENT_ATTRIBUTION: '透明归因复盘',
  COOLING_72H: '72 小时冷静刹车契约',
  RULE_BASED_REBALANCE: '纪律再平衡执行',
};

/**
 * 从云端记录或导出的 JSON 提取标准化 fis_lab_constraints 与元信息
 */
export function extractFisConstraints(recordOrJson) {
  if (!recordOrJson || typeof recordOrJson !== 'object') return null;

  const isDbRow =
    'payload' in recordOrJson || 'effective_level' in recordOrJson || 'respondent_name' in recordOrJson;
  const payload =
    recordOrJson.payload && typeof recordOrJson.payload === 'object'
      ? recordOrJson.payload
      : recordOrJson;

  const fc =
    payload.fis_lab_constraints && typeof payload.fis_lab_constraints === 'object'
      ? payload.fis_lab_constraints
      : {};
  const axes = payload.axes && typeof payload.axes === 'object' ? payload.axes : {};
  const ipsPrefill =
    payload.ips_prefill && typeof payload.ips_prefill === 'object' ? payload.ips_prefill : {};

  const effLevel = Number(
    fc.effective_level ?? recordOrJson.effective_level ?? axes?.effective?.level ?? 0
  );
  if (!Number.isFinite(effLevel) || effLevel < 1 || effLevel > 5) {
    return null;
  }

  const defaultVolMap = { 1: [2, 4], 2: [4, 6], 3: [7, 10], 4: [11, 14], 5: [15, 22] };
  const defaultDdMap = { 1: 5, 2: 10, 3: 16, 4: 25, 5: 35 };
  const defaultEqMap = { 1: 15, 2: 35, 3: 60, 4: 80, 5: 100 };
  const defVol = defaultVolMap[effLevel] || [7, 10];

  const warnings = Array.isArray(fc.warnings)
    ? fc.warnings
    : Array.isArray(recordOrJson.warnings)
    ? recordOrJson.warnings
    : Array.isArray(payload.warnings)
    ? payload.warnings
    : [];

  return {
    id: recordOrJson.id || (isDbRow ? '' : 'LOCAL-JSON'),
    respondent_name:
      recordOrJson.respondent_name ||
      recordOrJson.client_name ||
      payload.respondent_name ||
      '未命名问卷档案',
    contact: recordOrJson.contact || '',
    note: recordOrJson.note || '',
    created_at: recordOrJson.created_at || payload.assessed_at || '',
    effective_level: effLevel,
    effective_label: axes?.effective?.label || LEVEL_LABELS[effLevel] || `L${effLevel}`,
    capacity_level: Number(recordOrJson.capacity_level ?? axes?.capacity?.level ?? effLevel),
    capacity_score: Number(recordOrJson.capacity_score ?? axes?.capacity?.score ?? 0),
    tolerance_level: Number(recordOrJson.tolerance_level ?? axes?.tolerance?.level ?? effLevel),
    tolerance_score: Number(recordOrJson.tolerance_score ?? axes?.tolerance?.score ?? 0),
    required_level: Number(recordOrJson.required_level ?? axes?.required?.level ?? effLevel),
    ips_b3_tier: fc.ips_b3_tier || axes?.effective?.ips_b3_tier || (effLevel <= 2 ? '低档' : effLevel === 3 ? '中档' : '高档'),
    max_equity_pct: Number(fc.max_equity_pct ?? defaultEqMap[effLevel] ?? 60),
    horizon_equity_cap_pct: Number(
      fc.horizon_equity_cap_pct ?? recordOrJson.horizon_cap_pct ?? ipsPrefill.B5_horizon_equity_cap_pct ?? 60
    ),
    horizon_years_min: Number(fc.horizon_years_min ?? 5),
    target_vol_min_pct: Number(fc.target_vol_min_pct ?? defVol[0]),
    target_vol_max_pct: Number(fc.target_vol_max_pct ?? defVol[1]),
    max_drawdown_budget_pct: Number(fc.max_drawdown_budget_pct ?? defaultDdMap[effLevel] ?? 16),
    insomnia_drawdown_pct: Number(fc.insomnia_drawdown_pct ?? 20),
    underwater_tolerance_months: Number(fc.underwater_tolerance_months ?? 12),
    cashflow_mode: fc.cashflow_mode || 'ACCUMULATE',
    external_concentration: fc.external_concentration || ipsPrefill.D1_D3_external_concentration || '',
    liability_currency: fc.liability_currency || ipsPrefill.D6_liability_currency || '',
    archetype: fc.archetype || recordOrJson.archetype || payload.archetype || '',
    ips_type: fc.ips_type || recordOrJson.ips_type || ipsPrefill.ips_recommended_type || '',
    warnings,
    ips_prefill: ipsPrefill,
    raw: recordOrJson,
  };
}

/**
 * 从 X-Ray 透视结果提取权益/股票类资产权重百分比（0-100），不可用时返回 null
 */
export function extractEquityPctFromXRay(xrayData) {
  if (!xrayData || typeof xrayData !== 'object') return null;
  const classes = xrayData.asset_classes || xrayData.assetClasses;
  if (!classes || typeof classes !== 'object') return null;

  let equitySum = 0;
  let totalSum = 0;
  let foundAny = false;

  const entries = Array.isArray(classes)
    ? classes.map((item) => [item.name || item.label || item.asset_class || '', item.weight ?? item.pct ?? item.value ?? 0])
    : Object.entries(classes);

  for (const [key, rawVal] of entries) {
    const val = Number(rawVal);
    if (!Number.isFinite(val) || val < 0) continue;
    foundAny = true;
    totalSum += val;
    const k = String(key).toLowerCase();
    if (/equity|stock|股票|权益|股息|红利/.test(k)) {
      equitySum += val;
    }
  }

  if (!foundAny || totalSum <= 0) return null;
  // 若 X-Ray 输出为 0-1 小数则转为百分比
  const scale = totalSum <= 1.05 ? 100 : 1;
  return Math.round(equitySum * scale * 10) / 10;
}

/**
 * 将 StrategyLab 当前主组合指标与客户风险约束做实时体检对照
 */
export function evaluateLabAgainstConstraints({
  constraints,
  portfolioMetrics = null,
  diagnostics = null,
  xrayData = null,
}) {
  if (!constraints) return { overall: 'none', checks: [] };
  const checks = [];

  // 1. 年化波动率对照
  if (portfolioMetrics && portfolioMetrics.volatility != null) {
    const volPct = Math.round(Number(portfolioMetrics.volatility) * 1000) / 10;
    const targetMax = Number(constraints.target_vol_max_pct || 10);
    let status = 'pass';
    if (volPct > targetMax + 2) status = 'breach';
    else if (volPct > targetMax) status = 'warn';
    checks.push({
      key: 'volatility',
      label: '年化波动率',
      actual: volPct,
      actualText: `${volPct.toFixed(1)}%`,
      limitText: `${constraints.target_vol_min_pct}–${targetMax}%`,
      status,
    });
  }

  // 2. 历史最大回撤 vs 预算 / 失眠线
  if (diagnostics && diagnostics.max_drawdown != null) {
    const ddAbs = Math.round(Math.abs(Number(diagnostics.max_drawdown)) * 1000) / 10;
    const budget = Number(constraints.max_drawdown_budget_pct || 16);
    const insomnia = Number(constraints.insomnia_drawdown_pct || 20);
    let status = 'pass';
    if (ddAbs > insomnia) status = 'breach';
    else if (ddAbs > budget) status = 'warn';
    checks.push({
      key: 'drawdown',
      label: '历史最大回撤',
      actual: ddAbs,
      actualText: `-${ddAbs.toFixed(1)}%`,
      limitText: `预算 -${budget}% / 失眠线 -${insomnia}%`,
      status,
    });
  }

  // 3. 权益类仓位 vs 有效权益上限
  const equityPct = extractEquityPctFromXRay(xrayData);
  if (equityPct != null) {
    const eqMax = Number(constraints.max_equity_pct || 60);
    let status = 'pass';
    if (equityPct > eqMax + 5) status = 'breach';
    else if (equityPct > eqMax) status = 'warn';
    checks.push({
      key: 'equity',
      label: '穿透权益占比',
      actual: equityPct,
      actualText: `${equityPct.toFixed(1)}%`,
      limitText: `≤ ${eqMax}% (期限上限 ${constraints.horizon_equity_cap_pct}%)`,
      status,
    });
  }

  let overall = 'pass';
  if (checks.some((c) => c.status === 'breach')) overall = 'breach';
  else if (checks.some((c) => c.status === 'warn')) overall = 'warn';
  else if (checks.length === 0) overall = 'pending';

  return { overall, checks };
}

/**
 * 将三维风险问卷档案映射为 AdvisoryView（智能配置向导）的初始输入参数
 */
export function mapRiskProfileToAdvisoryForm(recordOrJson) {
  const c = extractFisConstraints(recordOrJson);
  if (!c) return null;

  const riskTier = LEVEL_TO_ADVISORY_TIER[c.effective_level] || 'balanced';
  const horizonYears = Math.max(1, c.horizon_years_min || 5);

  let primaryGoal = 'balanced';
  const mission = String(c.ips_prefill?.A2_return_mission || '');
  if (c.cashflow_mode === 'WITHDRAWAL' || c.cashflow_mode === 'INCOME' || /现金流|派息/.test(mission)) {
    primaryGoal = 'income';
  } else if (/保本|防守/.test(mission) || c.effective_level === 1) {
    primaryGoal = 'preservation';
  } else if (/成长/.test(mission) || c.effective_level >= 4) {
    primaryGoal = 'growth';
  }

  const warningText = c.warnings.length
    ? c.warnings.map((w) => WARNING_LABELS[w] || w).join('、')
    : '三维自洽无显著矛盾';
  const pact = PACT_LABELS[c.ips_prefill?.E4_rebalance_pact] || c.ips_prefill?.E4_rebalance_pact || '';
  const extraLines = [
    `【三维风测档案 ${c.id || ''}】有效预算 L${c.effective_level}(${c.ips_b3_tier})｜能力 L${c.capacity_level}(${c.capacity_score}分) × 心理 L${c.tolerance_level}(${c.tolerance_score}分)`,
    `【行为原型与约束】${c.archetype || '—'}｜权益硬顶 ≤${c.max_equity_pct}%｜失眠线 -${c.insomnia_drawdown_pct}%｜水下耐受 ${c.underwater_tolerance_months} 月`,
    `【行为预警雷达】${warningText}`,
    pact ? `【冷静期事前契约】${pact}` : '',
    c.note ? `【客户资金备注】${c.note}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  return {
    constraints: c,
    clientName: c.respondent_name === '未命名问卷档案' ? '' : c.respondent_name,
    manualRiskTier: riskTier,
    horizonYears,
    primaryGoal,
    extraNotes: extraLines,
  };
}

/**
 * 生成供顾问复制的 IPS 预填摘要 Markdown
 */
export function buildRiskProfileMarkdown(profile) {
  const c = extractFisConstraints(profile);
  if (!c) return '';
  const warnList = c.warnings.length
    ? c.warnings.map((w) => `- ${WARNING_LABELS[w] || w} (${w})`).join('\n')
    : '- 未触发行为与结构矛盾预警';

  return [
    `# 客户三维风险问卷档案 · ${c.id}`,
    `- **客户称呼**：${c.respondent_name}`,
    `- **联系方式**：${c.contact || '—'}`,
    `- **资金备注**：${c.note || '—'}`,
    `- **测评时间**：${c.created_at || '—'}`,
    '',
    '## 一、三轴分离与有效预算',
    `- **有效风险预算 (B3)**：**L${c.effective_level}**（${c.ips_b3_tier}）`,
    `- **客观承受能力 (B2)**：L${c.capacity_level}（${c.capacity_score} 分）`,
    `- **主观心理容忍 (B1)**：L${c.tolerance_level}（${c.tolerance_score} 分）`,
    `- **收益期望强度**：L${c.required_level}`,
    `- **期限权益硬顶 (B5)**：≤ ${c.horizon_equity_cap_pct}%（有效权益上限 ≤ ${c.max_equity_pct}%）`,
    `- **行为原型 / IPS 分型**：${c.archetype || '—'} / ${c.ips_type || '—'}`,
    '',
    '## 二、实验室约束参数',
    `- **目标波动区间**：${c.target_vol_min_pct}%–${c.target_vol_max_pct}%`,
    `- **回撤预算 / 情绪失眠线**：-${c.max_drawdown_budget_pct}% / -${c.insomnia_drawdown_pct}%`,
    `- **水下回撤耐受**：${c.underwater_tolerance_months} 个月`,
    `- **现金流方向**：${c.cashflow_mode}`,
    '',
    '## 三、行为矛盾预警雷达',
    warnList,
  ].join('\n');
}

/**
 * 生成风险问卷档案批量导出 CSV（带 UTF-8 BOM）
 */
export function buildRiskProfilesCsv(profiles = []) {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const header = [
    '档案编号',
    '客户称呼',
    '联系方式',
    '绑定系统客户',
    '有效档位',
    'IPS档位',
    '能力分',
    '心理分',
    '期望档位',
    '期限权益上限%',
    '行为原型',
    'IPS分类',
    '预警代码',
    '资金备注',
    '提交时间',
  ];
  const rows = profiles.map((p) => [
    p.id,
    p.respondent_name,
    p.contact || p.email,
    p.client_name || '',
    `L${p.effective_level}`,
    p.payload?.axes?.effective?.ips_b3_tier || '',
    p.capacity_score,
    p.tolerance_score,
    `L${p.required_level}`,
    p.horizon_cap_pct,
    p.archetype,
    p.ips_type,
    Array.isArray(p.warnings) ? p.warnings.join('|') : '',
    p.note,
    p.created_at,
  ]);
  return '\uFEFF' + [header, ...rows].map((r) => r.map(esc).join(',')).join('\r\n');
}

/**
 * 构建用于报告正文、AI 撰写上下文与 Word 导出的标准化三维风险问卷摘要
 */
export function buildRiskProfileReportContext(recordOrConstraint, constraintEval = null) {
  if (!recordOrConstraint || typeof recordOrConstraint !== 'object') return null;

  const isAlreadyExtracted =
    'effective_level' in recordOrConstraint &&
    'max_equity_pct' in recordOrConstraint &&
    'ips_prefill' in recordOrConstraint &&
    !('payload' in recordOrConstraint);

  const c = isAlreadyExtracted
    ? recordOrConstraint
    : extractFisConstraints(recordOrConstraint);
  if (!c) return null;

  const rawWarnings = Array.isArray(c.warnings) ? c.warnings : [];
  const warningLabels = rawWarnings.map((w) => WARNING_LABELS[w] || w);
  const pactCode = String(c.ips_prefill?.E4_rebalance_pact || c.rebalance_pact || '').trim();
  const pactLabel = pactCode ? (PACT_LABELS[pactCode] || pactCode) : '';

  const out = {
    id: String(c.id || ''),
    respondent_name: String(c.respondent_name || '未命名问卷档案'),
    assessed_at: String(c.created_at || c.assessed_at || ''),
    effective_level: Number(c.effective_level),
    effective_label: String(c.effective_label || LEVEL_LABELS[c.effective_level] || `L${c.effective_level}`),
    ips_b3_tier: String(c.ips_b3_tier || ''),
    capacity_level: Number(c.capacity_level || c.effective_level),
    capacity_score: Number(c.capacity_score || 0),
    tolerance_level: Number(c.tolerance_level || c.effective_level),
    tolerance_score: Number(c.tolerance_score || 0),
    required_level: Number(c.required_level || c.effective_level),
    archetype: String(c.archetype || ''),
    ips_type: String(c.ips_type || ''),
    max_equity_pct: Number(c.max_equity_pct),
    horizon_equity_cap_pct: Number(c.horizon_equity_cap_pct),
    horizon_years_min: Number(c.horizon_years_min || 5),
    target_vol_min_pct: Number(c.target_vol_min_pct),
    target_vol_max_pct: Number(c.target_vol_max_pct),
    max_drawdown_budget_pct: Number(c.max_drawdown_budget_pct),
    insomnia_drawdown_pct: Number(c.insomnia_drawdown_pct),
    underwater_tolerance_months: Number(c.underwater_tolerance_months),
    cashflow_mode: String(c.cashflow_mode || 'ACCUMULATE'),
    warnings: rawWarnings,
    warning_labels: warningLabels,
    rebalance_pact: pactCode,
    rebalance_pact_label: pactLabel,
    external_concentration: String(c.external_concentration || ''),
    note: String(c.note || ''),
  };

  if (constraintEval && typeof constraintEval === 'object' && Array.isArray(constraintEval.checks)) {
    out.compliance_eval = {
      overall: constraintEval.overall || 'pending',
      checks: constraintEval.checks.map((chk) => ({
        key: chk.key,
        label: chk.label,
        actualText: chk.actualText,
        limitText: chk.limitText,
        status: chk.status,
      })),
    };
  }

  return out;
}
