/**
 * 组合侧边栏本地排序记忆工具。
 * - 管理员以云端 D1 sort_order 为唯一真源，不读本机覆盖；
 * - 顾问/普通用户/未登录访客按账号将拖拽顺序保存在 localStorage。
 */

export function getPortfolioOrderStorageKey(user) {
  return user?.id ? `fis_portfolio_order:${user.id}` : 'fis_portfolio_order:guest';
}

export function loadLocalPortfolioOrder(user) {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(getPortfolioOrderStorageKey(user));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0);
  } catch {
    return [];
  }
}

export function saveLocalPortfolioOrder(user, orderedIds) {
  try {
    if (typeof localStorage === 'undefined' || !Array.isArray(orderedIds)) return;
    const clean = [];
    const seen = new Set();
    for (const rawId of orderedIds) {
      const id = Number(rawId);
      if (!Number.isInteger(id) || id <= 0 || seen.has(id)) continue;
      seen.add(id);
      clean.push(id);
    }
    localStorage.setItem(getPortfolioOrderStorageKey(user), JSON.stringify(clean));
  } catch {
    // 隐私模式或配额满时静默降级
  }
}

export function applyPortfolioOrder(list, savedIds) {
  if (!Array.isArray(list) || list.length === 0) return Array.isArray(list) ? list : [];
  if (!Array.isArray(savedIds) || savedIds.length === 0) return list;

  const byId = new Map();
  for (const item of list) {
    if (item && item.id != null) {
      byId.set(Number(item.id), item);
    }
  }

  const ordered = [];
  const used = new Set();
  for (const rawId of savedIds) {
    const id = Number(rawId);
    if (!used.has(id) && byId.has(id)) {
      used.add(id);
      ordered.push(byId.get(id));
    }
  }

  for (const item of list) {
    const id = Number(item?.id);
    if (!used.has(id)) {
      used.add(id);
      ordered.push(item);
    }
  }

  return ordered;
}
