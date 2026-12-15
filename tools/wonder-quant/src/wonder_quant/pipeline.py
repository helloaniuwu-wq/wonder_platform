from __future__ import annotations

import math
import uuid
from datetime import date, timedelta
from pathlib import Path
from typing import Any

import pandas as pd
import yaml

from wonder_quant import __version__
from wonder_quant.alerting import send_local_alert
from wonder_quant.catalog import load_catalog
from wonder_quant.compute import compute_all_metrics
from wonder_quant.config import CONFIG_DIR, Settings, now_hkt
from wonder_quant.d1_client import D1Client
from wonder_quant.fetchers import CircuitOpenError
from wonder_quant.fetchers.aia import fetch_aia_tmp2_snapshot
from wonder_quant.fetchers.csv_import import load_manual_csv
from wonder_quant.fetchers.eastmoney import fetch_eastmoney_batch
from wonder_quant.fetchers.tencent import fetch_tencent_batch
from wonder_quant.fetchers.yahoo import fetch_yahoo_batch
from wonder_quant.macro import fetch_macro_snapshot
from wonder_quant.models import FundMetrics, FundRecord, MacroSnapshot, PipelineRunSummary
from wonder_quant.storage import (
    FetchLedger,
    atomic_write_json,
    atomic_write_parquet,
    read_parquet_or_empty,
)
from wonder_quant.writeback import writeback_to_vault

NAV_COLS = ["slug", "nav_date", "nav", "adj_nav", "dividend", "series_type", "source"]
FX_COLS = ["pair", "rate_date", "rate", "source"]
BM_COLS = ["code", "currency", "nav_date", "close_price", "adj_close"]


def _load_benchmarks_cfg() -> dict[str, Any]:
    return yaml.safe_load((CONFIG_DIR / "benchmarks.yaml").read_text(encoding="utf-8")) or {}


def _merge_nav_frames(existing: pd.DataFrame, incoming: pd.DataFrame) -> pd.DataFrame:
    if existing.empty:
        combined = incoming.copy()
    elif incoming.empty:
        combined = existing.copy()
    else:
        combined = pd.concat([existing, incoming], ignore_index=True)
    if combined.empty:
        return pd.DataFrame(columns=NAV_COLS)
    # Priority: manual_csv > official_aia > market_etf/cn_open_fund > proxy_underlying
    prio = {"proxy_underlying": 1, "market_etf": 2, "cn_open_fund": 2, "official_aia": 3, "manual_csv": 4}
    combined["_prio"] = combined["series_type"].map(prio).fillna(1)
    combined = (
        combined.sort_values(["slug", "nav_date", "_prio"])
        .drop_duplicates(subset=["slug", "nav_date"], keep="last")
        .drop(columns=["_prio"])
        .reset_index(drop=True)
    )
    return combined[NAV_COLS]


