/**
 * FIS Strategy Lab 引导式三步配置骨架与 L1 权益硬上限速算工具
 * 严格遵循《基金配置框架 v1.1》L0-L5 角色预算法：
 * - L1: 期限硬上限 × 最大心理回撤/50% 双维度取孰低值，锁死系统性暴跌敞口；
 * - 通道隔离: 爱尔兰 UCITS (免美遗产税/15%股息税) vs AIA TMP2 投连险 vs 美港股常规直投。
 */

export const GUIDED_CHANNELS = [
  {
    id: 'ucits',
    icon: '🌍',
    label: { zh: '爱尔兰 UCITS 免遗产税通道', en: 'Irish UCITS (Non-US Estate Tax Free)' },
    desc: {
      zh: '伦敦 LSE 挂牌、15% 美股股息预扣税（相比美股省半）、免美国最高 40% 遗产税，适合长线累积。',
      en: 'LSE-listed UCITS ETFs with 15% US dividend WHT and zero US estate tax risk.',
    },
    defaultCurrency: 'USD',
    ilpDefault: false,
  },
  {
    id: 'aia_tmp2',
    icon: '🛡️',
    label: { zh: 'AIA 友邦投连险 (TMP2)', en: 'AIA Investment-Linked (TMP2)' },
    desc: {
      zh: '保单架构内转换免资本利得与分红摩擦，配合迎新奖赏对冲保单年费，适合稳健传承与纪律储蓄。',
      en: 'Policy wrapper with tax-deferred switching and welcome bonus; auto-enables ILP fee deduction.',
    },
    defaultCurrency: 'USD',
    ilpDefault: true,
  },
  {
    id: 'us_hk',
    icon: '🇺🇸',
    label: { zh: '美港股常规直投账户', en: 'US / HK Direct Brokerage' },
    desc: {
      zh: '直接采用美国或港股主板高流动性 ETF（VOO / SCHD / IEF / SGOV），注意美籍以外投资者的美国遗产税免税额上限。',
      en: 'Liquid US/HK listed ETFs; watch $60k non-resident US estate tax threshold if applicable.',
    },
    defaultCurrency: 'USD',
    ilpDefault: false,
  },
];

export const GUIDED_MISSIONS = [
  { id: 'compound', label: { zh: '长线复利增值', en: 'Long-Term Compounding' }, defaultYears: 12, defaultMaxDdPct: 25 },
  { id: 'retirement', label: { zh: '退休派息提领', en: 'Retirement Income Draw' }, defaultYears: 20, defaultMaxDdPct: 18 },
  { id: 'inflation_shield', label: { zh: '稳健抗通胀停泊', en: 'Inflation-Shielded Parking' }, defaultYears: 6, defaultMaxDdPct: 12 },
];

/**
 * 计算《基金配置框架 v1.1》L1 建议权益仓位上限（%）
 */
export function computeGuidedEquityCap({ horizonYears = 10, maxDrawdownTolerancePct = 25, mission = 'compound' } = {}) {
  const yrs = Math.max(1, Number(horizonYears) || 1);
  const ddPct = Math.max(5, Math.min(60, Number(maxDrawdownTolerancePct) || 20));

  // 1. 期限硬上限（框架 L1）
  const horizonCap =
    yrs < 3 ? 20 : yrs < 5 ? 45 : yrs < 10 ? 75 : 85;

  // 2. 心理回撤反推上限：假设极端股灾股票回撤 50%、防御仓回撤约 5%
  const ddImpliedCap = Math.round(Math.max(10, Math.min(90, (ddPct / 50) * 100)));

  // 3. 使命调整（退休提领顺序风险控制、抗通胀保守控制）
  const missionCap = mission === 'inflation_shield' ? 50 : mission === 'retirement' ? 65 : 85;

  const recommendedMaxEquityPct = Math.max(15, Math.min(horizonCap, ddImpliedCap, missionCap));
  const recommendedMinDefensePct = 100 - recommendedMaxEquityPct;

  return {
    recommendedMaxEquityPct,
    recommendedMinDefensePct,
    horizonCap,
    ddImpliedCap,
    missionCap,
    bindingConstraint:
      recommendedMaxEquityPct === ddImpliedCap && ddImpliedCap < horizonCap
        ? 'drawdown'
        : recommendedMaxEquityPct === missionCap && missionCap < horizonCap
          ? 'mission'
          : 'horizon',
  };
}

