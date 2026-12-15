/**
 * FIS Strategy Lab 标准化数据槽报告模板引擎 (L0–L5 框架对齐版)
 * 所有 Web 6章 IPS、2页客户简报与 AI/Word 生成均从此单一结构化模板读取填槽字段，
 * 彻底消除写死过时利率文稿，保持与量化引擎实时输出 100% 一致。
 */
import { getCurrencySymbol } from './currency';

export const ASSET_ROLE_META = {
  core: {
    label: '核心增长宽基',
    badge: 'forest',
    rationale: '锚定全球核心生产率与长期权益复利，构建组合长期跑赢通胀的主干敞口',
  },
  value_income: {
    label: '价值与红利压舱',
    badge: 'bronze',
    rationale: '以低估值倍数与内生派息降低成长估值集中风险，并在熊市中贡献稳定现金垫',
  },
  growth_satellite: {
    label: '高弹性成长卫星',
    badge: 'slate',
    rationale: '按风险预算小比例配置高景气成长或新兴市场卫星，捕捉非对称上行赔率',
  },
  stabilizer: {
    label: '久期与抗通胀防线',
    badge: 'info',
    rationale: '在增长放缓与降息周期提供久期资本利得，并以 TIPS 对冲二次通胀尾部冲击',
  },
  cash_buffer: {
    label: '超短债流动性弹药',
    badge: 'muted',
    rationale: '近零利率久期锁死近期刚性现金流安全垫，兼作深蹲市况下的逆向补仓预备金',
  },
  real_asset: {
    label: '实物与抗滞胀对冲',
    badge: 'bronze',
    rationale: '与传统股债维持低相关性，专职防范滞胀再加息与法币购买力冲击',
  },
};

export function inferAssetRoleKey(isin, stats = {}) {
  if (stats?.asset_role && ASSET_ROLE_META[stats.asset_role]) {
    return stats.asset_role;
  }
  const upper = String(isin || '').toUpperCase();
  const ac = String(stats?.asset_class || '').toLowerCase();
  const name = String(stats?.name || '').toLowerCase();
  if (
    ac.includes('现金') ||
    ac.includes('货币') ||
    ac.includes('cash') ||
    /(BIL|SGOV|IB01|IB0D|SHV|TBIL)/.test(upper) ||
    name.includes('0-1yr')
  ) {
    return 'cash_buffer';
  }
  if (
    ac.includes('黄金') ||
    ac.includes('商品') ||
    ac.includes('gold') ||
    ac.includes('reit') ||
    /(GLD|IAU|SGLD|IGLN|VNQ)/.test(upper)
  ) {
    return 'real_asset';
  }
  if (
    ac.includes('债') ||
    ac.includes('固收') ||
    ac.includes('bond') ||
    ac.includes('fixed') ||
    /(AGG|BND|TLT|IEF|TIP|IDTP|VDTA|VDTY|DTLA|CBU0)/.test(upper)
  ) {
    return 'stabilizer';
  }
  if (
    ac.includes('红利') ||
    ac.includes('高股息') ||
    ac.includes('价值') ||
    /(SCHD|VYM|VHYA|VHYL|IWVL|JEPI|JEPQ)/.test(upper)
  ) {
    return 'value_income';
  }
  if (/(QQQ|QQQM|CNDX|XNAS|SMH|VWO|VFEA)/.test(upper) || name.includes('nasdaq') || name.includes('tech')) {
    return 'growth_satellite';
  }
  return 'core';
}

export function formatSampleConfidenceMeta(stats = {}) {
  const conf = stats?.sample_confidence;
  const yrs = stats?.real_years != null ? Number(stats.real_years) : null;
  if (conf === 'high') {
    return {
      level: 'high',
      dot: '🟢',
      text: yrs != null ? `跨周期实盘 (${yrs.toFixed(1)}年)` : '跨周期实盘 (≥10年)',
    };
  }
  if (conf === 'medium') {
    return {
      level: 'medium',
      dot: '🟡',
      text: yrs != null ? `单周期校准 (${yrs.toFixed(1)}年)` : '单周期校准 (3–9年)',
    };
  }
  if (conf === 'low') {
    return {
      level: 'low',
      dot: '🔴',
      text: stats?.is_proxy ? '代理基准先验锚定' : yrs != null ? `短样本先验 (${yrs.toFixed(1)}年)` : '短样本先验',
    };
  }
  return { level: 'medium', dot: '🟡', text: '标准样本校准' };
}

