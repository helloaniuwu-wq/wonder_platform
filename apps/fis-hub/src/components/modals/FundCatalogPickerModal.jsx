import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, X, SlidersHorizontal } from 'lucide-react';
import { filterAndSortFunds, fmtNum, fmtSignedPct, normalizeManagerName } from '../../utils/fundQuantUtils';
import { useLang } from '../../i18n/langCore';
import './FundCatalogPickerModal.css';

const pageSize = 30;
const idOf = f => String(f.code && f.code !== '—' ? f.code : f.slug || '').trim().toUpperCase();
const values = list => [...new Set(list.filter(Boolean))].sort().map(v => [v, v]);

// Unmount on cancel so a later session never inherits unchecked drafts.
export default function FundCatalogPickerModal({ open, ...props }) {
  return open ? <Picker {...props} /> : null;
}

function Picker({ funds = [], existingIds = [], onClose, onConfirm }) {
  const en = useLang().lang === 'en';
  const dialog = useRef(null);
  const list = useRef(null);
  const [filters, setFilters] = useState({});
  const [advanced, setAdvanced] = useState(false);
  const [selected, setSelected] = useState([]);
  const [review, setReview] = useState(false);
  const [page, setPage] = useState(0);
  const [sort, setSort] = useState('quant_score:desc');
  useEffect(() => {
    const el = dialog.current;
    el.showModal();
    return () => el.close();
  }, []);
  const existing = new Set(existingIds.map(v => String(v).trim().toUpperCase()));
  const included = f => [idOf(f), f.slug, f.isin, f.aia_code].some(v => v && existing.has(String(v).toUpperCase()));
  const ids = selected.filter(id => funds.some(f => idOf(f) === id && !included(f)));
  const matches = useMemo(() => {
    const [sortKey, sortOrder] = sort.split(':');
    return filterAndSortFunds(funds, { ...filters, sortKey, sortOrder });
  }, [funds, filters, sort]);
  const rows = review ? funds.filter(f => ids.includes(idOf(f))) : matches;
  const count = Math.max(1, Math.ceil(rows.length / pageSize));
  const current = Math.min(page, count - 1);
  const go = n => { setPage(n); list.current?.scrollTo(0, 0); };
  const change = (key, value) => {
    const next = { ...filters, [key]: value };
    if (!value) delete next[key];
    setFilters(next);
    setReview(false);
    go(0);
  };
  const reset = () => { setFilters({}); setSort('quant_score:desc'); setReview(false); go(0); };
  const field = (key, label, options) => (
    <select aria-label={label} className="atelier-select" value={filters[key] || ''}
      onChange={e => change(key, e.target.value)}>
      <option value="">{label}</option>
      {options.map(([v, name]) => <option key={v} value={v}>{name}</option>)}
    </select>
  );
  const toggle = id => setSelected(old => old.includes(id) ? old.filter(v => v !== id) : [...old, id]);
  const extraCount = Object.keys(filters).filter(k => !['q','platformGroup','assetClass','currency'].includes(k)).length;
  return (
    <dialog ref={dialog} className="fund-picker" aria-label={en ? 'Fund library' : '基金库'}
      onCancel={e => { e.preventDefault(); onClose(); }}>
      <header>
        <strong>{en ? 'Fund library' : '从基金库添加'} · {funds.length}</strong>
        <button type="button" aria-label={en ? 'Close' : '关闭'} onClick={onClose}><X size={18}/></button>
      </header>
      <div className="fp-search">
        <Search size={17}/>
        <input autoFocus type="search" className="atelier-input" value={filters.q || ''}
          aria-label={en ? 'Search funds' : '搜索基金'} placeholder={en ? 'Name, code, ISIN, manager or tag' : '名称、代码、ISIN、管理人或标签'}
          onKeyDown={e => { if (e.key === 'Backspace') e.stopPropagation(); }}
          onChange={e => change('q', e.target.value)}/>
        <button type="button" aria-expanded={advanced} onClick={() => setAdvanced(!advanced)}>
          <SlidersHorizontal size={15}/> {en ? 'Filters' : '更多筛选'}{extraCount > 0 && ' · ' + extraCount}
        </button>
      </div>
      <div className="fp-options">
        {field('platformGroup', en ? 'All platforms' : '全部平台', [
          ['aia','AIA TMP2'], ['non_ilas',en ? 'Non-ILAS' : '非投连险'], ['eu_ucits','IE / LU UCITS'],
          ['us_intl',en ? 'US / Intl / JP' : '美股 / 国际 / 日本'], ['cn_hk',en ? 'China / HK' : '内地 / 香港'], ['bonds',en ? 'Bonds' : '债券基金']])}
        {field('assetClass', en ? 'Asset class' : '资产类别', values(funds.map(f => f.asset_class)))}
        {field('currency', en ? 'Currency' : '计价币种', values(funds.map(f => f.currency)))}
        <select className="atelier-select" aria-label={en ? 'Sort' : '排序'} value={sort} onChange={e => {setSort(e.target.value); go(0);}}>
          <option value="quant_score:desc">{en ? 'Score ↓' : '评分从高到低'}</option>
          <option value="fee_pct:asc">{en ? 'Fee ↑' : '费率从低到高'}</option>
          <option value="vol_3y:asc">{en ? '3Y volatility ↑' : '三年波动从低到高'}</option>
          <option value="ret_3y_ann:desc">{en ? '3Y return ↓' : '三年年化从高到低'}</option>
          <option value="sharpe_3y:desc">{en ? 'Sharpe ↓' : '夏普比率从高到低'}</option>
        </select>
        {advanced && <>
          {field('manager', en ? 'Manager' : '基金管理人', values(funds.map(f => normalizeManagerName(f.manager))))}
          {field('region', en ? 'Market' : '市场区域', [['us',en?'US':'美国'],['global',en?'Global':'全球'],['cn_hk',en?'China / HK':'内地 / 香港'],['japan',en?'Japan':'日本'],['europe',en?'Europe':'欧洲'],['apac_em',en?'Asia / EM':'亚太 / 新兴']])}
          {field('domicile', en ? 'Domicile' : '注册地', [['ie','IE · 爱尔兰'],['lu','LU · 卢森堡'],['us','US · 美国'],['hk','HK · 香港'],['cn','CN · 中国内地'],['jp','JP · 日本']])}
          {field('distType', en ? 'Share class' : '派息方式', [['acc',en?'Accumulating':'累积型'],['dist',en?'Distributing':'派息型']])}
          {field('grade', en ? 'Grade' : '量化评级', values(funds.map(f => f.quant_grade)))}
          {field('tier', en ? 'Data tier' : '数据等级', values(funds.map(f => f.data_tier)))}
          {field('maxFee', en ? 'Fee cap' : '费率上限', [0.2,0.5,1,1.5,2].map(v => [v,'≤ '+v+'%']))}
          {field('role', en ? 'Role' : '组合角色', [['core',en?'Core':'核心'],['satellite',en?'Satellite':'卫星']])}
        </>}
      </div>
      <nav>
        <span aria-live="polite">{review ? (en?'Selected':'已选') : (en?'Matches':'匹配')} {rows.length}</span>
        <button type="button" onClick={reset}>{en?'Reset':'重置筛选'}</button>
        <button type="button" disabled={!current} onClick={() => go(current-1)}>{en?'Prev':'上一页'}</button>
        {current+1}/{count}
        <button type="button" disabled={current+1>=count} onClick={() => go(current+1)}>{en?'Next':'下一页'}</button>
      </nav>
      <div className="fp-results" ref={list}>
        {!rows.length && <p>{!funds.length ? (en?'Catalog unavailable':'暂无基金数据') : review ? (en?'Selection empty':'暂无已选基金') : (en?'No matches. Reset filters.':'无匹配基金，请调整或重置筛选。')}</p>}
        {rows.slice(current*pageSize, (current+1)*pageSize).map(f => {
          const id = idOf(f);
          const added = included(f);
          return <label key={f.slug || id} className="fp-item">
            <input type="checkbox" disabled={added || !id} checked={added || ids.includes(id)} onChange={() => toggle(id)}/>
            <span><b>{id}</b> {en && f.name_en || f.name}
              <small>{[f.currency, f.asset_class, f.ilas_platform, added && (en?'Already added':'已加入')].filter(Boolean).join(' · ')}</small>
            </span>
            <span className="fp-stats">
              <span><small>{en?'Fee':'费率'}</small>{f.fee_pct == null ? '—' : fmtNum(f.fee_pct)+'%'}</span>
              <span><small>{en?'3Y Ann':'三年年化'}</small>{fmtSignedPct(f.ret_3y_ann)}</span>
              <span><small>{en?'3Y Vol':'三年波动'}</small>{f.vol_3y == null ? '—' : fmtNum(f.vol_3y*100)+'%'}</span>
              <span><small>{en?'Sharpe':'夏普'}</small>{fmtNum(f.sharpe_3y)}</span>
              <span><small>{en?'Grade':'评级'}</small>{f.quant_grade || '—'}</span>
            </span>
          </label>;
        })}
      </div>
      <footer>
        <button type="button" disabled={!review && !ids.length} onClick={() => {setReview(!review);go(0);}}>
          {review ? (en?'Back to results':'返回列表') : (en?'Review':'查看已选')} ({ids.length})
        </button>
        <button type="button" onClick={onClose}>{en?'Cancel':'取消'}</button>
        <button type="button" className="fp-add" disabled={!ids.length} onClick={() => {onConfirm(ids); onClose();}}>
          {en?'Add':'确认加入'} ({ids.length})
        </button>
      </footer>
    </dialog>
  );
}