def _stitch_aia_official_onto_proxy(df_slug: pd.DataFrame) -> pd.DataFrame:
    """
    Chain the unadjusted official-AIA snapshot tail onto the last adjusted history level
    so the total-return series stays continuous across the source switch.

    The old implementation required BOTH `official_aia` and `proxy_underlying` labels. Real
    Tier-B funds (e.g. Z07_F) can carry only `official_aia` labels even though their history
    comes from a proxy/CSV with accumulated dividend adjustment; the guard silently skipped
    stitching and produced a fake -32% one-day collapse at the switch. Identify the official
    tail by label OR source, and anchor on the last valid pre-tail row of ANY series_type.
    """
    work = df_slug.sort_values("nav_date").reset_index(drop=True)
    if work.empty or "adj_nav" not in work.columns or "nav" not in work.columns:
        return work

    nav = work["nav"].astype(float)
    adj = work["adj_nav"].astype(float)
    valid = (nav > 0) & (adj > 0) & nav.notna() & adj.notna()
    if int(valid.sum()) < 2:
        return work

    types = work["series_type"].astype(str) if "series_type" in work.columns else pd.Series("", index=work.index)
    sources = work["source"].astype(str) if "source" in work.columns else pd.Series("", index=work.index)
    official = valid & (types.eq("official_aia") | sources.eq("aia_fundinfo2"))
    if not bool(official.any()):
        return work

    first_official_pos = int(work.index[official][0])
    if first_official_pos == 0:
        # Everything is tagged official/aia: fall back to a data-driven ratio break where
        # adj_nav/nav collapses to ~1.0 (unadjusted official) after an adjusted history.
        ratio = adj / nav.where(nav > 0)
        unadjusted = valid & (ratio.sub(1.0).abs() <= 0.005)
        positions = [int(p) for p in work.index[unadjusted]]
        if len(positions) < 2:
            return work
        # The tail is the final contiguous run of unadjusted rows; anchor is just before it.
        tail_start = positions[-1]
        for pos in reversed(positions[:-1]):
            if pos != tail_start - 1:
                break
            tail_start = pos
        if tail_start == 0:
            return work
        first_official_pos = tail_start
        official = unadjusted & (work.index >= tail_start)

    pre = work.iloc[:first_official_pos].loc[valid.iloc[:first_official_pos]]
    if pre.empty:
        return work
    pre_types = types.iloc[:first_official_pos].loc[pre.index]
    proxy_pre = pre.loc[pre_types.eq("proxy_underlying")]
    anchor_pool = proxy_pre if not proxy_pre.empty else pre
    anchor_adj = float(anchor_pool["adj_nav"].astype(float).iloc[-1])
    base_aia_nav = float(nav.loc[official].iloc[0])
    if anchor_adj <= 0 or base_aia_nav <= 0:
        return work
    scale = anchor_adj / base_aia_nav
    if not math.isfinite(scale) or scale <= 0:
        return work
    work.loc[official, "adj_nav"] = (work.loc[official, "nav"].astype(float) * scale).round(6)
    return work


def _stitch_incremental_series(
    existing: pd.DataFrame,
    incoming: pd.DataFrame,
    date_col: str,
    adj_col: str,
    key_col: str,
    key_val: str,
) -> pd.DataFrame:
    """When an incremental 40-day refresh sees an ex-dividend/split shift in adj_nav, rescale pre-window history smoothly."""
    if existing.empty or incoming.empty:
        return incoming
    ex_sub = existing[existing[key_col] == key_val].copy()
    if ex_sub.empty:
        return incoming
    inc_first = str(incoming[date_col].min())
    ex_dates = set(ex_sub[date_col].astype(str))
    inc_map = {str(r[date_col]): float(r[adj_col]) for _, r in incoming.iterrows() if float(r[adj_col]) > 0}
    scale = 1.0
    for d in sorted(ex_dates):
        if d >= inc_first and d in inc_map:
            ex_val = float(ex_sub.loc[ex_sub[date_col] == d, adj_col].iloc[0])
            if ex_val > 0 and inc_map[d] > 0:
                ratio = inc_map[d] / ex_val
                if abs(ratio - 1.0) > 0.002 and 0.1 <= ratio <= 10.0:
                    scale = ratio
            break
    if abs(scale - 1.0) > 0.002:
        # Modify existing rows prior to inc_first directly in a copy of ex_sub and return combined
        pre = ex_sub[ex_sub[date_col] < inc_first].copy()
        if not pre.empty:
            pre[adj_col] = (pre[adj_col].astype(float) * scale).round(6)
            return pd.concat([pre, incoming], ignore_index=True)
    return incoming


