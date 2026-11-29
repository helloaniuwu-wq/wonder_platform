/**
 * 再平衡：目标权重编辑、预览、执行、撤销。
 * 从 App.jsx 原样搬出，行为不变。
 */
import { useState } from 'react';
import { apiFetch } from '../api/client';
import { reloadReportAndHistory } from '../utils/reportApi';

export function useRebalance({ activeId, setData, setHistoryData, setLoading, setCompTargets }) {
  const [showRebalanceModal, setShowRebalanceModal] = useState(false);
  const [rebalancePreview, setRebalancePreview] = useState(null);
  const [rebalanceDate, setRebalanceDate] = useState(new Date().toISOString().split('T')[0]);
  const [rebalanceDraftTargets, setRebalanceDraftTargets] = useState({}); // editable in modal Step 1
  const [rebalanceReinvestDiv, setRebalanceReinvestDiv] = useState(true);
  const [rebalanceRefreshing, setRebalanceRefreshing] = useState(false);

  // ── Undo Confirm Dialog State ────────────────────────────────────────────
  const [undoConfirmOpen, setUndoConfirmOpen] = useState(false);

  const handleUndoRebalance = () => {
    if (!activeId) return;
    setUndoConfirmOpen(true);
  };

  const handleUndoConfirmed = async () => {
    setUndoConfirmOpen(false);
    try {
      const res = await apiFetch(`/api/portfolios/rebalance/undo/${activeId}`, {
        method: 'POST',
      });
      const data = await res.json();
      if (data.status === 'success') {
        await reloadReportAndHistory(activeId, { setData, setHistoryData });
      } else {
        alert(`Failed to undo: ${data.message || 'Unknown error'}`);
      }
    } catch (err) {
      alert(`Error during undo: ${err}`);
    }
  };

  const fetchRebalancePreview = async (reinvestFlag) => {
    const params = new URLSearchParams();
    if (rebalanceDate) params.set('as_of_date', rebalanceDate);
    params.set('reinvest_dividends', reinvestFlag ? 'true' : 'false');
    const res = await apiFetch(`/api/portfolios/rebalance/preview/${activeId}?${params}`);
    const json = await res.json();
    setRebalancePreview(json);
    return json;
  };

  // Step 1: Open modal and load current target_allocations into draft editor
  const handleRebalancePreview = async () => {
    if (!activeId) return;
    try {
      // Load current saved targets to pre-populate the editor
      const pfRes = await apiFetch(`/api/portfolios/${activeId}`);
      const pfData = await pfRes.json();
      const savedTargets = pfData.target_allocations || {};
      const defaultReinvest = ['REINVEST', 'DRIP'].includes(
        String(pfData.dividend_strategy || '').toUpperCase()
      );
      setRebalanceReinvestDiv(defaultReinvest);
      setRebalanceDraftTargets(savedTargets);
      setRebalancePreview(null); // reset preview so modal starts on Step 1
      setShowRebalanceModal(true);
    } catch (e) {
      console.error(e);
    }
  };

  // Step 2: Save new targets to DB, then fetch fresh preview
  const handleRebalanceSaveAndCalc = async (draftTargets, reinvestOverride = rebalanceReinvestDiv) => {
    if (!activeId) return;
    // 1. Persist the edited targets
    await apiFetch(`/api/portfolios/${activeId}`, {
      method: 'PUT',
      body: { target_allocations: draftTargets }
    });
    // 2. Fetch the preview with updated targets
    await fetchRebalancePreview(reinvestOverride);
    // Also sync compTargets so composition modal stays consistent
    setCompTargets(draftTargets);
  };

  const handleRebalanceToggleReinvest = async (nextVal) => {
    const flag = Boolean(nextVal);
    setRebalanceReinvestDiv(flag);
    if (rebalancePreview !== null && activeId) {
      setRebalanceRefreshing(true);
      try {
        await fetchRebalancePreview(flag);
      } catch (e) {
        console.error(e);
      } finally {
        setRebalanceRefreshing(false);
      }
    }
  };

  const handleRebalanceExecute = async () => {
    setLoading(true);
    setShowRebalanceModal(false);
    try {
      const rbRes = await apiFetch(`/api/portfolios/rebalance/${activeId}`, {
        method: 'POST',
        body: {
          as_of_date: rebalanceDate || null,
          reinvest_dividends: rebalanceReinvestDiv,
        }
      });
      if (!rbRes.ok) {
        const err = await rbRes.json().catch(() => ({ detail: 'Unknown server error' }));
        alert(`⚠️ Rebalance 执行失败：${err.detail || rbRes.status}`);
        setLoading(false);
        return;
      }
      await reloadReportAndHistory(activeId, { setData, setHistoryData });
    } catch (e) {
      alert(`⚠️ Rebalance 网络错误：${e.message}`);
    } finally {
      setLoading(false);
    }
  };

  return {
    showRebalanceModal,
    setShowRebalanceModal,
    rebalancePreview,
    setRebalancePreview,
    rebalanceDate,
    setRebalanceDate,
    rebalanceDraftTargets,
    setRebalanceDraftTargets,
    rebalanceReinvestDiv,
    setRebalanceReinvestDiv,
    rebalanceRefreshing,
    handleRebalanceToggleReinvest,
    undoConfirmOpen,
    setUndoConfirmOpen,
    handleUndoRebalance,
    handleUndoConfirmed,
    handleRebalancePreview,
    handleRebalanceSaveAndCalc,
    handleRebalanceExecute,
  };
}
