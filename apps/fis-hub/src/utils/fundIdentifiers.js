import { findCatalogFund } from './portfolioXRay';

const ISIN_CODE_RE = /^[A-Z]{2}[A-Z0-9]{10}$/;

/**
 * Derive a compact display prefix for an ILAS (investment-linked insurance) platform name.
 */
export function getIlasPlatformShortName(ilasPlatform, aiaCode = null) {
  const plat = String(ilasPlatform || '').trim();
  const hasAiaCode = Boolean(aiaCode && String(aiaCode).trim());

  if (!plat) return hasAiaCode ? 'AIA' : null;
  if (plat.startsWith('非投连险')) return hasAiaCode ? 'AIA' : null;
  if (/^AIA\b/i.test(plat) || plat.toUpperCase().startsWith('AIA')) return 'AIA';

  const leading = plat.split(/[\s\-/·]+/)[0] || plat;
  return leading.slice(0, 10);
}

/**
 * Resolve both ISIN / primary trading code and ILAS platform code (e.g. "AIA Z17")
 * without duplication regardless of whether a portfolio stores the ISIN or the AIA code.
 */
export function resolveAssetIdentifiers(rawCode, catalogFundOrFunds = null) {
  const raw = String(rawCode || '').trim();
  const rawUp = raw.toUpperCase();

  if (!raw || rawUp.startsWith('CASH_')) {
    return {
      rawCode: raw,
      primaryCode: raw,
      isin: null,
      ilasCode: null,
      ilasLabel: null,
      ilasPlatform: null,
      isCash: rawUp.startsWith('CASH_'),
    };
  }

  const catalogFund = Array.isArray(catalogFundOrFunds)
    ? findCatalogFund(catalogFundOrFunds, raw)
    : catalogFundOrFunds && typeof catalogFundOrFunds === 'object'
    ? catalogFundOrFunds
    : null;

  const catIsin = catalogFund?.isin ? String(catalogFund.isin).trim().toUpperCase() : null;
  const catAia = catalogFund?.aia_code ? String(catalogFund.aia_code).trim().toUpperCase() : null;
  const rawPlatform = catalogFund?.ilas_platform ? String(catalogFund.ilas_platform).trim() : null;

  const prefix = getIlasPlatformShortName(rawPlatform, catAia);
  const ilasCode = catAia || null;
  const ilasLabel = ilasCode && prefix ? `${prefix} ${ilasCode}` : ilasCode;

  let primaryCode;
  if (ilasCode && rawUp === ilasCode) {
    primaryCode = catIsin && catIsin !== ilasCode ? catIsin : null;
  } else {
    primaryCode = raw;
  }

  const resolvedPlatform =
    rawPlatform && !rawPlatform.startsWith('非投连险')
      ? rawPlatform
      : ilasCode
      ? 'AIA'
      : null;

  return {
    rawCode: raw,
    primaryCode,
    isin: catIsin || (ISIN_CODE_RE.test(rawUp) ? rawUp : null),
    ilasCode,
    ilasLabel,
    ilasPlatform: resolvedPlatform,
    isCash: false,
  };
}

/**
 * Format both primary/ISIN code and ILAS platform code as a single inline string.
 */
export function formatAssetCodeText(rawCode, catalogFundOrFunds = null) {
  const ids = resolveAssetIdentifiers(rawCode, catalogFundOrFunds);
  return [ids.primaryCode, ids.ilasLabel].filter(Boolean).join(' · ') || ids.rawCode || '';
}