def run_fetch(
    settings: Settings,
    force: bool = False,
    dry_run: bool = False,
    limit_yahoo: int | None = None,
    full_backfill: bool = False,
) -> PipelineRunSummary:
    settings.ensure_runtime_dirs()
    today_str = now_hkt().strftime("%Y-%m-%d")
    started_at = now_hkt().isoformat(timespec="seconds")
    run_id = f"daily-{now_hkt().strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6]}"
    ledger = FetchLedger(settings.state_dir)

    funds = load_catalog(settings.vault_fund_dir)
    trackable = [f for f in funds if f.is_trackable]
    bm_cfg = _load_benchmarks_cfg()

    summary = PipelineRunSummary(
        run_id=run_id,
        job_type="daily_data",
        started_at=started_at,
        total_funds=len(trackable),
        host_name=settings.host_id,
    )

    if dry_run:
        summary.status = "ok"
        summary.finished_at = now_hkt().isoformat(timespec="seconds")
        return summary

    nav_path = settings.cache_dir / "nav.parquet"
    fx_path = settings.cache_dir / "fx.parquet"
    bm_path = settings.cache_dir / "benchmarks.parquet"

    existing_nav = read_parquet_or_empty(nav_path, NAV_COLS)
    existing_fx = read_parquet_or_empty(fx_path, FX_COLS)
    existing_bm = read_parquet_or_empty(bm_path, BM_COLS)

    new_nav_rows: list[pd.DataFrame] = []
    alerts: list[str] = []
    circuit_tripped = False

    # ── 1. AIA HK FundInfo2 (single request) ───────────────────────────────
    aia_funds = [f for f in trackable if f.primary_source == "aia_fundinfo2" and f.aia_code]
    aia_by_code = {f.aia_code.upper(): f for f in aia_funds if f.aia_code}
    if force or not ledger.fetched_today("aia_fundinfo2", today_str):
        try:
            aia_snap = fetch_aia_tmp2_snapshot(proxy=settings.https_proxy or None)
            rows = []
            aia_dates: list[str] = []
            for item in aia_snap:
                f = aia_by_code.get(item["aia_code"])
                if not f:
                    continue
                aia_dates.append(item["nav_date"])
                rows.append(
                    {
                        "slug": f.slug,
                        "nav_date": item["nav_date"],
                        "nav": item["nav"],
                        "adj_nav": item["nav"],
                        "dividend": 0.0,
                        "series_type": "official_aia",
                        "source": "aia_fundinfo2",
                    }
                )
            if rows:
                new_nav_rows.append(pd.DataFrame(rows))
                summary.aia_valuation_date = max(aia_dates)
                ledger.mark_source("aia_fundinfo2", today_str, "ok", f"{len(rows)} funds @ {summary.aia_valuation_date}")
            else:
                alerts.append("AIA FundInfo2 returned 0 matched funds")
        except CircuitOpenError as exc:
            circuit_tripped = True
            alerts.append(str(exc))
            ledger.mark_source("aia_fundinfo2", today_str, "circuit_open", str(exc))
        except Exception as exc:
            alerts.append(f"AIA fetch error: {exc}")

    # ── 2. Tencent hfq (A-share / HK-Connect ETFs + sh510300 benchmark) ────
    tx_funds = [f for f in trackable if f.primary_source == "tencent_hfq" and f.cn_code]
    if force or full_backfill or not ledger.fetched_today("tencent_hfq", today_str):
        tx_codes = list({f.cn_code for f in tx_funds if f.cn_code} | {"sh510300"})
        inc_start_tx = (date.today() - timedelta(days=settings.incremental_days)).isoformat()
        existing_bm_codes = set(existing_bm["code"].astype(str)) if not existing_bm.empty else set()
        existing_nav_slugs = set(existing_nav["slug"].astype(str)) if not existing_nav.empty else set()
        code_to_slug = {f.cn_code: f.slug for f in tx_funds if f.cn_code}
        deep_tx = [
            c
            for c in tx_codes
            if full_backfill
            or ledger.get_d1_hash(f"backfill15y:tx:{c}") != "done"
            or (c == "sh510300" and "sh510300" not in existing_bm_codes)
            or (c != "sh510300" and code_to_slug.get(c) not in existing_nav_slugs)
        ]
        inc_tx = [c for c in tx_codes if c not in deep_tx]
        try:
            tx_map: dict[str, pd.DataFrame] = {}
            tx_errs: dict[str, str] = {}
            if deep_tx:
                m_deep, e_deep = fetch_tencent_batch(deep_tx, years=settings.history_years)
                tx_map.update(m_deep)
                tx_errs.update(e_deep)
                for c in m_deep:
                    ledger.set_d1_hash(f"backfill15y:tx:{c}", "done")
            if inc_tx:
                m_inc, e_inc = fetch_tencent_batch(inc_tx, years=1, start_date=inc_start_tx)
                tx_map.update(m_inc)
                tx_errs.update(e_inc)
            for f in tx_funds:
                if f.cn_code and f.cn_code in tx_map:
                    df = tx_map[f.cn_code].copy()
                    df["slug"] = f.slug
                    df["series_type"] = "market_etf"
                    df["source"] = "tencent_hfq"
                    if f.cn_code in inc_tx:
                        df = _stitch_incremental_series(existing_nav, df[NAV_COLS], "nav_date", "adj_nav", "slug", f.slug)
                    new_nav_rows.append(df[NAV_COLS])
            if "sh510300" in tx_map:
                b_df = tx_map["sh510300"].copy()
                b_df["code"] = "sh510300"
                b_df["currency"] = "CNY"
                b_df = b_df.rename(columns={"nav": "close_price", "adj_nav": "adj_close"})
                if "sh510300" in inc_tx:
                    b_df = _stitch_incremental_series(existing_bm, b_df[BM_COLS], "nav_date", "adj_close", "code", "sh510300")
                existing_bm = (
                    pd.concat([existing_bm, b_df[BM_COLS]], ignore_index=True)
                    .drop_duplicates(subset=["code", "nav_date"], keep="last")
                    .sort_values(["code", "nav_date"])
                )
            ledger.mark_source("tencent_hfq", today_str, "ok", f"ok={len(tx_map)} err={len(tx_errs)}")
        except CircuitOpenError as exc:
            circuit_tripped = True
            alerts.append(str(exc))
            ledger.mark_source("tencent_hfq", today_str, "circuit_open", str(exc))
        except Exception as exc:
            alerts.append(f"Tencent fetch error: {exc}")

    # ── 3. EastMoney / AkShare (CN open-end mutual funds) ──────────────────
    em_funds = [f for f in trackable if f.primary_source == "eastmoney_open" and f.cn_code]
    if em_funds and (force or full_backfill or not ledger.fetched_today("eastmoney_open", today_str)):
        try:
            em_map, em_errs = fetch_eastmoney_batch([f.cn_code for f in em_funds if f.cn_code], years=settings.history_years)
            for f in em_funds:
                if f.cn_code and f.cn_code in em_map:
                    df = em_map[f.cn_code].copy()
                    df["slug"] = f.slug
                    df["series_type"] = "cn_open_fund"
                    df["source"] = "eastmoney_open"
                    new_nav_rows.append(df[NAV_COLS])
            ledger.mark_source("eastmoney_open", today_str, "ok", f"ok={len(em_map)} err={len(em_errs)}")
        except CircuitOpenError as exc:
            circuit_tripped = True
            alerts.append(str(exc))
            ledger.mark_source("eastmoney_open", today_str, "circuit_open", str(exc))
        except Exception as exc:
            alerts.append(f"EastMoney fetch error: {exc}")

    # ── 4. Yahoo Finance (yfinance curl_cffi): ETFs + AIA 0P/ISIN backfill + Benchmarks + FX
    if force or full_backfill or not ledger.fetched_today("yfinance", today_str):
        yf_fund_targets: list[tuple[FundRecord, str, str]] = []
        for f in trackable:
            if f.primary_source == "yfinance" and f.yahoo_ticker:
                yf_fund_targets.append((f, f.yahoo_ticker, "market_etf"))
            elif f.primary_source == "aia_fundinfo2" and f.yahoo_ticker:
                yf_fund_targets.append((f, f.yahoo_ticker, "proxy_underlying"))

        bm_tickers = {
            code: cfg["ticker"]
            for code, cfg in (bm_cfg.get("benchmarks") or {}).items()
            if cfg.get("source") == "yfinance"
        }
        fx_tickers = {pair: cfg["yahoo_ticker"] for pair, cfg in (bm_cfg.get("fx_pairs") or {}).items()}

        fund_tickers = list(dict.fromkeys(t for _, t, _ in yf_fund_targets))
        if limit_yahoo is not None:
            fund_tickers = fund_tickers[:limit_yahoo]
        all_yf = list(dict.fromkeys(list(bm_tickers.values()) + list(fx_tickers.values()) + fund_tickers))

        inc_start_yf = (date.today() - timedelta(days=settings.incremental_days)).isoformat()
        existing_nav_slugs = set(existing_nav["slug"].astype(str)) if not existing_nav.empty else set()
        existing_bm_codes = set(existing_bm["code"].astype(str)) if not existing_bm.empty else set()
        existing_fx_pairs = set(existing_fx["pair"].astype(str)) if not existing_fx.empty else set()

        # Check which yahoo tickers have existing data for at least one mapped target
        ticker_has_cache: set[str] = set()
        for f, t, _ in yf_fund_targets:
            if f.slug in existing_nav_slugs:
                ticker_has_cache.add(t)
        for code, t in bm_tickers.items():
            if code in existing_bm_codes:
                ticker_has_cache.add(t)
        for pair, t in fx_tickers.items():
            if pair in existing_fx_pairs:
                ticker_has_cache.add(t)

        deep_yf = [
            t
            for t in all_yf
            if full_backfill
            or ledger.get_d1_hash(f"backfill15y:yf:{t}") != "done"
            or t not in ticker_has_cache
        ]
        inc_yf = [t for t in all_yf if t not in deep_yf]

        try:
            yf_map: dict[str, pd.DataFrame] = {}
            yf_errs: dict[str, str] = {}
            if deep_yf:
                m_deep, e_deep = fetch_yahoo_batch(deep_yf, years=settings.history_years)
                yf_map.update(m_deep)
                yf_errs.update(e_deep)
                for t in m_deep:
                    ledger.set_d1_hash(f"backfill15y:yf:{t}", "done")
            if inc_yf:
                m_inc, e_inc = fetch_yahoo_batch(inc_yf, start_date=inc_start_yf, years=1)
                yf_map.update(m_inc)
                yf_errs.update(e_inc)

            inc_yf_set = set(inc_yf)
            for f, ticker, s_type in yf_fund_targets:
                if ticker in yf_map:
                    df = yf_map[ticker].copy()
                    df["slug"] = f.slug
                    df["series_type"] = s_type
                    df["source"] = "yfinance"
                    if ticker in inc_yf_set:
                        df = _stitch_incremental_series(existing_nav, df[NAV_COLS], "nav_date", "adj_nav", "slug", f.slug)
                    new_nav_rows.append(df[NAV_COLS])

            # Benchmarks
            bm_frames = [existing_bm]
            for code, cfg in (bm_cfg.get("benchmarks") or {}).items():
                if cfg.get("source") == "yfinance" and cfg["ticker"] in yf_map:
                    b_df = yf_map[cfg["ticker"]].copy()
                    b_df["code"] = code
                    b_df["currency"] = cfg.get("currency", "USD")
                    b_df = b_df.rename(columns={"nav": "close_price", "adj_nav": "adj_close"})
                    if cfg["ticker"] in inc_yf_set:
                        b_df = _stitch_incremental_series(existing_bm, b_df[BM_COLS], "nav_date", "adj_close", "code", code)
                    bm_frames.append(b_df[BM_COLS])
            existing_bm = (
                pd.concat([x for x in bm_frames if not x.empty], ignore_index=True)
                .drop_duplicates(subset=["code", "nav_date"], keep="last")
                .sort_values(["code", "nav_date"])
                if any(not x.empty for x in bm_frames)
                else existing_bm
            )

            # FX pairs
            fx_frames = [existing_fx]
            for pair, y_tick in fx_tickers.items():
                if y_tick in yf_map:
                    f_df = yf_map[y_tick][["nav_date", "nav"]].rename(columns={"nav_date": "rate_date", "nav": "rate"})
                    f_df["pair"] = pair
                    f_df["source"] = "yfinance"
                    fx_frames.append(f_df[FX_COLS])
            existing_fx = (
                pd.concat([x for x in fx_frames if not x.empty], ignore_index=True)
                .drop_duplicates(subset=["pair", "rate_date"], keep="last")
                .sort_values(["pair", "rate_date"])
                if any(not x.empty for x in fx_frames)
                else existing_fx
            )
            ledger.mark_source("yfinance", today_str, "ok", f"ok={len(yf_map)} err={len(yf_errs)}")
        except CircuitOpenError as exc:
            circuit_tripped = True
            alerts.append(str(exc))
            ledger.mark_source("yfinance", today_str, "circuit_open", str(exc))
        except Exception as exc:
            alerts.append(f"Yahoo batch error: {exc}")

    # Persist updated caches atomically
    incoming_df = pd.concat(new_nav_rows, ignore_index=True) if new_nav_rows else pd.DataFrame(columns=NAV_COLS)
    merged_nav = _merge_nav_frames(existing_nav, incoming_df)
    if not merged_nav.empty:
        # Normalize the official-AIA tail in the cache itself, not just downstream at
        # compute/push time. Otherwise every later incremental fetch re-appends raw
        # adj_nav=nav snapshots onto an unadjusted tail and reintroduces the same break.
        merged_nav = pd.concat(
            [_stitch_aia_official_onto_proxy(grp) for _, grp in merged_nav.groupby("slug", sort=False)],
            ignore_index=True,
        )[NAV_COLS]
        atomic_write_parquet(nav_path, merged_nav)
    if not existing_fx.empty:
        atomic_write_parquet(fx_path, existing_fx)
    if not existing_bm.empty:
        atomic_write_parquet(bm_path, existing_bm)

    # Summarize coverage
    covered_slugs = set(merged_nav["slug"].unique()) if not merged_nav.empty else set()
    summary.succeeded_funds = sum(1 for f in trackable if f.slug in covered_slugs)
    summary.failed_funds = summary.total_funds - summary.succeeded_funds
    summary.failure_rate = round(summary.failed_funds / max(1, summary.total_funds), 4)
    if not merged_nav.empty:
        summary.max_valuation_date = str(merged_nav["nav_date"].max())
        aia_only = merged_nav[merged_nav["series_type"] == "official_aia"]
        if not aia_only.empty and not summary.aia_valuation_date:
            summary.aia_valuation_date = str(aia_only["nav_date"].max())

    if summary.failure_rate > settings.failure_rate_alert_threshold:
        alerts.append(f"Fetch failure rate {summary.failure_rate:.1%} exceeded threshold {settings.failure_rate_alert_threshold:.0%}")

    summary.alerts = alerts
    summary.finished_at = now_hkt().isoformat(timespec="seconds")
    if circuit_tripped:
        summary.status = "circuit_open"
    elif alerts:
        summary.status = "partial"
    else:
        summary.status = "ok"

    atomic_write_json(settings.state_dir / "last_fetch_run.json", summary.model_dump())
    if alerts:
        send_local_alert(settings, f"Wonder Quant Fetch ({summary.status})", alerts, level="ERROR" if circuit_tripped else "WARN")

    # Non-fatal macro & commodity snapshot refresh
    try:
        if force or not ledger.fetched_today("macro_snapshot", today_str):
            run_macro(settings)
            ledger.mark_source("macro_snapshot", today_str, "ok", "macro synced")
    except Exception as exc:
        summary.alerts.append(f"Macro snapshot skipped: {exc}")

    return summary


