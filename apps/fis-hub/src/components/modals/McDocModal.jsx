import React from 'react';
import { HelpCircle } from 'lucide-react';

const McDocModal = ({ showMcDoc, setShowMcDoc }) => {
  if (!showMcDoc) return null;
  return (
    <div className="modal-overlay" onClick={() => setShowMcDoc(false)}>
      <div className="modal-content glass-card" style={{ maxWidth: '860px', width: '92%', maxHeight: '85dvh', overflow: 'hidden', display: 'flex', flexDirection: 'column' }} onClick={e => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', paddingBottom: '15px', borderBottom: '1px solid var(--border-subtle)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <HelpCircle style={{ color: 'var(--accent-color)' }} size={22} aria-hidden="true" />
            <h2 style={{ margin: 0, fontSize: '1.5rem' }}>Monte Carlo Simulation Guide</h2>
          </div>
          <button
            type="button"
            onClick={() => setShowMcDoc(false)}
            className="action-btn-secondary"
            style={{ padding: '5px 12px' }}
          >
            Close
          </button>
        </div>

        <div style={{ overflowY: 'auto', paddingRight: '8px', fontSize: '0.92rem', lineHeight: '1.65', color: 'var(--text-secondary)' }}>
          <div style={{ background: 'var(--surface-subtle)', borderLeft: '3px solid var(--accent-color)', padding: '14px 16px', borderRadius: 'var(--card-radius)', marginBottom: '20px', color: 'var(--text-primary)' }}>
            <p style={{ margin: 0, fontWeight: 500 }}>This guide explains how the Monte Carlo engine works, what each parameter means, and how to interpret the projection results.</p>
          </div>

          <h3>1. Function Overview</h3>
          <p>The Monte Carlo simulation assesses future portfolio outcomes across <b>1,000 antithetic variance-reduced correlated multi-asset paths</b> (statistically comparable to 3,000+ standard i.i.d. draws, plus 4 macro regime stress matrices &amp; rebalancing alpha benchmarks), rather than a single linear average.</p>

          <h3>2. Core Engine: Multi-Asset Cholesky + Mean-Reversion Damping</h3>
          <p>Instead of collapsing the portfolio into a single-asset random walk, the engine runs <b>Cholesky Decomposition</b> across active assets using cross-cycle Ledoit-Wolf shrunk covariance and applies gentle <b>mean-reversion / pull-to-par damping</b> (stronger for fixed income, milder for equities) so long-term cones remain economically realistic.</p>
          <div style={{ background: 'var(--surface-subtle)', border: '1px solid var(--border-subtle)', padding: '14px', borderRadius: 'var(--card-radius)', fontFamily: 'var(--font-mono)', color: 'var(--text-primary)', marginBottom: '15px' }}>
            r_k(t) = exp[ (μ_k - 0.5 σ_k²) - κ_k · u_k(t-1) + (L · Z_t)_k ] - 1
          </div>
          <p><b>Sample Confidence & Rate-Cycle Calibration:</b> Assets with &lt;3Y real un-stitched history anchor 100% to cross-cycle priors (0% short-sample extrapolation), while 3–9Y holdings receive survivorship-bias haircuts. Bond expectations explicitly price yield-to-maturity, roll-down, and short-rate reinvestment decay rather than extrapolating 5-year rate-hike losses.</p>

          <h3>3. Parameters, Rebalancing & Regimes</h3>
          <div className="table-container" style={{ marginBottom: '20px' }}>
            <table>
              <thead>
                <tr>
                  <th>Parameter</th>
                  <th>Meaning</th>
                </tr>
              </thead>
              <tbody>
                <tr><td><b>Rebalance Discipline</b></td><td>Compare <b>Annual</b>, <b>±5% Valuation Corridor</b>, and <b>Buy &amp; Hold</b> (tracks volatility-harvesting bonus in bps/yr).</td></tr>
                <tr><td><b>4 Macro Regimes</b></td><td>Baseline Cross-Cycle, Rate-Cut Slowdown, Stagflation Re-Hike, and 3-Year Early Bear Sequence Risk.</td></tr>
                <tr><td><b>Intraday Drawdown Cal.</b></td><td>Brownian-bridge adjustment converting discrete year-end drawdowns into realistic intra-year peak-to-trough depth.</td></tr>
                <tr><td><b>Annual Add / Draw</b></td><td>Withdrawals precede contributions and can adjust for inflation automatically.</td></tr>
              </tbody>
            </table>
          </div>

          <h3>4. Interpreting Results</h3>
          <ul style={{ paddingLeft: '20px' }}>
            <li><b>P90 (Optimistic):</b> The top 10% of scenarios (Bull market).</li>
            <li><b>P50 (Neutral):</b> The median outcome. Most representable baseline for planning.</li>
            <li><b>P10 (Pessimistic):</b> The bottom 10% of outcomes (Bear market/Crisis).</li>
            <li><b>Real Purchasing Power (Dashed):</b> Nominal P50 adjusted by your inflation setting. Represents what the money is worth in "today's dollars."</li>
          </ul>

          <h3>5. Success Probability</h3>
          <p>The percentage shown in top-right identifies how many paths ended <b>above your target goal</b>.
            <span style={{ color: 'var(--success)', fontWeight: 600 }}> &gt;80% is considered safe</span>,
            <span style={{ color: 'var(--warning)', fontWeight: 600 }}> 50-80% has moderate risk</span>,
            <span style={{ color: 'var(--danger)', fontWeight: 600 }}> &lt;50% suggests your goals may be unrealistic</span>.
          </p>
        </div>

        <div style={{ marginTop: '16px', paddingTop: '12px', borderTop: '1px solid var(--border-subtle)', textAlign: 'center', fontSize: '0.76rem', color: 'var(--text-muted)' }}>
          Source: Wonder Financial Intelligence Engine v2.4 (Monte Carlo GBM)
        </div>
      </div>
    </div>
  );
};

export default McDocModal;
