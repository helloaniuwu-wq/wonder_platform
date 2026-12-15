import { it, expect } from 'vitest';
import { normalizeProfile, getRiskEnvelope, buildCustomFundBaskets } from './advisoryEngine';
import type { QuantFundCatalogRow } from './quantStore';

const rows = 'VOO QQQ VEA VWO TLT BND AGG SHY LQD'.split(' ').map((code,i)=>({
  code,slug:code,name:code+(i>=4?' Bond':' Equity'),asset_class:i>=4?'债券':'股票',tags:[],
  currency:'USD',ilas_platform:'非投连险-国际股票',data_tier:'A',quant_score:85-i,
  vol_3y:0.08,ret_3y_ann:0.06,max_dd_3y:-0.06,fee_pct:0.1,is_distributing:false
})) as unknown as QuantFundCatalogRow[];

it('keeps questionnaire limits and handles zero capital explicitly',()=>{
  const profile=normalizeProfile({initial_capital:0,max_equity_pct:0,max_drawdown_budget_pct:6});
  expect(profile.initial_capital).toBe(0);
  expect(getRiskEnvelope(profile)).toMatchObject({equity_hard_cap_pct:0,max_drawdown_pct:6});
});
it('does not widen a missing product scope',()=>{
  const p=normalizeProfile({product_scope:'cn_hk_dividend',initial_capital:10000});
  expect(buildCustomFundBaskets(rows,p,getRiskEnvelope(p)).scopedCount).toBe(0);
});
it('returns no basket when only equities exist under a conservative cap',()=>{
  const p=normalizeProfile({risk_level:'conservative',horizon_years:2,initial_capital:10000});
  expect(buildCustomFundBaskets(rows.slice(0,4),p,getRiskEnvelope(p)).baskets).toEqual([]);
});
for(const horizon of [2,4,10,20,25,30]) {
  for(const risk of ['conservative','moderate_conservative','balanced','growth','aggressive'] as const) {
    it('checks final weights for '+risk+' at '+horizon+' years',()=>{
      const p=normalizeProfile({risk_level:risk,horizon_years:horizon,initial_capital:20000,max_equity_pct:55});
      const env=getRiskEnvelope(p);
      const {baskets}=buildCustomFundBaskets(rows,p,env);
      if(horizon===2 && risk==='conservative') expect(baskets.length).toBeGreaterThan(0);
      for(const b of baskets) {
        expect(b.metrics.equity_pct).toBeLessThanOrEqual(Math.min(55,env.equity_hard_cap_pct));
        expect(b.holdings.reduce((s,h)=>s+h.weight_pct,0)).toBeCloseTo(100);
      }
    });
  }
}
