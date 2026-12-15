import { describe, expect, it } from 'vitest';
import { simulateCashFlows, StrategyLab } from './strategyLab';

const flat = {volatility:0, expected_return:0, allocations:{ A:1 }};
describe('cash flows and eligibility', () => {
  it('separates planned consumption from market loss', () => {
    const result = simulateCashFlows(flat,['A'],{}, {capital:100, years:10, withdrawal:5});
    expect(result.balance_drawdown.p50).toBeCloseTo(-0.5);
    expect(Math.abs(result.drawdown.p50)).toBe(0);
    expect(result.payment_rate).toBe(1);
  });
  it('does not count missed payments as funded after a later deposit', () => {
    const result = simulateCashFlows(flat,['A'],{}, {capital:100,years:3,withdrawal:120,
      withdrawal_end:1,contribution:50,contribution_years:1,target:40});
    expect(result.solvency_rate).toBe(1);
    expect(result.payment_rate).toBe(0);
    expect(result.success_rate).toBe(0);
  });
  it('does not inflate wealth for a large distribution at zero total return', () => {
    const result=simulateCashFlows(flat,['A'],{A:{dividend_yield:0.12}},{capital:100,years:10});
    expect(result.chart[10].p50).toBeCloseTo(100);
    expect(result.payment_rate).toBeNull();
  });
  it('does not relax an infeasible allocation or accept negative weights', async () => {
    const lab=new StrategyLab({} as never);
    await expect(lab.runAnalysis(['A','B'],360,0.35)).rejects.toThrow(/上限/);
    await expect(lab.runAnalysis(['A','B'],360,1,{A:-0.1,B:1.1})).rejects.toThrow(/权重/);
  });
});
