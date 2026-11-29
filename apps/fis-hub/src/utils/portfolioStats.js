/**
 * 组合报告的纯数据加工函数（从 App.jsx 抽出，便于测试）。
 * data 为 /api/report/:id 的返回值：{ details: [...], total_nav }。
 */

const isCash = (isin) => String(isin || '').startsWith('CASH_');

/** 按行业汇总市值（跳过现金）。sector 可能是字符串、JSON 字符串或 {行业: 权重} 对象 */
export function buildSectorData(data) {
  try {
    if (!data || !data.details) return [];
    const map = {};
    data.details.forEach((d) => {
      if (isCash(d.isin)) return;
      let sectorObj = d.sector;
      if (typeof sectorObj === 'string' && sectorObj.startsWith('{')) {
        try { sectorObj = JSON.parse(sectorObj); } catch { /* 保持原字符串 */ }
      }

      if (typeof sectorObj === 'object' && !Array.isArray(sectorObj) && sectorObj !== null) {
        Object.entries(sectorObj).forEach(([k, weight]) => {
          // "consumer_cyclical" -> "Consumer Cyclical"
          const name = String(k).replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
          map[name] = (map[name] || 0) + (Number(d.market_value) || 0) * (Number(weight) || 0);
        });
      } else {
        const s = String(sectorObj || 'Unknown');
        map[s] = (map[s] || 0) + (Number(d.market_value) || 0);
      }
    });
    return Object.entries(map)
      .map(([name, value]) => ({ name, value, pct: data.total_nav > 0 ? (value / data.total_nav) * 100 : 0 }))
      .filter((d) => d.value > 0 && !isNaN(d.value) && isFinite(d.value));
  } catch (e) {
    console.error('Safeguard: Sector processing failed', e);
    return [];
  }
}

/** 市值前十的非现金持仓 */
export function buildTop10Data(data) {
  try {
    if (!data || !data.details) return [];
    return data.details
      .filter((d) => !isCash(d.isin) && Number(d.market_value) > 0)
      .sort((a, b) => Number(b.market_value) - Number(a.market_value))
      .slice(0, 10)
      .map((d) => ({
        name: d.name && d.name.length > 30 ? d.name.substring(0, 28) + '…' : d.name || d.isin,
        fullName: d.name || d.isin,
        isin: d.isin,
        value: Number(d.market_value),
        pct: data.total_nav > 0 ? (Number(d.market_value) / data.total_nav) * 100 : 0,
      }));
  } catch (e) {
    console.error('Safeguard: Top10 processing failed', e);
    return [];
  }
}

/** 距离某日期还有几天（向上取整）；无日期返回 null */
export function getDaysUntil(dateStr, now = new Date()) {
  if (!dateStr) return null;
  const diffTime = new Date(dateStr) - now;
  return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
}

/** 持仓明细 → CSV 文本 */
export function buildHoldingsCsv(data) {
  const headers = ['ASSET', 'ISIN', 'ALLOCATION (%)', 'SHARES', 'AVG COST', 'PRICE', 'VALUE', 'DIVIDENDS', 'PNL (%)'];
  const rows = data.details.map((a) => [
    a.name,
    a.isin,
    ((a.market_value / data.total_nav) * 100).toFixed(1) + '%',
    isCash(a.isin) ? '1' : Math.floor(a.shares),
    a.total_cost ? (a.total_cost / (isCash(a.isin) ? 1 : a.shares)).toFixed(2) : '0',
    a.price.toFixed(2),
    a.market_value.toFixed(2),
    a.dividends.toFixed(2),
    a.yield.toFixed(2) + '%',
  ]);
  return [headers, ...rows].map((e) => e.join(',')).join('\n');
}

/** 分红记录 → CSV 文本（基金名加引号以容纳逗号） */
export function buildDividendsCsv(divs) {
  const headers = ['DATE', 'ASSET / ISIN', 'FUND NAME', 'TYPE', 'SHARES HELD', 'AMOUNT PER SHARE', 'TOTAL DIVIDEND ($)'];
  const rows = divs.map((d) => [
    d.date,
    d.isin,
    `"${d.name}"`,
    d.type,
    d.shares_held,
    d.amount_per_share.toFixed(4),
    d.total_amount.toFixed(2),
  ]);
  return [headers, ...rows].map((e) => e.join(',')).join('\n');
}