def run_macro(settings: Settings) -> MacroSnapshot:
    settings.ensure_runtime_dirs()
    snapshot, _errors = fetch_macro_snapshot(years=2)
    atomic_write_json(settings.cache_dir / "macro_snapshot.json", snapshot.model_dump())
    return snapshot


def run_compute(settings: Settings) -> list[FundMetrics]:
    settings.ensure_runtime_dirs()
    funds = load_catalog(settings.vault_fund_dir)
    nav_df = read_parquet_or_empty(settings.cache_dir / "nav.parquet", NAV_COLS)
    bm_df = read_parquet_or_empty(settings.cache_dir / "benchmarks.parquet", BM_COLS)

    nav_by_slug: dict[str, pd.DataFrame] = {}
    if not nav_df.empty:
        for slug, grp in nav_df.groupby("slug"):
            nav_by_slug[str(slug)] = _stitch_aia_official_onto_proxy(grp)

    bm_by_code: dict[str, pd.DataFrame] = {}
    if not bm_df.empty:
        for code, grp in bm_df.groupby("code"):
            bm_by_code[str(code)] = grp.reset_index(drop=True)

    metrics = compute_all_metrics(
        funds=funds,
        nav_by_slug=nav_by_slug,
        benchmarks=bm_by_code,
        risk_free_rate=settings.risk_free_rate,
        anomaly_threshold=settings.anomaly_daily_move_threshold,
    )
    atomic_write_json(settings.state_dir / "latest_metrics.json", [m.model_dump() for m in metrics])

    anomalies = [f"{m.slug}: {','.join(m.anomalies)}" for m in metrics if m.anomalies and "no_nav_series" not in m.anomalies]
    if anomalies:
        send_local_alert(settings, f"Wonder Quant 检测到 {len(anomalies)} 只基金异常波动", anomalies[:15], level="WARN")
    return metrics