export function buildStructuredLabReport({
  labData,
  labMcSettings = {},
  baseCurrency = 'USD',
  clientInfo = null,
  riskProfile = null,
  availableStress = [],
} = {}) {
  const currency = baseCurrency || labData?.base_currency || 'USD';
  const sym = getCurrencySymbol(currency);
  const mc = labData?.monte_carlo || {};
  const chart = Array.isArray(mc.chart) ? mc.chart : [];
  const lastPt = chart[chart.length - 1] || {};
  const settings = labMcSettings || {};
  const capital = Number(settings.capital || 1000000);
  const years = Number(settings.years || lastPt.year || 15);
  const inflationPct = Number(settings.inflation || 0);
  const cmaMode = labData?.cma_mode || settings.cma_mode || 'forward_looking';

  const CMA_LABELS = {
    forward_looking: '跨周期宏观估值与久期校准 CMA',
    shrunk: '历史与长期均值折中收缩 CMA',
    ltcma: '保守百年长期均值先验 (LTCMA)',
    raw: '纯历史样本线性口径',
  };
  const cmaLabel = CMA_LABELS[cmaMode] || CMA_LABELS.forward_looking;

  const targetKey = labData?.mc_target_label || (labData?.custom_portfolio ? 'custom_portfolio' : labData?.all_regime ? 'all_regime' : 'max_sharpe');
  const targetPf = labData?.[targetKey] || labData?.custom_portfolio || labData?.all_regime || labData?.max_sharpe || {};

  const p50 = Number(lastPt.combined_p50 ?? lastPt.p50 ?? capital);
  const p10 = Number(lastPt.combined_p10 ?? lastPt.p10 ?? capital);
  const p90 = Number(lastPt.combined_p90 ?? lastPt.p90 ?? capital);
  const realP50 = lastPt.combined_real_p50 ?? lastPt.real_p50 ?? (inflationPct > 0 ? Math.round(p50 / Math.pow(1 + inflationPct / 100, years)) : p50);

  const intra = mc.intraday_drawdown || mc.drawdown || { p10: -0.2, p50: -0.12, p90: -0.05 };
  const intraP50Pct = Math.round(Math.abs(intra.p50 || 0) * 1000) / 10;
  const intraP10Pct = Math.round(Math.abs(intra.p10 || 0) * 1000) / 10;
  const intraAmount = intra.p50_amount != null ? Number(intra.p50_amount) : Math.round(capital * (intraP50Pct / 100));

  const annualDd = mc.drawdown || { p10: -0.2, p50: -0.1, p90: -0.04 };
  const annualDdP50Pct = Math.round(Math.abs(annualDd.p50 || 0) * 1000) / 10;
  const annualDdP10Pct = Math.round(Math.abs(annualDd.p10 || 0) * 1000) / 10;

  const rebCmp = mc.rebalance_comparison || null;
  const rebGain = rebCmp ? Number(rebCmp.annual_vs_hold_gain || 0) : 0;
  const rebBps = rebCmp ? Number(rebCmp.annual_vs_hold_irr_bps || 0) : 0;

  const feelLedger = {
    sym,
    currency,
    capital,
    years,
    p50: Math.round(p50),
    p10: Math.round(p10),
    p90: Math.round(p90),
    realP50: Math.round(realP50),
    irrP50Pct: Math.round((mc.irr?.p50 || 0) * 1000) / 10,
    irrP10Pct: Math.round((mc.irr?.p10 || 0) * 1000) / 10,
    solvencyPct: Math.round((mc.payment_rate ?? mc.solvency_rate ?? 1) * 1000) / 10,
    intradayDdP50Pct: intraP50Pct,
    intradayDdP10Pct: intraP10Pct,
    intradayDdAmount: intraAmount,
    annualDdP50Pct,
    annualDdP10Pct,
    rebalanceGain: Math.round(rebGain),
    rebalanceBps: rebBps,
    buyAndHoldP50: rebCmp ? Math.round(rebCmp.buy_and_hold_p50) : null,
    annualRebalanceP50: rebCmp ? Math.round(rebCmp.annual_rebalance_p50) : null,
    corridorRebalanceP50: rebCmp ? Math.round(rebCmp.corridor_rebalance_p50) : null,
  };

  // Macro clock dynamic slot
  const macro = labData?.macro_snapshot || {};
  const us10y = macro.us10y_yield != null ? Number(macro.us10y_yield) : null;
  const us3m = macro.us3m_yield != null ? Number(macro.us3m_yield) : null;
  const spreadBps = us10y != null && us3m != null ? Math.round((us10y - us3m) * 100) : null;
  const spyPctile = macro.spy_pe_pctile != null ? Number(macro.spy_pe_pctile) : null;
  const rateClause =
    us10y != null && us3m != null
      ? `依据系统实时宏观快照（${macro.as_of_date || '最新交易日'}）：10 年期美债基准收益率位于 ${us10y.toFixed(2)}%，3 个月短端利率位于 ${us3m.toFixed(2)}%（期限利差 ${spreadBps >= 0 ? '+' : ''}${spreadBps} bps）${spyPctile != null ? `，美股核心宽基 5 年估值分位处于 ${Math.round(spyPctile)}%` : ''}。`
      : '依据当前实时宏观利率与估值时钟锚点进行跨周期参数校准。';

  const statsEntries = Object.entries(labData?.asset_stats || {});
  const lowConfCount = statsEntries.filter(([, s]) => s?.sample_confidence === 'low').length;
  const medConfCount = statsEntries.filter(([, s]) => s?.sample_confidence === 'medium').length;
  const sampleBasisClause =
    lowConfCount > 0 || medConfCount > 0
      ? `针对池内 ${medConfCount} 只单周期样本标的（3–9 年）及 ${lowConfCount} 只短样本/代理序列标的，引擎已自动冻结或封顶历史收益权重，并对超额正 Alpha 施加幸存者偏差折扣，同时按久期区别定价超短债再投资衰减与中长久期债券降息资本利得空间，彻底规避“仅用过去 5 年加息周期外推未来 10 年”的后视镜失真。`
      : '组合底层资产历史轨迹完整，系统按跨周期先验权重收敛后生成协方差与蒙特卡洛路径。';

  const macroAndStrategy =
    `本方案采用「${cmaLabel}」。${rateClause}${sampleBasisClause}` +
    (clientInfo?.tactical_summary_zh
      ? ` ${clientInfo.tactical_summary_zh}`
      : ' 整体架构通过核心增长宽基、价值红利压舱与久期/通胀防线的角色分工，兼顾长期购买力复利与极端衰退/滞胀韧性。');

  const roleHoldings = Object.entries(targetPf.allocations || {})
    .filter(([, w]) => Number(w) > 0.001)
    .sort((a, b) => Number(b[1]) - Number(a[1]))
    .map(([isin, rawW]) => {
      const w = Number(rawW);
      const stats = labData?.asset_stats?.[isin] || {};
      const roleKey = inferAssetRoleKey(isin, stats);
      const roleMeta = ASSET_ROLE_META[roleKey] || ASSET_ROLE_META.core;
      const conf = formatSampleConfidenceMeta(stats);
      return {
        isin,
        name: stats.name || isin,
        roleKey,
        roleLabel: roleMeta.label,
        roleRationale: clientInfo?.holdings_rationale?.[isin] || roleMeta.rationale,
        weightPct: Math.round(w * 1000) / 10,
        amount: Math.round(capital * w),
        divYieldPct: Math.round((stats.dividend_yield || 0) * 10000) / 100,
        expectedRetPct: Math.round((stats.expected_return || 0) * 1000) / 10,
        volPct: Math.round((stats.volatility || 0) * 1000) / 10,
        feePct: stats.fee_pct != null ? Number(stats.fee_pct) : null,
        confidenceDot: conf.dot,
        confidenceText: conf.text,
        confidenceLevel: conf.level,
      };
    });

  const regimeMatrix = Array.isArray(mc.regime_comparison)
    ? mc.regime_comparison.map((r) => ({
        id: r.id,
        labelZh: r.label_zh,
        labelEn: r.label_en,
        terminalP50: Math.round(r.terminal_p50 || 0),
        terminalRealP50: Math.round(r.terminal_real_p50 || 0),
        terminalP10: Math.round(r.terminal_p10 || 0),
        irrP50Pct: Math.round((r.irr_p50 || 0) * 1000) / 10,
        intradayDdP50Pct: Math.round((r.intraday_dd_p50 || 0) * 1000) / 10,
        successRatePct: r.success_rate != null ? Math.round(r.success_rate * 1000) / 10 : null,
      }))
    : [];

  const rebalancingGuardrails = [
    {
      title: '① 权重走廊自动再平衡纪律（Volatility Harvesting）',
      body:
        rebCmp && rebGain > 0
          ? `严格执行年度或 ±5% 权益偏离走廊逆向调仓。多资产模型测算显示，相比静态「买入死拿」，纪律再平衡预计在 ${years} 年周期内额外贡献 ${sym}${Math.round(rebGain).toLocaleString()} 中位复利增厚（年化约 +${rebBps} bps）。`
          : '严格执行年度或 ±5% 权重偏离触发机制：顺周期自动兑现超涨风险资产浮盈并补入低估或防御防线，锁死单一资产尾部集中风险。',
    },
    {
      title: '② 宏观利率与通胀周期切换守则',
      body:
        us10y != null
          ? `当前 10Y 基准利率为 ${us10y.toFixed(2)}%：若未来进入实质降息周期（参见「降息避险」剧本），中久期债与 TIPS 将释放资本利得而超短债票息下修；若遭遇二次通胀滞胀，TIPS 挂钩通胀本金与实物/红利仓位将承担主要购买力防线。`
          : '当降息周期开启、短端再投资收益回落时保持既定久期与权益敞口；若二次通胀升温则依赖通胀保值与红利资产缓冲。',
    },
    {
      title: '③ 盘中深蹲与现金流底线事前契约',
      body: `前瞻校准显示持有期常规盘中最大峰值回撤预算约 -${intraP50Pct}%（对应期初规模约 ${sym}${intraAmount.toLocaleString()} 阶段性浮亏），极端 10% 情景约 -${intraP10Pct}%。触及深度回撤时严禁在左侧情绪性止损，应先用超短债缓冲池与内生派息满足日常流动，并分批执行逆向再平衡。`,
    },
  ];

  const rpRiskNote = riskProfile
    ? `对照问卷设定的失眠回撤阈值（-${riskProfile.insomnia_drawdown_pct}%）与水下耐受期（${riskProfile.underwater_tolerance_months} 个月），方案在常态盘中回撤预算内留有可跟踪缓冲${riskProfile.rebalance_pact_label ? `，建议遵循「${riskProfile.rebalance_pact_label}」纪律` : ''}。`
    : '';

  const worstHist = availableStress.reduce(
    (w, s) => (s.max_drawdown_pct != null && (w == null || s.max_drawdown_pct < w.max_drawdown_pct) ? s : w),
    null
  );

  const riskAndStressCommentary =
    `基于 1,000 条对偶降方差多资产 Cholesky + 均值回归阻塞模拟路径，组合年化波动率为 ${((targetPf.volatility || 0) * 100).toFixed(1)}%，年度收盘口径中性回撤 -${annualDdP50Pct}%，而更贴近实盘感受的盘中峰值回撤预算约 -${intraP50Pct}%（极端 10% 逆风边界 -${intraP10Pct}%）。` +
    (worstHist ? `历史危机回放中，「${worstHist.label || worstHist.id}」区间最大回撤为 ${worstHist.max_drawdown_pct}%。` : '') +
    rpRiskNote;

  return {
    sym,
    currency,
    cmaLabel,
    feelLedger,
    macroClock: {
      asOfDate: macro.as_of_date || null,
      us10y,
      us3m,
      spreadBps,
      spyPctile,
      lowConfCount,
      medConfCount,
      summaryText: macroAndStrategy,
    },
    roleHoldings,
    regimeMatrix,
    rebalancingGuardrails,
    narratives: {
      macro_and_strategy: macroAndStrategy,
      risk_and_stress_commentary: riskAndStressCommentary,
    },
  };
}
