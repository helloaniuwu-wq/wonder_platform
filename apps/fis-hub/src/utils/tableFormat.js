const MARKDOWN_WRAPPER_RE = /~~|[*_`]/g;

const NUMERIC_HEADER_HINT_RE =
  /权重|比例|占比|收益|年化|波动|回撤|夏普|分红|股息|派息|费率|费用|金额|市值|现价|净值|成本|评分|得分|久期|估值|分位|偏离|PE|PB|PS|ROE|ROIC|YTM|CAGR|IRR|NAV|%|Weight|Yield|Return|Vol|Drawdown|Sharpe|Score|Fee|TER|Amount|Value|Price|Shares/i;

const PLACEHOLDER_RE = /^(?:—+|–+|-+|n\/a|na|tbd|null|none|无|暂无)$/i;

const ISO_DATE_OR_PERIOD_RE =
  /^(?:\d{4}[-/年]\d{1,2}(?:[-/月]\d{1,2}日?)?|\d{4}\s*Q[1-4]|FY\s*\d{2,4}(?:\s*E)?|\d{4}E?)$/i;

const CURRENCY_PREFIX_RE = /^(?:US\$|HK\$|A\$|C\$|S\$|RMB|CNY|USD|HKD|EUR|GBP|JPY|AUD|CAD|SGD|[$¥€£])\s*/i;

const UNIT_SUFFIX_RE = /(?:bps?|%|x|×|万亿|万|亿|千|百|[KMBT]|yrs?|年|个月|月|天|日)$/i;

const SINGLE_NUMERIC_RE = /^[+±-]?\d{1,3}(?:,\d{3})*(?:\.\d+)?$|^[+±-]?\d+(?:\.\d+)?$/;

function stripCellText(raw) {
  if (raw === null || raw === undefined) return '';
  return String(raw).replace(MARKDOWN_WRAPPER_RE, '').replace(/\s+/g, ' ').trim();
}

function isSingleNumericToken(token) {
  let s = token.trim();
  if (!s) return false;
  if (s.startsWith('(') && s.endsWith(')')) {
    s = s.slice(1, -1).trim();
  }
  s = s.replace(CURRENCY_PREFIX_RE, '').trim();
  s = s.replace(/^[+±-]\s*/, (m) => m.trim());
  s = s.replace(UNIT_SUFFIX_RE, '').trim();
  s = s.replace(CURRENCY_PREFIX_RE, '').trim();
  return SINGLE_NUMERIC_RE.test(s);
}

/**
 * Determine whether a table cell represents numeric, financial metric, date/period, or placeholder data
 * suitable for right-aligned monospace tabular formatting.
 */
export function isNumericCellText(raw) {
  const text = stripCellText(raw);
  if (!text) return false;
  if (PLACEHOLDER_RE.test(text)) return true;
  if (ISO_DATE_OR_PERIOD_RE.test(text)) return true;

  if (isSingleNumericToken(text)) return true;

  // Support ranges like "10%~15%", "3.5 - 4.2%", "10%–12%", "10% 至 15%"
  const rangeParts = text.split(/\s*(?:~|～|—|–|-|至|to)\s*/i);
  if (rangeParts.length === 2 && rangeParts[0] && rangeParts[1]) {
    if (isSingleNumericToken(rangeParts[0]) && isSingleNumericToken(rangeParts[1])) {
      return true;
    }
  }

  return false;
}

/**
 * Infer per-column alignment, numeric typography, and wrapping behavior from headers and body rows.
 * Column 0 is always left-aligned as the primary entity/dimension label column.
 */
export function inferColumnMeta(headers = [], rows = []) {
  return headers.map((header, cIdx) => {
    if (cIdx === 0) {
      return { align: 'left', isNumeric: false, nowrap: false };
    }

    const headerText = stripCellText(header);
    const nonPlaceholderValues = [];
    for (const row of rows) {
      const cell = Array.isArray(row) ? row[cIdx] : undefined;
      const stripped = stripCellText(cell);
      if (!stripped || PLACEHOLDER_RE.test(stripped)) continue;
      nonPlaceholderValues.push(stripped);
    }

    if (nonPlaceholderValues.length === 0) {
      if (NUMERIC_HEADER_HINT_RE.test(headerText)) {
        return { align: 'right', isNumeric: true, nowrap: true };
      }
      return { align: 'left', isNumeric: false, nowrap: false };
    }

    const numericCount = nonPlaceholderValues.filter((val) => isNumericCellText(val)).length;
    const numericRatio = numericCount / nonPlaceholderValues.length;

    if (numericRatio >= 0.6) {
      return { align: 'right', isNumeric: true, nowrap: true };
    }

    const maxLen = nonPlaceholderValues.reduce((max, val) => Math.max(max, val.length), 0);
    if (maxLen <= 10 && headerText.length <= 12) {
      return { align: 'center', isNumeric: false, nowrap: true };
    }

    return { align: 'left', isNumeric: false, nowrap: false };
  });
}