/**
 * 内置三通道 × 三使命静态推荐骨架
 * 注：AIA TMP2 优先从库内真实带有 aia_code 的基金自动映射，找不到时回退经典代码。
 */
export const GUIDED_TEMPLATES = {
  ucits: {
    compound: {
      title: { zh: '爱尔兰极简双杠铃长线组合 (4 ETF)', en: 'Simplified Irish UCITS Barbell (4 ETFs)' },
      summary: {
        zh: '40% 标普核心 + 30% 全球低估价值对冲估值集中风险 + 15% TIPS 锁实利 + 15% 超短债深蹲弹药。',
        en: '40% S&P 500 Core + 30% Global Value + 15% TIPS + 15% Ultra-Short Treasury dry powder.',
      },
      isins: ['SPYL.L', 'IWVL.L', 'IDTP.L', 'IB01.L'],
      weights: { 'SPYL.L': 40, 'IWVL.L': 30, 'IDTP.L': 15, 'IB01.L': 15 },
    },
    retirement: {
      title: { zh: '爱尔兰跨周期均衡养老流 (4 ETF)', en: 'Irish UCITS Cross-Cycle Retirement (4 ETFs)' },
      summary: {
        zh: '全球红利 + 全球宽基提供现金与成长，搭配全期限美债与超短债缓冲顺序风险。',
        en: 'Global equity & dividend base cushioned by US Treasuries and T-Bills against sequence risk.',
      },
      isins: ['VHYA.L', 'VWRA.L', 'VDTA.L', 'IB01.L'],
      weights: { 'VHYA.L': 30, 'VWRA.L': 25, 'VDTA.L': 25, 'IB01.L': 20 },
    },
    inflation_shield: {
      title: { zh: '爱尔兰全天候抗滞胀防守架构 (5 ETF)', en: 'Irish UCITS All-Weather Shield (5 ETFs)' },
      summary: {
        zh: '全球价值红利搭配 TIPS、中久期美债、伦敦实物黄金与超短债，严控极端下行。',
        en: 'Value/Dividend equities balanced across TIPS, Treasuries, physical gold and T-Bills.',
      },
      isins: ['IWVL.L', 'VHYA.L', 'IDTP.L', 'SGLD.L', 'IB01.L'],
      weights: { 'IWVL.L': 20, 'VHYA.L': 20, 'IDTP.L': 25, 'SGLD.L': 15, 'IB01.L': 20 },
    },
  },
  us_hk: {
    compound: {
      title: { zh: '美股高流动经典四核复利 (4 ETF)', en: 'Liquid US Core 4-ETF Compounder' },
      summary: {
        zh: 'VOO + SCHD 构建成长价值双核，配合 7-10 年期美债 IEF（降息周期弹性）与短债 SGOV。',
        en: 'VOO + SCHD dual equity core paired with IEF duration defense and SGOV cash buffer.',
      },
      isins: ['VOO', 'SCHD', 'IEF', 'SGOV'],
      weights: { VOO: 40, SCHD: 25, IEF: 20, SGOV: 15 },
    },
    retirement: {
      title: { zh: '红利现金流与美债梯形防线 (4 ETF)', en: 'Dividend + Treasury Ladder Retirement' },
      summary: {
        zh: '偏重高股息防御红利降低抛售份额需求，保持 45% 债券与国库券锁息垫。',
        en: 'High-dividend focus minimizing forced share sales with a 45% Treasury shock absorber.',
      },
      isins: ['SCHD', 'VOO', 'AGG', 'BIL'],
      weights: { SCHD: 35, VOO: 20, AGG: 25, BIL: 20 },
    },
    inflation_shield: {
      title: { zh: '全天候滞胀对冲基准版 (5 ETF)', en: 'US All-Weather Inflation Shield (5 ETFs)' },
      summary: {
        zh: '标普宽基搭配黄金 GLD、通胀保值债 TIP、中债 IEF 与超短债 BIL。',
        en: 'Broad equity offset by GLD, TIP, intermediate Treasuries and T-Bills.',
      },
      isins: ['VOO', 'GLD', 'TIP', 'IEF', 'BIL'],
      weights: { VOO: 30, GLD: 15, TIP: 20, IEF: 20, BIL: 15 },
    },
  },
  aia_tmp2: {
    compound: {
      title: { zh: 'AIA 投连险环球双核稳健增值', en: 'AIA ILP Global Core-Value Growth' },
      summary: {
        zh: '精选平台环球股票核心 + 稳健收益均衡基金 + 环球债券/美元现金底仓，自动扣减保单费率。',
        en: 'Curated AIA TMP2 global equities, balanced income and bond/cash ballast with ILP wrapper.',
      },
      isins: ['AIA_F16', 'AIA_R03', 'AIA_I12', 'AIA_M13'],
      weights: { AIA_F16: 40, AIA_R03: 30, AIA_I12: 20, AIA_M13: 10 },
    },
    retirement: {
      title: { zh: 'AIA 投连险派息均衡提领配置', en: 'AIA ILP Balanced Income Drawdown' },
      summary: {
        zh: '提高多元收益与高评级债券占比，利用保单内无税摩擦优势平滑退休提领波动。',
        en: 'Higher income/bond stability inside tax-deferred ILP structure.',
      },
      isins: ['AIA_R03', 'AIA_I12', 'AIA_M13'],
      weights: { AIA_R03: 45, AIA_I12: 35, AIA_M13: 20 },
    },
    inflation_shield: {
      title: { zh: 'AIA 投连险防御固收守本框架', en: 'AIA ILP Capital Preservation' },
      summary: {
        zh: '以美元货币与投资级债券为主体，仅保留适度股债混合对抗长期购买力贬值。',
        en: 'Fixed-income and cash anchored preservation with moderate balanced growth.',
      },
      isins: ['AIA_I12', 'AIA_M13', 'AIA_R03'],
      weights: { AIA_I12: 45, AIA_M13: 30, AIA_R03: 25 },
    },
  },
};

