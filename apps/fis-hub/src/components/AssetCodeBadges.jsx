import React from 'react';
import { resolveAssetIdentifiers } from '../utils/fundIdentifiers';

export default function AssetCodeBadges({
  code,
  catalogFund = null,
  quantFunds = null,
  isCash = false,
  variant = 'default',
  badgeClassName = '',
  style = undefined,
}) {
  const ids = resolveAssetIdentifiers(code, isCash ? null : catalogFund || quantFunds);
  const titleText = ids.ilasPlatform
    ? `投连险平台编号：${ids.ilasPlatform} (${ids.ilasCode})`
    : ids.ilasCode
    ? `投连险平台编号：${ids.ilasCode}`
    : undefined;

  if (variant === 'ips') {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', alignItems: 'flex-start' }}>
        {ids.primaryCode && (
          <span className={`ips-badge ${badgeClassName}`.trim()} style={style}>
            {ids.primaryCode}
          </span>
        )}
        {ids.ilasLabel && (
          <span className="ips-badge bronze" title={titleText}>
            {ids.ilasLabel}
          </span>
        )}
      </div>
    );
  }

  return (
    <span className="asset-code-row">
      {ids.primaryCode && (
        <span className="isin-badge" style={style}>
          {ids.primaryCode}
        </span>
      )}
      {ids.ilasLabel && (
        <span className="ilas-code-badge" title={titleText}>
          {ids.ilasLabel}
        </span>
      )}
    </span>
  );
}