def run_push_d1(settings: Settings, full: bool = False) -> dict[str, int]:
    settings.ensure_runtime_dirs()
    funds = load_catalog(settings.vault_fund_dir)
    metrics_file = settings.state_dir / "latest_metrics.json"
    if not metrics_file.exists():
        metrics = run_compute(settings)
    else:
        import json

        metrics = [FundMetrics(**x) for x in json.loads(metrics_file.read_text(encoding="utf-8"))]

    nav_df = read_parquet_or_empty(settings.cache_dir / "nav.parquet", NAV_COLS)
    fx_df = read_parquet_or_empty(settings.cache_dir / "fx.parquet", FX_COLS)
    bm_df = read_parquet_or_empty(settings.cache_dir / "benchmarks.parquet", BM_COLS)

    nav_by_slug = {
        str(slug): _stitch_aia_official_onto_proxy(grp)
        for slug, grp in (nav_df.groupby("slug") if not nav_df.empty else [])
    }
    fx_by_pair = {str(pair): grp.reset_index(drop=True) for pair, grp in (fx_df.groupby("pair") if not fx_df.empty else [])}
    bm_by_code = {
        str(code): (str(grp["currency"].iloc[-1]), grp.reset_index(drop=True))
        for code, grp in (bm_df.groupby("code") if not bm_df.empty else [])
    }

    run_summary: PipelineRunSummary | None = None
    run_file = settings.state_dir / "last_fetch_run.json"
    if run_file.exists():
        import json

        run_summary = PipelineRunSummary(**json.loads(run_file.read_text(encoding="utf-8")))

    macro_snapshot: MacroSnapshot | None = None
    macro_file = settings.cache_dir / "macro_snapshot.json"
    if macro_file.exists():
        import json

        macro_snapshot = MacroSnapshot(**json.loads(macro_file.read_text(encoding="utf-8")))

    ledger = FetchLedger(settings.state_dir)
    client = D1Client(settings)
    stats = client.push_all(
        funds=funds,
        metrics=metrics,
        nav_by_slug=nav_by_slug,
        fx_by_pair=fx_by_pair,
        benchmarks=bm_by_code,
        ledger=ledger,
        full=full,
        run_summary=run_summary,
        macro_snapshot=macro_snapshot,
    )
    tier_counts: dict[str, int] = {}
    for m in metrics:
        tier_counts[m.data_tier] = tier_counts.get(m.data_tier, 0) + 1
    client.send_heartbeat(
        wq_version=__version__,
        last_fetch_ok_at=now_hkt().isoformat(timespec="seconds"),
        last_aia_val_date=run_summary.aia_valuation_date if run_summary else None,
        metrics_summary={"tiers": tier_counts, "total": len(metrics), "last_push": stats},
    )
    return stats