/**
 * 结合实时加载的 quantFunds 解析实际可用代码（尤其用于自动匹配 AIA 投连险真实 code）
 */
export function resolveGuidedTemplate(channelId, missionId, quantFunds = []) {
  const tpl = GUIDED_TEMPLATES[channelId]?.[missionId] || GUIDED_TEMPLATES.ucits.compound;
  if (channelId !== 'aia_tmp2' || !Array.isArray(quantFunds) || quantFunds.length === 0) {
    return tpl;
  }

  // 从已加载的量化库动态查找有效的 AIA 基金代表代码
  const aiaPool = quantFunds.filter((f) => f && f.aia_code && f.status !== 'inactive');
  if (aiaPool.length < 3) return tpl;

  const findByPattern = (re, exclude = new Set()) =>
    aiaPool.find((f) => !exclude.has(f.code) && re.test(`${f.aia_code} ${f.name} ${f.asset_class} ${f.sub_category || ''}`));

  const picked = [];
  const used = new Set();
  const eqCore = findByPattern(/(美|環球|全球|Global|US|Equity)/i, used);
  if (eqCore) { picked.push({ code: eqCore.code, pct: missionId === 'compound' ? 40 : 25 }); used.add(eqCore.code); }
  const balanced = findByPattern(/(平衡|多元|收益及增長|Balanced|Income|Asian)/i, used);
  if (balanced) { picked.push({ code: balanced.code, pct: missionId === 'retirement' ? 40 : 30 }); used.add(balanced.code); }
  const bond = findByPattern(/(債券|债券|Bond|Fixed)/i, used);
  if (bond) { picked.push({ code: bond.code, pct: missionId === 'inflation_shield' ? 45 : 20 }); used.add(bond.code); }
  const cash = findByPattern(/(現金|现金|貨幣|货币|Cash|Money)/i, used);
  if (cash) { picked.push({ code: cash.code, pct: 10 }); used.add(cash.code); }

  if (picked.length < 2) return tpl;
  // 归一化到 100
  const sum = picked.reduce((s, x) => s + x.pct, 0);
  const weights = {};
  let running = 0;
  picked.forEach((x, idx) => {
    const val = idx === picked.length - 1 ? 100 - running : Math.round((x.pct / sum) * 100);
    weights[x.code] = val;
    running += val;
  });

  return {
    ...tpl,
    isins: picked.map((x) => x.code),
    weights,
  };
}
