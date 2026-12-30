import { describe, it, expect } from 'vitest';
import {
  getIlasPlatformShortName,
  resolveAssetIdentifiers,
  formatAssetCodeText,
} from './fundIdentifiers';

const SAMPLE_FUNDS = [
  {
    slug: 'Z17_F',
    code: 'Z17',
    aia_code: 'Z17',
    isin: 'LU1116320737',
    ilas_platform: 'AIA 卓达智悦2',
    name: 'BGF Systematic Global Equity High Income A6 USD',
  },
  {
    slug: 'Z99_F',
    code: 'Z99',
    aia_code: 'Z99',
    isin: null,
    ilas_platform: 'AIA 卓达智悦2',
    name: 'Sample AIA Fund Without ISIN',
  },
  {
    slug: 'US_SCHD',
    code: 'SCHD',
    aia_code: null,
    isin: null,
    ilas_platform: '非投连险-美股分红型ETF',
    name: 'Schwab US Dividend Equity ETF',
  },
  {
    slug: 'BD_VHYD',
    code: 'VHYD',
    aia_code: null,
    isin: 'IE00B8GKDB10',
    ilas_platform: '非投连险-国际股票',
    name: 'Vanguard FTSE All-World High Dividend Yield UCITS ETF',
  },
];

describe('getIlasPlatformShortName', () => {
  it('returns compact prefixes for AIA, non-ILAS, and custom platforms', () => {
    expect(getIlasPlatformShortName('AIA 卓达智悦2', 'Z17')).toBe('AIA');
    expect(getIlasPlatformShortName('非投连险-美股分红型ETF', null)).toBeNull();
    expect(getIlasPlatformShortName('非投连险-债券', 'Z12')).toBe('AIA');
    expect(getIlasPlatformShortName('SunLife 永明', 'SL01')).toBe('SunLife');
    expect(getIlasPlatformShortName(null, 'Z17')).toBe('AIA');
    expect(getIlasPlatformShortName(null, null)).toBeNull();
  });
});

describe('resolveAssetIdentifiers', () => {
  it('resolves ILAS label when portfolio stores ISIN', () => {
    expect(resolveAssetIdentifiers('LU1116320737', SAMPLE_FUNDS)).toEqual({
      rawCode: 'LU1116320737',
      primaryCode: 'LU1116320737',
      isin: 'LU1116320737',
      ilasCode: 'Z17',
      ilasLabel: 'AIA Z17',
      ilasPlatform: 'AIA 卓达智悦2',
      isCash: false,
    });
  });

  it('shows ISIN as primaryCode and ILAS label when portfolio stores AIA code', () => {
    expect(resolveAssetIdentifiers('Z17', SAMPLE_FUNDS)).toEqual({
      rawCode: 'Z17',
      primaryCode: 'LU1116320737',
      isin: 'LU1116320737',
      ilasCode: 'Z17',
      ilasLabel: 'AIA Z17',
      ilasPlatform: 'AIA 卓达智悦2',
      isCash: false,
    });
  });

  it('avoids duplicate code when portfolio stores AIA code and catalog has no ISIN', () => {
    expect(resolveAssetIdentifiers('Z99', SAMPLE_FUNDS)).toEqual({
      rawCode: 'Z99',
      primaryCode: null,
      isin: null,
      ilasCode: 'Z99',
      ilasLabel: 'AIA Z99',
      ilasPlatform: 'AIA 卓达智悦2',
      isCash: false,
    });
  });

  it('returns only primaryCode for non-ILAS ETFs', () => {
    expect(resolveAssetIdentifiers('SCHD', SAMPLE_FUNDS)).toEqual({
      rawCode: 'SCHD',
      primaryCode: 'SCHD',
      isin: null,
      ilasCode: null,
      ilasLabel: null,
      ilasPlatform: null,
      isCash: false,
    });
    expect(resolveAssetIdentifiers('VHYD', SAMPLE_FUNDS).ilasLabel).toBeNull();
  });

  it('handles cash holdings cleanly', () => {
    expect(resolveAssetIdentifiers('CASH_USD', SAMPLE_FUNDS)).toEqual({
      rawCode: 'CASH_USD',
      primaryCode: 'CASH_USD',
      isin: null,
      ilasCode: null,
      ilasLabel: null,
      ilasPlatform: null,
      isCash: true,
    });
  });
});

describe('formatAssetCodeText', () => {
  it('joins primary code and ILAS label cleanly', () => {
    expect(formatAssetCodeText('LU1116320737', SAMPLE_FUNDS)).toBe('LU1116320737 · AIA Z17');
    expect(formatAssetCodeText('Z17', SAMPLE_FUNDS)).toBe('LU1116320737 · AIA Z17');
    expect(formatAssetCodeText('Z99', SAMPLE_FUNDS)).toBe('AIA Z99');
    expect(formatAssetCodeText('SCHD', SAMPLE_FUNDS)).toBe('SCHD');
  });
});