def run_writeback(settings: Settings, allow_blackout_override: bool = False) -> dict[str, int]:
    settings.ensure_runtime_dirs()
    funds = load_catalog(settings.vault_fund_dir)
    metrics_file = settings.state_dir / "latest_metrics.json"
    if not metrics_file.exists():
        metrics = run_compute(settings)
    else:
        import json

        metrics = [FundMetrics(**x) for x in json.loads(metrics_file.read_text(encoding="utf-8"))]

    res = writeback_to_vault(
        vault_fund_dir=settings.vault_fund_dir,
        funds=funds,
        metrics=metrics,
        allow_blackout_override=allow_blackout_override,
    )
    atomic_write_json(
        settings.state_dir / "last_writeback.json",
        {"completed_at": now_hkt().isoformat(timespec="seconds"), **res},
    )
    if settings.cf_account_id and settings.cf_api_token:
        try:
            D1Client(settings).send_heartbeat(
                wq_version=__version__,
                last_writeback_ok_at=now_hkt().isoformat(timespec="seconds"),
            )
        except Exception:
            pass
    return res


def run_import_csv(settings: Settings, csv_path: Path, slug: str) -> int:
    settings.ensure_runtime_dirs()
    df = load_manual_csv(csv_path)
    df["slug"] = slug
    df["series_type"] = "manual_csv"
    df["source"] = f"csv:{csv_path.name}"
    nav_path = settings.cache_dir / "nav.parquet"
    existing = read_parquet_or_empty(nav_path, NAV_COLS)
    merged = _merge_nav_frames(existing, df[NAV_COLS])
    atomic_write_parquet(nav_path, merged)
    return len(df)