/** 触发浏览器下载 CSV */
export function downloadCsv(csvContent, filename) {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', filename);
  link.style.visibility = 'hidden';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

const SUPPORTED_LAB_CURRENCIES = new Set(['USD', 'HKD', 'CNY']);

/**
 * 从实盘组合（及可选的 report / ilpConfig）提取策略实验室所需的标的、归一化权重（之和精确为 100）、
 * 基准币种、初始本金与 ILP 配置。自动剔除 CASH_* 钱包现金头寸。
 */
export function extractPortfolioLabSpec({
  portfolio = null,
  reportData = null,
  ilpConfig = null,
  weightSource = 'actual',
} = {}) {
  const actualMap = new Map();
  if (Array.isArray(reportData?.details)) {
    for (const d of reportData.details) {
      const key = String(d?.isin || '').trim().toUpperCase();
      if (!key || isCash(key)) continue;
      const mv = Number(d?.market_value);
      if (!Number.isFinite(mv) || mv <= 0) continue;
      actualMap.set(key, (actualMap.get(key) || 0) + mv);
    }
  }

  let rawTargets = portfolio?.target_allocations ?? null;
  if (typeof rawTargets === 'string') {
    try {
      rawTargets = JSON.parse(rawTargets);
    } catch {
      rawTargets = null;
    }
  }
  const targetMap = new Map();
  if (rawTargets && typeof rawTargets === 'object' && !Array.isArray(rawTargets)) {
    for (const [rawKey, rawVal] of Object.entries(rawTargets)) {
      const key = String(rawKey || '').trim().toUpperCase();
      if (!key || isCash(key)) continue;
      const w = Number(rawVal);
      if (!Number.isFinite(w) || w <= 0) continue;
      targetMap.set(key, (targetMap.get(key) || 0) + w);
    }
  }

  let selectedMap = null;
  let resolvedSource = null;
  if (weightSource === 'target') {
    if (targetMap.size > 0) {
      selectedMap = targetMap;
      resolvedSource = 'target';
    } else if (actualMap.size > 0) {
      selectedMap = actualMap;
      resolvedSource = 'actual';
    }
  } else {
    if (actualMap.size > 0) {
      selectedMap = actualMap;
      resolvedSource = 'actual';
    } else if (targetMap.size > 0) {
      selectedMap = targetMap;
      resolvedSource = 'target';
    }
  }

  const isins = [];
  const weights = {};
  if (selectedMap && selectedMap.size > 0) {
    const sorted = Array.from(selectedMap.entries()).sort((a, b) => b[1] - a[1]);
    const total = sorted.reduce((acc, [, v]) => acc + v, 0);
    if (total > 0) {
      let sum = 0;
      for (const [isin, val] of sorted) {
        const pct = Math.round((val / total) * 10000) / 100;
        isins.push(isin);
        weights[isin] = pct;
        sum += pct;
      }
      const residual = Math.round((100 - sum) * 100) / 100;
      if (Math.abs(residual) > 0 && sorted.length > 0) {
        const topKey = sorted[0][0];
        weights[topKey] = Math.round((weights[topKey] + residual) * 100) / 100;
      }
    } else {
      resolvedSource = null;
    }
  }

  const portfolioName = String(portfolio?.name || '').trim() || 'Portfolio';
  const rawCcy = String(reportData?.base_currency || portfolio?.base_currency || 'USD')
    .trim()
    .toUpperCase();
  const baseCurrency = SUPPORTED_LAB_CURRENCIES.has(rawCcy) ? rawCcy : 'USD';
  const rawNav = Number(reportData?.total_market_value || reportData?.total_nav || 0);
  const capital = Number.isFinite(rawNav) && rawNav > 0 ? Math.round(rawNav) : null;

  const isIlpEnabled =
    ilpConfig &&
    (ilpConfig.configured === undefined || Boolean(ilpConfig.configured)) &&
    Boolean(ilpConfig.enabled);

  const ilp = isIlpEnabled
    ? {
        enabled: true,
        age: Number(ilpConfig.age ?? 35),
        gender: ilpConfig.gender === 'female' || ilpConfig.gender === 'F' ? 'female' : 'male',
        smoker: Boolean(ilpConfig.smoker),
        totalPremium: Number(ilpConfig.totalPremium ?? ilpConfig.premium ?? capital ?? 0),
        currency: ilpConfig.currency || baseCurrency,
        enrollmentRate: ilpConfig.enrollmentRate ?? ilpConfig.enrollment_rate ?? null,
      }
    : null;

  return {
    isins,
    weights,
    resolvedSource,
    portfolioName,
    baseCurrency,
    capital,
    ilp,
  };
}
