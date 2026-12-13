import { describe, it, expect, beforeEach } from 'vitest';
import {
  applyPortfolioOrder,
  getPortfolioOrderStorageKey,
  loadLocalPortfolioOrder,
  saveLocalPortfolioOrder,
} from './portfolioOrder';

describe('portfolioOrder', () => {
  beforeEach(() => {
    const store = new Map();
    globalThis.localStorage = {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
      clear: () => store.clear(),
    };
  });

  it('按 savedIds 还原排序并把新组合追加到末尾、忽略已删除 ID', () => {
    const list = [
      { id: 1, name: 'A' },
      { id: 2, name: 'B' },
      { id: 3, name: 'C' },
      { id: 4, name: 'D' },
    ];
    const result = applyPortfolioOrder(list, [3, 999, 1]);
    expect(result.map((p) => p.id)).toEqual([3, 1, 2, 4]);
  });

  it('savedIds 为空时保留后端默认顺序', () => {
    const list = [{ id: 10 }, { id: 20 }];
    expect(applyPortfolioOrder(list, [])).toEqual(list);
    expect(applyPortfolioOrder(list, null)).toEqual(list);
  });

  it('按用户隔离存储键并可正确读写 localStorage', () => {
    const userA = { id: 'u-1', role: 'advisor' };
    const userB = { id: 'u-2', role: 'free' };
    expect(getPortfolioOrderStorageKey(userA)).toBe('fis_portfolio_order:u-1');
    expect(getPortfolioOrderStorageKey(null)).toBe('fis_portfolio_order:guest');

    saveLocalPortfolioOrder(userA, [1035, 1029, 'bad', 1035, 1032]);
    saveLocalPortfolioOrder(userB, [1001]);

    expect(loadLocalPortfolioOrder(userA)).toEqual([1035, 1029, 1032]);
    expect(loadLocalPortfolioOrder(userB)).toEqual([1001]);
    expect(loadLocalPortfolioOrder(null)).toEqual([]);
  });
});
