import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, Upload, ShieldCheck, RefreshCw } from 'lucide-react';
import { authHeaders } from '../../utils/auth';
import { extractFisConstraints } from '../../utils/riskConstraints';

/**
 * 弹窗：从云端选择三维风险问卷档案，或直接上传本地导出的 JSON 约束卡
 */
export default function RiskProfilePickerModal({
  open,
  onClose,
  onSelect,
  currentUser = null,
}) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');

  const isAdvisorOrAdmin =
    currentUser?.role === 'advisor' || currentUser?.role === 'admin';

  useEffect(() => {
    if (!open) return;
    let active = true;
    const endpoint = isAdvisorOrAdmin ? '/api/advisor/risk-profiles' : '/api/risk-profiles/mine';
    Promise.resolve().then(() => {
      if (!active) return;
      setLoading(true);
      setError('');
    });
    fetch(endpoint, { headers: authHeaders() })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.detail || `HTTP ${res.status}`);
        if (active) setItems(Array.isArray(data.profiles) ? data.profiles : []);
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, isAdvisorOrAdmin]);

  if (!open) return null;

  const handleFileImport = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}'));
        const c = extractFisConstraints(parsed);
        if (!c) throw new Error('JSON 中未找到有效的风险档位或 fis_lab_constraints');
        onSelect(parsed);
        onClose();
      } catch (err) {
        setError('导入失败：' + err.message);
      }
    };
    reader.readAsText(file, 'utf-8');
  };

  const filtered = items.filter((p) => {
    if (!search.trim()) return true;
    const t = search.toLowerCase();
    return [p.id, p.respondent_name, p.contact, p.archetype, p.client_name]
      .some((v) => String(v || '').toLowerCase().includes(t));
  });

  return createPortal(
    <div
      className="no-print"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 10200,
        background: 'rgba(10, 15, 25, 0.55)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
      onClick={onClose}
    >
      <div
        className="glass-card"
        style={{
          width: '100%',
          maxWidth: 680,
          maxHeight: '85vh',
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
          margin: 0,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <ShieldCheck size={18} style={{ color: 'var(--accent-color)' }} />
            <h3 style={{ margin: 0, fontSize: '1.05rem' }}>载入三维风险问卷档案 / 约束卡</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
          >
            <X size={18} />
          </button>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜索客户称呼 / 档案编号 / 行为原型..."
            className="atelier-input"
            style={{ flex: 1, minWidth: 200, fontSize: 13 }}
          />
          <label
            className="action-btn-secondary"
            style={{ cursor: 'pointer', fontSize: 12, padding: '7px 12px', display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <Upload size={13} /> 导入本地 JSON
            <input
              type="file"
              accept=".json,application/json"
              onChange={handleFileImport}
              style={{ display: 'none' }}
            />
          </label>
        </div>

        {error && (
          <div style={{ fontSize: 12, color: 'var(--danger)', background: 'var(--danger-bg)', padding: '8px 10px', borderRadius: 6 }}>
            {error}
          </div>
        )}

        <div style={{ overflowY: 'auto', maxHeight: '52vh', display: 'flex', flexDirection: 'column', gap: 8 }}>
          {loading ? (
            <div style={{ padding: 28, textAlign: 'center', fontSize: 13, color: 'var(--text-muted)' }}>
              <RefreshCw size={15} className="animate-spin" style={{ display: 'inline', marginRight: 6 }} />
              正在读取云端风险档案...
            </div>
          ) : filtered.length === 0 ? (
            <div style={{ padding: 28, textAlign: 'center', fontSize: 13, color: 'var(--text-muted)' }}>
              暂无匹配的云端档案，您也可点击右上角「导入本地 JSON」载入官网导出的约束文件。
            </div>
          ) : (
            filtered.map((p) => {
              const c = extractFisConstraints(p);
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    onSelect(p);
                    onClose();
                  }}
                  style={{
                    textAlign: 'left',
                    padding: '10px 14px',
                    borderRadius: 6,
                    border: '1px solid var(--border-subtle)',
                    background: 'var(--surface-subtle)',
                    cursor: 'pointer',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 12,
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13.5, color: 'var(--text-primary)' }}>
                      {p.respondent_name}{' '}
                      <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--text-muted)' }}>
                        ({p.id})
                      </span>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 3 }}>
                      L{p.effective_level} · {p.archetype || '—'} · 波动 {c?.target_vol_min_pct}–{c?.target_vol_max_pct}% · 权益上限 ≤{c?.max_equity_pct}%
                    </div>
                  </div>
                  <span style={{ fontSize: 11.5, color: 'var(--accent-color)', fontWeight: 600, flexShrink: 0 }}>
                    载入 →
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
