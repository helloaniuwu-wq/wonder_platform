"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { API_BASE, getRuntimeApiBase } from "@/lib/api";
import {
  AnswersState,
  DEMO_PROFILES,
  ProfileEvaluation,
  QUESTIONS,
  RISK_PROFILER_STORAGE_KEY,
  SECTIONS,
  buildExportPayload,
  buildMarkdownSummary,
  countAnswered,
  evaluateProfile,
  findMissingInScope,
} from "@/lib/riskProfilerEngine";
import "@/app/assessment/assessment.css";

interface SavedState {
  answers: AnswersState;
  currentStep: number;
  allMode: boolean;
  showReport: boolean;
  savedProfileId: string;
  respondentName: string;
  contact: string;
  note: string;
}

interface HistoryRecord {
  id: string;
  respondent_name: string;
  contact: string;
  note: string;
  effective_level: number;
  archetype: string;
  created_at: string;
  payload: {
    answers?: AnswersState;
  };
}

const DEFAULT_STATE: SavedState = {
  answers: { Q21A: [], Q21B: [] },
  currentStep: 1,
  allMode: false,
  showReport: false,
  savedProfileId: "",
  respondentName: "",
  contact: "",
  note: "",
};

function ThreeAxisVisual({ res }: { res: ProfileEvaluation }) {
  const axes = [
    {
      label: "客观财务承受 (Capacity)",
      short: "客观承受能力",
      score: res.capScore,
      level: res.capLevel,
      color: "#2563A8",
    },
    {
      label: "主观心理容忍 (Tolerance)",
      short: "主观心理容忍",
      score: res.tolScore,
      level: res.tolLevel,
      color: "#1B4D3E",
    },
    {
      label: "收益期望强度 (Required)",
      short: "收益期望强度",
      score: res.reqScore,
      level: res.reqLevel,
      color: "#B45309",
    },
  ];
  const barX = 185;
  const barW = 290;
  const effPct = Math.max(10, Math.min(95, (res.effectiveLevel - 1) * 22 + 12));
  const effX = barX + Math.round((effPct / 100) * barW);

  return (
    <>
      <div className="rp-axis-desktop">
        <svg viewBox="0 0 580 212" className="w-full h-auto block">
          <line
            x1={effX}
            y1={14}
            x2={effX}
            y2={188}
            stroke="#8B263E"
            strokeWidth={2}
            strokeDasharray="4 3"
          />
          <rect x={Math.max(barX, effX - 66)} y={2} width={132} height={18} rx={3} fill="#8B263E" />
          <text
            x={Math.max(barX + 66, effX)}
            y={14}
            textAnchor="middle"
            fontSize={10.5}
            fontWeight={700}
            fill="#FFFFFF"
            fontFamily="monospace"
          >
            有效预算 min = L{res.effectiveLevel}
          </text>
          {axes.map((ax, idx) => {
            const y = 32 + idx * 54;
            const fillW = Math.max(12, Math.round((ax.score / 100) * barW));
            return (
              <g key={ax.label}>
                <text x={10} y={y + 16} fontSize={12.5} fontWeight={700} fill="#1A1A1A">
                  {ax.label}
                </text>
                <rect
                  x={barX}
                  y={y}
                  width={barW}
                  height={22}
                  rx={4}
                  fill="#E4E1D9"
                  stroke="#D5D1C9"
                />
                <rect x={barX} y={y} width={fillW} height={22} rx={4} fill={ax.color} />
                <text
                  x={barX + barW + 12}
                  y={y + 16}
                  fontSize={12.5}
                  fontWeight={700}
                  fill="#1A1A1A"
                  fontFamily="monospace"
                >
                  L{ax.level} ({ax.score}分)
                </text>
              </g>
            );
          })}
          <text x={barX} y={204} fontSize={10.5} fill="#5C6370">
            注：有效风险预算遵循“能力 × 意愿取较小者”原则（{res.bottleneck}），不作简单平均。
          </text>
        </svg>
      </div>

      <div className="rp-axis-mobile">
        <div
          style={{
            display: "inline-block",
            background: "#8B263E",
            color: "#FFFFFF",
            fontFamily: "var(--font-mono)",
            fontSize: 11,
            fontWeight: 700,
            padding: "2px 8px",
            borderRadius: 4,
            marginBottom: 10,
          }}
        >
          红线标尺：有效预算 min = L{res.effectiveLevel}（{res.bottleneck}）
        </div>
        {axes.map((ax) => (
          <div className="rp-axis-m-row" key={ax.short}>
            <div className="rp-axis-m-head">
              <span>{ax.short}</span>
              <span className="font-mono">
                L{ax.level} · {ax.score}分
              </span>
            </div>
            <div className="rp-axis-m-track">
              <div
                className="rp-axis-m-fill"
                style={{ width: `${Math.max(8, ax.score)}%`, background: ax.color }}
              />
              <div
                className="rp-axis-m-capline"
                style={{ left: `${effPct}%` }}
                title="有效短板线"
              />
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

function TriangleVisual({ q9 }: { q9: string }) {
  const top = { x: 170, y: 28, label: "高当期现金流" };
  const left = { x: 46, y: 185, label: "高长期增值" };
  const right = { x: 294, y: 185, label: "低回撤波动" };

  let topActive = false;
  let leftActive = false;
  let rightActive = false;
  let sacrifice = "";

  if (q9 === "A") {
    topActive = true;
    rightActive = true;
    sacrifice = "主动承担代价：长期本金增速放缓";
  } else if (q9 === "B") {
    topActive = true;
    leftActive = true;
    sacrifice = "主动承担代价：承受较大净值回撤";
  } else if (q9 === "C") {
    leftActive = true;
    rightActive = true;
    sacrifice = "主动承担代价：前多年几乎不派息";
  } else {
    topActive = true;
    leftActive = true;
    rightActive = true;
    sacrifice = "⚠️ 三者都要 → 风险将被迫后置";
  }

  const renderNode = (pt: { x: number; y: number; label: string }, active: boolean, anchor: "start" | "middle" | "end") => (
    <g key={pt.label}>
      <circle
        cx={pt.x}
        cy={pt.y}
        r={9}
        fill={active ? "#2563A8" : "#FFFFFF"}
        stroke={active ? "#1A1A1A" : "#CBD5E1"}
        strokeWidth={2.5}
      />
      <text
        x={pt.x}
        y={pt.y === 28 ? 14 : 210}
        textAnchor={anchor}
        fontSize={12}
        fontWeight={active ? 700 : 500}
        fill={active ? "#111111" : "#64748B"}
      >
        {pt.label}
      </text>
    </g>
  );

  return (
    <svg viewBox="0 0 340 242" className="w-full max-w-[340px] h-auto block mx-auto">
      <polygon
        points={`${top.x},${top.y} ${left.x},${left.y} ${right.x},${right.y}`}
        fill="#FFFFFF"
        stroke="#D5D1C9"
        strokeWidth={1.5}
      />
      {q9 === "A" && (
        <line x1={top.x} y1={top.y} x2={right.x} y2={right.y} stroke="#1B4D3E" strokeWidth={4} />
      )}
      {q9 === "B" && (
        <line x1={top.x} y1={top.y} x2={left.x} y2={left.y} stroke="#B45309" strokeWidth={4} />
      )}
      {q9 === "C" && (
        <line x1={left.x} y1={left.y} x2={right.x} y2={right.y} stroke="#2563A8" strokeWidth={4} />
      )}
      {q9 === "D" && (
        <polygon
          points={`${top.x},${top.y} ${left.x},${left.y} ${right.x},${right.y}`}
          fill="rgba(139,38,62,0.12)"
          stroke="#8B263E"
          strokeWidth={3}
          strokeDasharray="5 3"
        />
      )}
      {renderNode(top, topActive, "middle")}
      {renderNode(left, leftActive, "start")}
      {renderNode(right, rightActive, "end")}
      <text
        x={170}
        y={234}
        textAnchor="middle"
        fontSize={11.5}
        fontWeight={700}
        fill={q9 === "D" ? "#8B263E" : "#1B4D3E"}
      >
        {sacrifice}
      </text>
    </svg>
  );
}

export default function RiskProfilerClient() {
  const [state, setState] = useState<SavedState>(DEFAULT_STATE);
  const [hydrated, setHydrated] = useState(false);
  const [introCollapsed, setIntroCollapsed] = useState(true);
  const [missingHighlightId, setMissingHighlightId] = useState<string | null>(null);
  const [toast, setToast] = useState("");
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stepTabsRef = useRef<HTMLDivElement | null>(null);
  const pendingScrollQuestionRef = useRef<string | null>(null);

  const [authToken, setAuthToken] = useState<string | null>(null);
  const [loggedInUser, setLoggedInUser] = useState<{ name: string; email: string } | null>(null);
  const [myProfiles, setMyProfiles] = useState<HistoryRecord[]>([]);
  const [showHistoryDrawer, setShowHistoryDrawer] = useState(false);

  const [cloudSaving, setCloudSaving] = useState(false);
  const [cloudSyncPending, setCloudSyncPending] = useState(false);
  const [cloudError, setCloudError] = useState("");
  const [isDemoPreview, setIsDemoPreview] = useState(false);
  const [showResubmitForm, setShowResubmitForm] = useState(false);
  const [bypassGateOnError, setBypassGateOnError] = useState(false);
  const nameInputRef = useRef<HTMLInputElement | null>(null);

  const notify = (msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 2600);
  };

  // 初始化读取 localStorage 与登录态（放入微任务回调满足 react-hooks/set-state-in-effect）
  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      try {
        const raw = localStorage.getItem(RISK_PROFILER_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && parsed.answers) {
            setState({
              answers: { Q21A: [], Q21B: [], ...parsed.answers },
              currentStep: parsed.currentStep || 1,
              allMode: Boolean(parsed.allMode),
              showReport: Boolean(parsed.showReport),
              savedProfileId: parsed.savedProfileId || "",
              respondentName: parsed.respondentName || "",
              contact: parsed.contact || "",
              note: parsed.note || "",
            });
          }
        }
      } catch {
        // ignore storage errors
      }

      const token = localStorage.getItem("token");
      if (token) {
        const runtimeBase = getRuntimeApiBase();
        setAuthToken(token);
        fetch(`${runtimeBase}/api/auth/me`, {
          headers: { Authorization: `Bearer ${token}` },
        })
          .then((r) => (r.ok ? r.json() : Promise.reject()))
          .then((data) => {
            if (!active) return;
            const u = data.user || data;
            const uName = u.display_name || u.name || "";
            const uEmail = u.email || "";
            setLoggedInUser({ name: uName, email: uEmail });
            setState((prev) => ({
              ...prev,
              respondentName: prev.respondentName || uName,
              contact: prev.contact || uEmail,
            }));
          })
          .catch(() => {
            if (active) setAuthToken(null);
          });

        fetch(`${runtimeBase}/api/risk-profiles/mine`, {
          headers: { Authorization: `Bearer ${token}` },
        })
          .then((r) => (r.ok ? r.json() : Promise.reject()))
          .then((data) => {
            if (active && Array.isArray(data.profiles)) setMyProfiles(data.profiles);
          })
          .catch(() => {
            // ignore
          });
      }
      setHydrated(true);
    });
    return () => {
      active = false;
    };
  }, []);

  // 自动持久化
  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(RISK_PROFILER_STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore
    }
  }, [state, hydrated]);

  // 阶段切换后：水平居中激活胶囊；移动端自动滚至该阶段首个题目
  useEffect(() => {
    if (state.showReport) return;

    const tabsEl = stepTabsRef.current;
    if (tabsEl) {
      const activePill = tabsEl.querySelector<HTMLElement>(".rp-step-pill.active");
      if (activePill) {
        const targetLeft = Math.max(
          0,
          activePill.offsetLeft - tabsEl.clientWidth / 2 + activePill.offsetWidth / 2
        );
        tabsEl.scrollTo({ left: targetLeft, behavior: "smooth" });
      }
    }

    const targetQId = pendingScrollQuestionRef.current;
    if (!targetQId) return;
    pendingScrollQuestionRef.current = null;

    const rafId = window.requestAnimationFrame(() => {
      const el = document.getElementById(`card_${targetQId}`);
      if (!el) return;
      const navHeight = document.querySelector("nav")?.getBoundingClientRect().height || 64;
      const targetTop = Math.max(0, el.getBoundingClientRect().top + window.scrollY - navHeight - 12);
      window.scrollTo({ top: targetTop, behavior: "smooth" });
    });

    return () => window.cancelAnimationFrame(rafId);
  }, [state.currentStep, state.showReport, state.allMode]);

  const totalCount = QUESTIONS.length;
  const doneCount = useMemo(() => countAnswered(state.answers), [state.answers]);
  const pct = Math.round((doneCount / totalCount) * 100);
  const allRequiredDone = useMemo(
    () => findMissingInScope(state.answers, null).length === 0,
    [state.answers]
  );

  const evaluation = useMemo(() => {
    if (!state.showReport) return null;
    return evaluateProfile(state.answers);
  }, [state.showReport, state.answers]);

  const isUnlocked = Boolean(state.savedProfileId) || isDemoPreview || bypassGateOnError;

  const scrollToCard = (qId: string) => {
    setMissingHighlightId(qId);
    setTimeout(() => {
      const el = document.getElementById(`card_${qId}`);
      if (!el) return;
      const isMobile = typeof window !== "undefined" && window.innerWidth <= 767;
      el.scrollIntoView({ behavior: "smooth", block: isMobile ? "start" : "center" });
    }, 60);
  };

  const selectSingle = (qId: string, optKey: string) => {
    setMissingHighlightId(null);
    setIsDemoPreview(false);
    setBypassGateOnError(false);
    setCloudSyncPending(false);
    setShowResubmitForm(false);
    setState((prev) => ({
      ...prev,
      savedProfileId: "",
      answers: { ...prev.answers, [qId]: optKey },
    }));
  };

  const toggleMulti = (groupKey: "Q21A" | "Q21B", optKey: string) => {
    setIsDemoPreview(false);
    setBypassGateOnError(false);
    setCloudSyncPending(false);
    setShowResubmitForm(false);
    setState((prev) => {
      const existing = Array.isArray(prev.answers[groupKey])
        ? [...(prev.answers[groupKey] as string[])]
        : [];
      const idx = existing.indexOf(optKey);
      if (idx >= 0) existing.splice(idx, 1);
      else existing.push(optKey);
      return {
        ...prev,
        savedProfileId: "",
        answers: { ...prev.answers, [groupKey]: existing },
      };
    });
  };

  const goToStep = (stepId: number) => {
    const isMobile = typeof window !== "undefined" && window.innerWidth <= 767;
    const firstQ = QUESTIONS.find((q) => q.section === stepId);
    if (isMobile && firstQ) {
      pendingScrollQuestionRef.current = firstQ.id;
    } else {
      pendingScrollQuestionRef.current = null;
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
    setState((prev) => ({ ...prev, allMode: false, currentStep: stepId, showReport: false }));
  };

  const handleNextStep = () => {
    const missing = findMissingInScope(state.answers, state.currentStep);
    if (missing.length > 0) {
      scrollToCard(missing[0]);
      notify(`当前阶段还有 ${missing.length} 道必答题未选择（已定位至 ${missing[0]}）`);
      return;
    }
    if (state.currentStep < 4) {
      goToStep(state.currentStep + 1);
    } else {
      handleSubmitReport();
    }
  };

  const handleSubmitReport = () => {
    const missing = findMissingInScope(state.answers, null);
    if (missing.length > 0) {
      const qObj = QUESTIONS.find((q) => q.id === missing[0]);
      setState((prev) => ({
        ...prev,
        currentStep: !prev.allMode && qObj ? qObj.section : prev.currentStep,
      }));
      scrollToCard(missing[0]);
      notify(`还有 ${missing.length} 道必答题未完成，已自动定位至 ${missing[0]}`);
      return;
    }
    setCloudError("");
    setIsDemoPreview(false);
    setBypassGateOnError(false);
    setState((prev) => ({ ...prev, showReport: true }));
    window.scrollTo({ top: 0, behavior: "smooth" });
    if (!state.savedProfileId) {
      setTimeout(() => {
        nameInputRef.current?.focus();
      }, 150);
    }
  };

  const handleReset = () => {
    setCloudError("");
    setMissingHighlightId(null);
    setIsDemoPreview(false);
    setBypassGateOnError(false);
    setCloudSyncPending(false);
    setShowResubmitForm(false);
    setState({
      ...DEFAULT_STATE,
      respondentName: loggedInUser?.name || "",
      contact: loggedInUser?.email || "",
    });
    notify("已清空作答，可重新开始测评");
  };

  const handleApplyDemo = (key: keyof typeof DEMO_PROFILES) => {
    const demo = DEMO_PROFILES[key];
    if (!demo) return;
    setCloudError("");
    setIsDemoPreview(true);
    setBypassGateOnError(false);
    setCloudSyncPending(false);
    setShowResubmitForm(false);
    setState((prev) => ({
      ...prev,
      answers: JSON.parse(JSON.stringify(demo.answers)),
      showReport: true,
      savedProfileId: "",
    }));
    window.scrollTo({ top: 0, behavior: "smooth" });
    notify(`已载入示例：${demo.label}`);
  };

  const handleLoadHistoryRecord = (rec: HistoryRecord) => {
    if (!rec.payload?.answers) {
      notify("该历史记录不含完整题目答卷，无法直接重开");
      return;
    }
    setIsDemoPreview(false);
    setBypassGateOnError(false);
    setCloudSyncPending(false);
    setShowResubmitForm(false);
    setState((prev) => ({
      ...prev,
      answers: { Q21A: [], Q21B: [], ...rec.payload.answers },
      respondentName: rec.respondent_name || prev.respondentName,
      contact: rec.contact || prev.contact,
      note: rec.note || "",
      savedProfileId: rec.id,
      showReport: true,
    }));
    setShowHistoryDrawer(false);
    notify(`已载入历史档案 ${rec.id}`);
  };

  const copyTextSafe = (text: string, msg: string) => {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(text)
        .then(() => notify(msg))
        .catch(() => fallbackCopy(text, msg));
    } else {
      fallbackCopy(text, msg);
    }
  };

  const fallbackCopy = (text: string, msg: string) => {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
      notify(msg);
    } catch {
      notify("复制失败，请使用导出 JSON 文件功能");
    }
    document.body.removeChild(ta);
  };

  const handleCopyMarkdown = () => {
    if (!evaluation) return;
    copyTextSafe(buildMarkdownSummary(state.answers, evaluation), "已复制 Markdown 诊断摘要");
  };

  const handleDownloadJson = () => {
    if (!evaluation) return;
    const payload = buildExportPayload(state.answers, evaluation);
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `wonder-risk-profile-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    notify("已导出配置约束卡兼容 JSON 文件");
  };

  const submitProfileWithFallback = async (
    headers: Record<string, string>,
    bodyStr: string
  ): Promise<{ ok: boolean; id: string }> => {
    const primaryBase = getRuntimeApiBase();
    const candidateUrls = [`${primaryBase}/api/risk-profiles`];
    if (primaryBase === "" && API_BASE) {
      candidateUrls.push(`${API_BASE}/api/risk-profiles`);
    }

    let lastError = "网络或服务暂不可用";
    for (const url of candidateUrls) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 8000);
      try {
        const resp = await fetch(url, {
          method: "POST",
          headers,
          body: bodyStr,
          signal: controller.signal,
        });
        clearTimeout(timeoutId);

        const contentType = resp.headers.get("content-type") || "";
        if (!contentType.includes("application/json")) {
          lastError = `服务返回异常格式 (HTTP ${resp.status})`;
          continue;
        }

        const data = await resp.json().catch(() => ({}));
        if (resp.ok && data.ok) {
          return data;
        }

        const msg = data.message || data.detail || `HTTP ${resp.status}`;
        if (resp.status === 400 || resp.status === 429) {
          const directErr = new Error(msg) as Error & { noRetry?: boolean };
          directErr.noRetry = true;
          throw directErr;
        }
        lastError = msg;
      } catch (err: unknown) {
        clearTimeout(timeoutId);
        const maybeErr = err as { noRetry?: boolean; name?: string; message?: string };
        if (maybeErr?.noRetry) throw err;
        lastError =
          maybeErr?.name === "AbortError"
            ? "请求超时（已切换备用通道）"
            : err instanceof Error
            ? err.message
            : "网络或服务暂不可用";
      }
    }
    throw new Error(lastError);
  };

  const handleSubmitCloud = async () => {
    if (!evaluation) return;
    const name = state.respondentName.trim();
    if (!name) {
      notify("请先填写您的称呼后再保存提交");
      nameInputRef.current?.focus();
      return;
    }
    const contact = state.contact.trim();
    if (!contact) {
      notify("请留下微信号、手机号或邮箱，方便顾问团队与您对接");
      return;
    }

    const wasAlreadyUnlocked = isUnlocked;
    let softUnlocked = false;
    setCloudSaving(true);
    setCloudSyncPending(false);
    setCloudError("");

    const softUnlockTimer = setTimeout(() => {
      if (wasAlreadyUnlocked) return;
      softUnlocked = true;
      setBypassGateOnError(true);
      setCloudSyncPending(true);
      setCloudSaving(false);
      window.scrollTo({ top: 0, behavior: "smooth" });
      notify("📊 已先为您展开诊断报告，档案正在后台继续同步...");
    }, 2500);

    try {
      const payload = buildExportPayload(state.answers, evaluation);
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (authToken) headers.Authorization = `Bearer ${authToken}`;

      const bodyStr = JSON.stringify({
        respondentName: name,
        contact,
        email: contact.includes("@") ? contact : loggedInUser?.email || "",
        note: state.note.trim(),
        source:
          typeof window !== "undefined" && window.innerWidth <= 767
            ? "wonder-hub-mobile"
            : "wonder-hub-desktop",
        payload,
      });

      const data = await submitProfileWithFallback(headers, bodyStr);
      clearTimeout(softUnlockTimer);
      setCloudSyncPending(false);
      setIsDemoPreview(false);
      setBypassGateOnError(false);
      setShowResubmitForm(false);
      setState((prev) => ({ ...prev, savedProfileId: data.id }));
      if (!softUnlocked && !wasAlreadyUnlocked) {
        window.scrollTo({ top: 0, behavior: "smooth" });
        notify(`✅ 问卷已提交归档 (${data.id})，已为您解锁完整诊断报告！`);
      } else {
        notify(`✅ 云端归档已完成 (${data.id})`);
      }

      if (authToken) {
        fetch(`${getRuntimeApiBase()}/api/risk-profiles/mine`, {
          headers: { Authorization: `Bearer ${authToken}` },
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => {
            if (d && Array.isArray(d.profiles)) setMyProfiles(d.profiles);
          })
          .catch(() => {});
      }
    } catch (err: unknown) {
      clearTimeout(softUnlockTimer);
      setCloudSyncPending(false);
      setCloudError(err instanceof Error ? err.message : "网络或服务暂不可用");
    } finally {
      setCloudSaving(false);
    }
  };

  const visibleSections = state.allMode
    ? SECTIONS
    : SECTIONS.filter((s) => s.id === state.currentStep);

  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="rp-shell">
        {/* ── 顶部引导卡（移动端默认折叠，桌面端完整展示） ── */}
        <section className="rp-card mb-5 no-print">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-mono uppercase tracking-wider text-primary font-semibold mb-1">
                WONDER BEHAVIORAL RISK PROFILER · V2.0
              </div>
              <h1 className="text-2xl md:text-3xl font-semibold tracking-tight text-card-foreground">
                三维风险心理与目标特征评估
              </h1>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {authToken && myProfiles.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowHistoryDrawer((v) => !v)}
                  className="px-3 py-1.5 rounded-xl border border-primary/40 bg-accent text-accent-foreground text-xs font-medium cursor-pointer"
                >
                  📁 我的历史档案 ({myProfiles.length})
                </button>
              )}
              <button
                type="button"
                onClick={() => setIntroCollapsed((v) => !v)}
                className="rp-intro-toggle px-3 py-1.5 rounded-xl border border-border bg-background text-xs font-medium text-foreground/80 cursor-pointer"
              >
                {introCollapsed ? "展开说明 ▼" : "收起说明 ▲"}
              </button>
            </div>
          </div>

          <div className={`rp-intro-body mt-3 ${introCollapsed ? "mobile-collapsed" : ""}`}>
            <p className="text-sm text-foreground/75 leading-relaxed">
              本评估借鉴机构级资产配置与行为金融框架，将<strong>「客观财务承受能力」</strong>、
              <strong>「主观心理容忍度」</strong>与<strong>「收益目标强度」</strong>彻底剥离测算，
              有效风险预算取 <code className="font-mono text-xs px-1.5 py-0.5 rounded bg-muted">min(能力, 意愿)</code>{" "}
              而非简单平均，并扫描踏空焦虑、伪长期主义、家庭否决权等七大隐性盲区。
            </p>
            <div className="flex flex-wrap items-center gap-2 mt-3 pt-3 border-t border-border/70">
              <button
                type="button"
                onClick={() => handleApplyDemo("conflict_owner")}
                className="px-3 py-1.5 rounded-lg border border-border bg-background hover:bg-muted text-xs font-medium cursor-pointer"
              >
                🧪 演示矛盾画像
              </button>
              <button
                type="button"
                onClick={() => handleApplyDemo("rational_compounder")}
                className="px-3 py-1.5 rounded-lg border border-border bg-background hover:bg-muted text-xs font-medium cursor-pointer"
              >
                🧭 演示复利画像
              </button>
              <button
                type="button"
                onClick={() => setState((prev) => ({ ...prev, allMode: !prev.allMode }))}
                className="px-3 py-1.5 rounded-lg border border-border bg-background hover:bg-muted text-xs font-medium cursor-pointer"
              >
                {state.allMode ? "🪜 切换分步向导" : "📋 全题单页浏览"}
              </button>
              <button
                type="button"
                onClick={handleReset}
                className="px-3 py-1.5 rounded-lg border border-border bg-background hover:bg-muted text-xs font-medium text-destructive cursor-pointer"
              >
                ↺ 清空重填
              </button>
            </div>
          </div>

          {showHistoryDrawer && myProfiles.length > 0 && (
            <div className="mt-4 pt-4 border-t border-border space-y-2">
              <div className="text-xs font-semibold text-foreground/70">
                已登录账号绑定的历史测评记录（点击可重新打开报告）：
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {myProfiles.map((rec) => (
                  <button
                    key={rec.id}
                    type="button"
                    onClick={() => handleLoadHistoryRecord(rec)}
                    className="text-left p-3 rounded-xl border border-border bg-background hover:border-primary transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between text-xs font-mono text-primary font-semibold">
                      <span>{rec.id}</span>
                      <span>L{rec.effective_level}</span>
                    </div>
                    <div className="text-sm font-medium mt-0.5">
                      {rec.respondent_name} · {rec.archetype || "行为画像"}
                    </div>
                    <div className="text-xs text-muted-foreground mt-0.5">
                      {rec.created_at} {rec.note ? `· ${rec.note}` : ""}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* ── 进度条与阶段导航 ── */}
        {!state.showReport && (
          <div className="mb-5 space-y-3 no-print">
            <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
              <span>
                已完成 <strong className="text-foreground font-mono">{doneCount}</strong> / {totalCount} 题
              </span>
              <span className="font-mono text-primary font-semibold">{pct}%</span>
            </div>
            <div className="h-2 rounded-full bg-secondary overflow-hidden">
              <div
                className="h-full bg-primary transition-all duration-300 rounded-full"
                style={{ width: `${pct}%` }}
              />
            </div>

            <div className="rp-step-tabs" ref={stepTabsRef}>
              {SECTIONS.map((sec) => {
                const missing = findMissingInScope(state.answers, sec.id).length;
                const isCompleted = missing === 0;
                const isActive = !state.allMode && state.currentStep === sec.id;
                return (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => goToStep(sec.id)}
                    className={`rp-step-pill ${isActive ? "active" : ""} ${isCompleted ? "completed" : ""}`}
                  >
                    {isCompleted ? "✓ " : ""}
                    {sec.shortTitle}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* ── 问卷作答视图 ── */}
        {!state.showReport && (
          <div>
            <div className="space-y-5">
              {visibleSections.map((sec) => {
                const qs = QUESTIONS.filter((q) => q.section === sec.id);
                return (
                  <div key={sec.id} className="space-y-4">
                    <div className="px-4 py-3.5 rounded-2xl border border-border bg-secondary/60">
                      <h2 className="text-base md:text-lg font-semibold text-card-foreground">
                        {sec.title}
                      </h2>
                      <p className="text-xs md:text-sm text-muted-foreground mt-1">{sec.desc}</p>
                    </div>

                    {qs.map((q) => {
                      const isMissing = missingHighlightId === q.id;
                      if (q.type === "single" && q.options) {
                        const chosen = state.answers[q.id];
                        return (
                          <article
                            key={q.id}
                            id={`card_${q.id}`}
                            className={`rp-card ${isMissing ? "rp-highlight-missing" : ""}`}
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2 mb-3.5">
                              <div className="flex-1 min-w-[220px]">
                                <div className="text-[15px] md:text-base font-semibold leading-snug text-card-foreground">
                                  <span className="inline-block font-mono text-xs px-2 py-0.5 rounded-md bg-primary/10 text-primary mr-2">
                                    {q.id}
                                  </span>
                                  {q.title}
                                </div>
                                {q.hint && (
                                  <p className="text-xs text-muted-foreground mt-1.5 leading-relaxed">
                                    {q.hint}
                                  </p>
                                )}
                              </div>
                              <span className="text-[11px] font-medium px-2.5 py-1 rounded-full bg-secondary text-foreground/75 whitespace-nowrap">
                                {q.tag}
                              </span>
                            </div>

                            <div className="space-y-2.5">
                              {q.options.map((opt) => {
                                const selected = chosen === opt.key;
                                return (
                                  <button
                                    key={opt.key}
                                    type="button"
                                    onClick={() => selectSingle(q.id, opt.key)}
                                    className={`rp-option-btn ${selected ? "selected" : ""}`}
                                  >
                                    <span className="rp-opt-key">{opt.key}</span>
                                    <span className="flex-1">
                                      <span className="block text-sm font-medium text-foreground leading-snug">
                                        {opt.main}
                                      </span>
                                      {opt.note && (
                                        <span className="block text-xs text-muted-foreground mt-1">
                                          {opt.note}
                                        </span>
                                      )}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </article>
                        );
                      }

                      if (q.type === "multi_group" && q.groups) {
                        return (
                          <article key={q.id} id={`card_${q.id}`} className="rp-card">
                            <div className="flex flex-wrap items-start justify-between gap-2 mb-4">
                              <div className="text-[15px] md:text-base font-semibold leading-snug text-card-foreground">
                                <span className="inline-block font-mono text-xs px-2 py-0.5 rounded-md bg-primary/10 text-primary mr-2">
                                  {q.id}
                                </span>
                                {q.title}
                              </div>
                              <span className="text-[11px] font-medium px-2.5 py-1 rounded-full bg-secondary text-foreground/75">
                                {q.tag}
                              </span>
                            </div>

                            <div className="space-y-5">
                              {q.groups.map((g) => {
                                const selectedArr = Array.isArray(state.answers[g.key])
                                  ? (state.answers[g.key] as string[])
                                  : [];
                                return (
                                  <div key={g.key}>
                                    <div className="text-xs md:text-sm font-semibold text-foreground/85 mb-2.5">
                                      {g.label}
                                    </div>
                                    <div className="space-y-2">
                                      {g.options.map((opt) => {
                                        const selected = selectedArr.includes(opt.key);
                                        return (
                                          <button
                                            key={opt.key}
                                            type="button"
                                            onClick={() => toggleMulti(g.key, opt.key)}
                                            className={`rp-option-btn ${selected ? "selected" : ""}`}
                                          >
                                            <span className="rp-opt-key">
                                              {selected ? "✓" : opt.key}
                                            </span>
                                            <span className="text-sm font-medium text-foreground">
                                              {opt.main}
                                            </span>
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </article>
                        );
                      }
                      return null;
                    })}
                  </div>
                );
              })}
            </div>

            {/* 作答完成提示卡 */}
            {allRequiredDone && (state.allMode || state.currentStep === 4) && (
              <div className="rp-completion-banner no-print flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="inline-flex items-center gap-1.5 text-[11px] font-mono font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-emerald-700/10 text-emerald-800 border border-emerald-700/25 mb-1.5">
                    🎉 22 题测评作答已完成
                  </div>
                  <h3 className="text-base font-semibold text-card-foreground">
                    下一步：保存并提交问卷，获取完整三维风险心理诊断报告
                  </h3>
                  <p className="text-xs text-foreground/75 mt-1 leading-relaxed">
                    提交后将生成专属档案编号并同步通知顾问/管理员团队，随即为您展开三轴风险预算、不可兼得三角与七大盲区扫描完整报告。
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleSubmitReport}
                  className="shrink-0 px-5 py-3 rounded-xl bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 cursor-pointer"
                >
                  📥 前往保存并提交问卷 →
                </button>
              </div>
            )}

            {/* 底部向导栏（移动端固定 Thumb Dock） */}
            <div id="wizardFooter" className="rp-wizard-footer no-print">
              {state.allMode ? (
                <>
                  <div className="text-xs text-muted-foreground hidden sm:block">
                    请确认必答题（Q1–Q20, Q22）均已勾选后保存并提交问卷。
                  </div>
                  <button
                    type="button"
                    onClick={handleSubmitReport}
                    className="w-full sm:w-auto px-6 py-3 rounded-xl bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 cursor-pointer"
                  >
                    📥 完成作答 · 前往保存并提交问卷 →
                  </button>
                </>
              ) : (
                <>
                  {state.currentStep > 1 ? (
                    <button
                      type="button"
                      onClick={() => goToStep(state.currentStep - 1)}
                      className="px-4 py-2.5 rounded-xl border border-border bg-background text-sm font-medium cursor-pointer"
                    >
                      ← 上一阶段
                    </button>
                  ) : (
                    <span className="text-xs text-muted-foreground">第 1 / 4 阶段</span>
                  )}
                  <button
                    type="button"
                    onClick={handleNextStep}
                    className="px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 cursor-pointer"
                  >
                    {state.currentStep < 4 ? "下一阶段 →" : "📥 完成作答 · 前往提交问卷 →"}
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {/* ── 问卷提交归档引导门禁视图 ── */}
        {state.showReport && evaluation && !isUnlocked && (
          <div className="space-y-5 no-print">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setState((prev) => ({ ...prev, showReport: false }))}
                className="px-3.5 py-2 rounded-xl border border-border bg-card text-xs md:text-sm font-medium hover:bg-muted cursor-pointer"
              >
                ← 返回检查 / 修改答案
              </button>
              <button
                type="button"
                onClick={handleReset}
                className="px-3.5 py-2 rounded-xl border border-border bg-card text-xs md:text-sm font-medium hover:bg-muted text-muted-foreground cursor-pointer"
              >
                ↺ 清空重填
              </button>
            </div>

            <div className="rp-gate-stepper">
              <div className="rp-gate-step done">✓ 1. 完成 22 题三维测评</div>
              <div className="rp-gate-step active">● 2. 保存并提交问卷归档</div>
              <div className="rp-gate-step">○ 3. 解锁完整诊断报告</div>
            </div>

            <section className="rp-card rp-submit-gate-card">
              <div className="text-[11px] font-mono uppercase tracking-wider text-primary font-semibold mb-1">
                STEP 2 OF 3 · 测评已完成，请保存提交
              </div>
              <h2 className="text-xl md:text-2xl font-semibold text-card-foreground">
                保存并提交您的风险偏好问卷
              </h2>

              <div className="mt-3 p-4 rounded-2xl bg-secondary/70 border border-border text-xs md:text-sm space-y-1.5 text-foreground/85 leading-relaxed">
                <p>
                  ✅ 已完成全部必答题作答，系统已完成<strong>「客观承受能力 × 主观心理容忍 × 收益目标强度」</strong>三轴分离测算与 7 类隐性行为冲突扫描
                  （共识别 <strong className="font-mono text-primary">{evaluation.warnings.length}</strong> 项重点提示）。
                </p>
                <p className="text-muted-foreground">
                  {loggedInUser
                    ? `已识别登录账号（${loggedInUser.email}），请确认您的称呼与联系方式并点击下方提交：系统将生成专属风险档案编号、自动邮件通知管理员/顾问团队，并立即展开完整诊断报告。`
                    : "请填写下方称呼与联系方式并点击提交：系统将为您建立专属风险档案、自动邮件通知管理员/顾问团队，并立即展开完整诊断报告。"}
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-5">
                <div>
                  <label className="block text-xs font-semibold text-foreground/85 mb-1.5">
                    您的称呼 *
                  </label>
                  <input
                    ref={nameInputRef}
                    className="rp-cloud-input"
                    type="text"
                    maxLength={60}
                    placeholder="例如：张先生 / Alice"
                    value={state.respondentName}
                    onChange={(e) =>
                      setState((prev) => ({ ...prev, respondentName: e.target.value }))
                    }
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-foreground/85 mb-1.5">
                    联系方式（微信号 / 手机号 / 邮箱） *
                  </label>
                  <input
                    className="rp-cloud-input"
                    type="text"
                    maxLength={80}
                    placeholder="必填，方便顾问为您解读报告与跟进"
                    value={state.contact}
                    onChange={(e) =>
                      setState((prev) => ({ ...prev, contact: e.target.value }))
                    }
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-foreground/85 mb-1.5">
                    资金用途或备注说明（选填）
                  </label>
                  <input
                    className="rp-cloud-input"
                    type="text"
                    maxLength={200}
                    placeholder="例如：家庭稳健理财 / 退休现金流规划 / 美元配置"
                    value={state.note}
                    onChange={(e) =>
                      setState((prev) => ({ ...prev, note: e.target.value }))
                    }
                  />
                </div>
              </div>

              <div className="mt-5">
                <button
                  type="button"
                  disabled={cloudSaving}
                  onClick={handleSubmitCloud}
                  className="w-full py-3.5 px-6 rounded-xl bg-primary text-primary-foreground text-sm md:text-base font-semibold hover:opacity-90 disabled:opacity-60 cursor-pointer shadow-sm"
                >
                  {cloudSaving
                    ? "⏳ 正在保存提交并生成报告..."
                    : "🚀 确认保存并提交问卷 · 立即查看完整报告 →"}
                </button>
                <p className="text-[11px] md:text-xs text-muted-foreground text-center mt-3">
                  🔒 您的测评数据仅用于个人风险预算建档与专属顾问沟通，提交后支持导出 PDF / Markdown / JSON。
                </p>
              </div>

              {cloudError && (
                <div className="mt-4 p-4 rounded-xl border border-amber-700/35 bg-amber-950/5 text-xs md:text-sm space-y-2.5">
                  <div className="font-medium text-amber-900">
                    ⚠️ 云端保存暂时遇到网络问题（{cloudError}）
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={cloudSaving}
                      onClick={handleSubmitCloud}
                      className="px-3.5 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-semibold cursor-pointer"
                    >
                      🔄 重试提交
                    </button>
                    <button
                      type="button"
                      onClick={() => setBypassGateOnError(true)}
                      className="px-3.5 py-2 rounded-lg border border-border bg-background hover:bg-muted text-xs font-medium cursor-pointer"
                    >
                      暂先离线查看报告（稍后可在报告顶部重新提交）
                    </button>
                  </div>
                </div>
              )}
            </section>
          </div>
        )}

        {/* ── 诊断结果报告视图 ── */}
        {state.showReport && evaluation && isUnlocked && (
          <div className="space-y-5">
            {/* 操作栏 */}
            <div className="flex flex-wrap items-center justify-between gap-2 no-print">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setState((prev) => ({ ...prev, showReport: false }))}
                  className="px-3.5 py-2 rounded-xl border border-border bg-card text-xs md:text-sm font-medium hover:bg-muted cursor-pointer"
                >
                  ← 返回修改答案
                </button>
                <button
                  type="button"
                  onClick={handleReset}
                  className="px-3.5 py-2 rounded-xl border border-border bg-card text-xs md:text-sm font-medium hover:bg-muted cursor-pointer"
                >
                  ↺ 重新测评
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleCopyMarkdown}
                  className="px-3.5 py-2 rounded-xl border border-border bg-card text-xs md:text-sm font-medium hover:bg-muted cursor-pointer"
                >
                  📋 复制 Markdown
                </button>
                <button
                  type="button"
                  onClick={handleDownloadJson}
                  className="px-3.5 py-2 rounded-xl border border-border bg-card text-xs md:text-sm font-medium hover:bg-muted cursor-pointer"
                >
                  🧩 导出约束 JSON
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-3.5 py-2 rounded-xl bg-primary text-primary-foreground text-xs md:text-sm font-medium hover:opacity-90 cursor-pointer"
                >
                  🖨️ 打印 / 存 PDF
                </button>
              </div>
            </div>

            {/* 档案状态提示卡（已提交确认 / 演示预览 / 离线降级补交） */}
            {isDemoPreview && !state.savedProfileId ? (
              <div className="rp-card no-print border-primary/30 bg-primary/5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-card-foreground">
                    🧪 当前正在预览系统内置演示画像
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    演示数据不会归档或发送邮件通知；如需获得个人专属风险档案，请清空并完成本人测评。
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleReset}
                  className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90 cursor-pointer"
                >
                  ↺ 清空并开始我本人的风险测评
                </button>
              </div>
            ) : state.savedProfileId ? (
              <div className="rp-card no-print border-emerald-700/30 bg-emerald-950/5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm md:text-base font-semibold text-emerald-900">
                        ✅ 问卷已成功保存提交 · 档案编号：
                        <span className="font-mono">{state.savedProfileId}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => copyTextSafe(state.savedProfileId, "已复制档案编号")}
                        className="px-2.5 py-0.5 rounded-lg border border-emerald-700/30 bg-white/80 text-[11px] font-medium text-emerald-900 hover:bg-white cursor-pointer"
                      >
                        📋 复制编号
                      </button>
                    </div>
                    <p className="text-xs text-foreground/75 mt-1">
                      提交人：{state.respondentName || "—"} ｜ 联系方式：{state.contact || "—"} ｜ 📩
                      已同步通知管理员与顾问团队
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowResubmitForm((v) => !v)}
                    className="px-3 py-1.5 rounded-xl border border-border bg-card text-xs font-medium hover:bg-muted cursor-pointer"
                  >
                    {showResubmitForm ? "收起表单 ▲" : "✏️ 更新联系信息并重新提交"}
                  </button>
                </div>

                {showResubmitForm && (
                  <div className="mt-4 pt-4 border-t border-emerald-700/20">
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
                      <div>
                        <label className="block text-xs font-medium text-foreground/80 mb-1">
                          您的称呼 *
                        </label>
                        <input
                          className="rp-cloud-input"
                          type="text"
                          maxLength={60}
                          placeholder="例如：张先生 / Alice"
                          value={state.respondentName}
                          onChange={(e) =>
                            setState((prev) => ({ ...prev, respondentName: e.target.value }))
                          }
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-foreground/80 mb-1">
                          联系方式 *
                        </label>
                        <input
                          className="rp-cloud-input"
                          type="text"
                          maxLength={80}
                          placeholder="微信号 / 手机号 / 邮箱"
                          value={state.contact}
                          onChange={(e) =>
                            setState((prev) => ({ ...prev, contact: e.target.value }))
                          }
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-foreground/80 mb-1">
                          资金用途备注（选填）
                        </label>
                        <input
                          className="rp-cloud-input"
                          type="text"
                          maxLength={200}
                          placeholder="例如：退休现金流 / 教育金"
                          value={state.note}
                          onChange={(e) =>
                            setState((prev) => ({ ...prev, note: e.target.value }))
                          }
                        />
                      </div>
                      <button
                        type="button"
                        disabled={cloudSaving}
                        onClick={handleSubmitCloud}
                        className="h-[44px] px-4 rounded-xl bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 disabled:opacity-60 cursor-pointer"
                      >
                        {cloudSaving ? "⏳ 正在提交..." : "☁️ 重新提交归档"}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : cloudSyncPending ? (
              <div className="rp-card no-print border-primary/30 bg-primary/5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-primary">
                    ⏳ 正在后台将您的测评档案同步至云端并通知顾问团队，请稍候...
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    您可先浏览下方三维风险心理诊断报告，同步成功后将自动显示专属档案编号。
                  </p>
                </div>
              </div>
            ) : (
              <div className="rp-card no-print border-amber-700/35 bg-amber-950/5">
                <div className="text-sm font-semibold text-amber-900 mb-2">
                  ⚠️ 当前报告尚未成功归档至云端（处于离线临时预览状态）
                </div>
                <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
                  <div>
                    <label className="block text-xs font-medium text-foreground/80 mb-1">
                      您的称呼 *
                    </label>
                    <input
                      className="rp-cloud-input"
                      type="text"
                      maxLength={60}
                      placeholder="例如：张先生 / Alice"
                      value={state.respondentName}
                      onChange={(e) =>
                        setState((prev) => ({ ...prev, respondentName: e.target.value }))
                      }
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-foreground/80 mb-1">
                      联系方式 *
                    </label>
                    <input
                      className="rp-cloud-input"
                      type="text"
                      maxLength={80}
                      placeholder="微信号 / 手机号 / 邮箱"
                      value={state.contact}
                      onChange={(e) =>
                        setState((prev) => ({ ...prev, contact: e.target.value }))
                      }
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-foreground/80 mb-1">
                      资金用途备注（选填）
                    </label>
                    <input
                      className="rp-cloud-input"
                      type="text"
                      maxLength={200}
                      placeholder="例如：退休现金流 / 教育金"
                      value={state.note}
                      onChange={(e) =>
                        setState((prev) => ({ ...prev, note: e.target.value }))
                      }
                    />
                  </div>
                  <button
                    type="button"
                    disabled={cloudSaving}
                    onClick={handleSubmitCloud}
                    className="h-[44px] px-4 rounded-xl bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 disabled:opacity-60 cursor-pointer"
                  >
                    {cloudSaving ? "⏳ 正在保存..." : "🔄 重新提交归档"}
                  </button>
                </div>
                {cloudError && (
                  <div className="mt-2 text-xs text-amber-800">
                    最近一次错误：{cloudError}
                  </div>
                )}
              </div>
            )}

            {/* Hero KPI 卡片 */}
            <section className="rp-card bg-gradient-to-br from-card to-secondary/50">
              <div className="text-[11px] font-mono uppercase tracking-wider text-primary font-semibold mb-1">
                WONDER BEHAVIORAL DIAGNOSTIC SUMMARY · 适用分型：{evaluation.ipsType}
              </div>
              <h2 className="text-xl md:text-2xl font-semibold text-card-foreground">
                有效风险预算归档：{evaluation.meta.name} ｜ 行为原型：{evaluation.archetypeBadge}{" "}
                {evaluation.archetype}
              </h2>
              <p className="text-sm text-foreground/75 mt-2 leading-relaxed">
                {evaluation.archetypeDesc}
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mt-4">
                <div className="p-3.5 rounded-xl border border-border bg-background/80">
                  <div className="text-[11px] text-muted-foreground">有效风险预算 (取小)</div>
                  <div className="text-lg font-bold font-mono text-primary mt-1">
                    {evaluation.meta.code} · {evaluation.meta.ipsTier}
                  </div>
                  <div className="text-xs text-muted-foreground mt-0.5">
                    能力 L{evaluation.capLevel} ({evaluation.capScore}分) × 心理 L
                    {evaluation.tolLevel} ({evaluation.tolScore}分)
                  </div>
                </div>
                <div className="p-3.5 rounded-xl border border-border bg-background/80">
                  <div className="text-[11px] text-muted-foreground">期限权益参考上限</div>
                  <div className="text-lg font-bold font-mono text-card-foreground mt-1">
                    ≤ {evaluation.horizonInfo.cap}%
                  </div>
                  <div className="text-xs text-muted-foreground mt-0.5">
                    {evaluation.horizonInfo.label}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl border border-border bg-background/80">
                  <div className="text-[11px] text-muted-foreground">统计年化波动区间</div>
                  <div className="text-lg font-bold font-mono text-card-foreground mt-1">
                    {evaluation.meta.volRef}
                  </div>
                  <div className="text-xs text-muted-foreground mt-0.5">
                    极端年份回撤参考：{evaluation.meta.ddRef}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl border border-border bg-background/80">
                  <div className="text-[11px] text-muted-foreground">矛盾预警触发数</div>
                  <div className="text-lg font-bold font-mono text-card-foreground mt-1">
                    {evaluation.warnings.length} 项
                  </div>
                  <div className="text-xs text-muted-foreground mt-0.5">
                    受限短板：{evaluation.bottleneck}
                  </div>
                </div>
              </div>
            </section>

            {/* 双栏可视化：三轴 + 不可兼得三角 */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <section className="rp-card">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <h3 className="text-base font-semibold text-card-foreground">
                    1. 三轴分离测算与木桶短板识别
                  </h3>
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-secondary text-foreground/75">
                    min(能力, 意愿)
                  </span>
                </div>
                <ThreeAxisVisual res={evaluation} />
                <div className="mt-3 pt-3 border-t border-border/70 text-xs text-foreground/80 space-y-1">
                  <div>
                    <strong>客观能力修正项：</strong>
                    {evaluation.capCaps.length || evaluation.capPenalties.length
                      ? [...evaluation.capPenalties, ...evaluation.capCaps].join("；")
                      : "无硬性短板触发"}
                  </div>
                  <div>
                    <strong>心理容忍修正项：</strong>
                    {evaluation.tolCaps.length || evaluation.tolPenalties.length
                      ? [...evaluation.tolPenalties, ...evaluation.tolCaps].join("；")
                      : "无情绪天花板触发"}
                  </div>
                </div>
              </section>

              <section className="rp-card">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <h3 className="text-base font-semibold text-card-foreground">
                    2. 不可兼得三角取舍图
                  </h3>
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-secondary text-foreground/75">
                    Q9 · 代价显性化
                  </span>
                </div>
                <TriangleVisual q9={String(state.answers.Q9 || "C")} />
                {state.answers.Q9 === "D" && (
                  <div className="mt-3 p-3.5 rounded-xl bg-rose-950/5 border border-rose-900/20 text-xs space-y-1.5">
                    <div className="font-semibold text-rose-900">
                      ⚠️ 您选择了“三者都希望同时实现”——四条风险后置路径说明
                    </div>
                    <ul className="list-disc pl-4 space-y-1 text-foreground/80">
                      <li>
                        <strong>路径一 · 拉长债券久期</strong>：平时净值温和，但一旦遭遇通胀或加息冲击将产生剧烈利率回撤；
                      </li>
                      <li>
                        <strong>路径二 · 信用下沉</strong>：平时表现为高票息，但经济下行期集中爆发违约或信用利差扩大；
                      </li>
                      <li>
                        <strong>路径三 · 嵌套杠杆</strong>：顺风年份放大收益，流动性危机时面临强制去杠杆；
                      </li>
                      <li>
                        <strong>路径四 · 本金返还式高派息</strong>：账面分派率看起来很高，实质是将本金分期返还，导致长期购买力缩水。
                      </li>
                    </ul>
                  </div>
                )}
              </section>
            </div>

            {/* 七大矛盾预警雷达 */}
            <section className="rp-card">
              <div className="flex items-center justify-between gap-2 mb-3">
                <h3 className="text-base font-semibold text-card-foreground">
                  3. 七大行为偏差与资产结构矛盾预警雷达
                </h3>
                <span className="text-[11px] px-2 py-0.5 rounded bg-secondary text-foreground/75">
                  共扫描 7 类典型冲突
                </span>
              </div>
              <div className="space-y-3">
                {evaluation.warnings.length > 0 ? (
                  evaluation.warnings.map((w) => (
                    <div
                      key={w.code}
                      className={`p-4 rounded-xl border ${
                        w.severity === "high"
                          ? "border-rose-800/30 bg-rose-950/5"
                          : "border-amber-700/30 bg-amber-950/5"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                        <span className="text-sm font-semibold text-card-foreground">
                          {w.title}
                        </span>
                        <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-background border border-border">
                          {w.code}
                        </span>
                      </div>
                      <p className="text-xs md:text-sm text-foreground/80 leading-relaxed">
                        {w.detail}
                      </p>
                    </div>
                  ))
                ) : (
                  <div className="p-4 rounded-xl border border-emerald-700/30 bg-emerald-950/5">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="text-sm font-semibold text-emerald-900">
                        ✅ 三维高度自洽 · 未触发行为矛盾预警
                      </span>
                      <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-background border border-border">
                        ALIGNED
                      </span>
                    </div>
                    <p className="text-xs md:text-sm text-foreground/80 leading-relaxed">
                      您的财务承受底盘、主观情绪容忍与收益期望高度一致，且未发现明显外部集中冲突或短视交易冲动。请继续保持长期纪律。
                    </p>
                  </div>
                )}
              </div>
            </section>

            {/* 理论资产角色参考结构 */}
            <section className="rp-card">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <h3 className="text-base font-semibold text-card-foreground">
                  4. 理论资产角色参考结构（纯学术统计模型示例）
                </h3>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-secondary text-foreground/75">
                  权益参考区间 {evaluation.meta.eqRange}（受期限硬顶 ≤
                  {Math.min(
                    parseInt(evaluation.meta.eqRange.split("–")[1] || "100", 10),
                    evaluation.horizonInfo.cap
                  )}
                  % 约束）
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                以下角色分工源自学术界多资产配置分工理论（按“工作职责”而非具体基金产品分类），仅作理论特征演示，
                <strong>不构成具体品种或比例操作建议</strong>。
              </p>

              <div className="rp-role-bar">
                {evaluation.meta.roles
                  .filter((r) => r.mid > 0)
                  .map((r) => (
                    <div
                      key={r.name}
                      className="rp-role-seg"
                      style={{ width: `${r.mid}%`, background: r.color }}
                      title={`${r.name}: ${r.pct}`}
                    >
                      {r.mid >= 12 ? `${r.mid}%` : ""}
                    </div>
                  ))}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs md:text-sm border-collapse">
                  <thead>
                    <tr className="border-b border-border text-muted-foreground">
                      <th className="py-2 pr-3 font-medium">资产角色</th>
                      <th className="py-2 pr-3 font-medium">理论参考区间</th>
                      <th className="py-2 font-medium">主要经济职能与注意事项</th>
                    </tr>
                  </thead>
                  <tbody>
                    {evaluation.meta.roles.map((r) => (
                      <tr key={r.name} className="border-b border-border/60 last:border-0">
                        <td className="py-2.5 pr-3 font-medium text-card-foreground">
                          <span
                            className="inline-block w-2.5 h-2.5 rounded-sm mr-2"
                            style={{ background: r.color }}
                          />
                          {r.name}
                        </td>
                        <td className="py-2.5 pr-3 font-mono whitespace-nowrap">{r.pct}</td>
                        <td className="py-2.5 text-foreground/80">{r.note}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* 经验边界与冷静期契约归档 */}
            <section className="rp-card">
              <div className="flex items-center justify-between gap-2 mb-3">
                <h3 className="text-base font-semibold text-card-foreground">
                  5. 经验边界、结构偏好与冷静期契约归档
                </h3>
                <span className="text-[11px] px-2 py-0.5 rounded bg-secondary text-foreground/75">
                  约束备忘
                </span>
              </div>
              <div className="space-y-3 text-xs md:text-sm">
                <div className="p-3 rounded-xl bg-background/70 border border-border/70">
                  <div className="font-semibold text-card-foreground mb-1">
                    真实跨周期经验 (21A)
                  </div>
                  <div className="text-foreground/80">
                    {(Array.isArray(state.answers.Q21A) ? state.answers.Q21A : [])
                      .map(
                        (k) =>
                          QUESTIONS.find((q) => q.id === "Q21")?.groups?.[0].options.find(
                            (o) => o.key === k
                          )?.main
                      )
                      .filter(Boolean)
                      .join("；") || "暂未标注跨周期持有经验"}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-background/70 border border-border/70">
                  <div className="font-semibold text-card-foreground mb-1">
                    结构与操作偏好 (21B)
                  </div>
                  <ul className="list-disc pl-4 space-y-1 text-foreground/80">
                    {(Array.isArray(state.answers.Q21B) ? state.answers.Q21B : []).length > 0 ? (
                      (state.answers.Q21B as string[]).map((k) => {
                        const text = QUESTIONS.find((q) => q.id === "Q21")?.groups?.[1].options.find(
                          (o) => o.key === k
                        )?.main;
                        return text ? <li key={k}>{text}</li> : null;
                      })
                    ) : (
                      <li>未勾选额外硬性结构约束</li>
                    )}
                  </ul>
                </div>
                <div className="p-3 rounded-xl bg-background/70 border border-border/70">
                  <div className="font-semibold text-card-foreground mb-1">
                    冷静期事前契约 (Q22)
                  </div>
                  <div className="text-foreground/80">
                    {(() => {
                      const opt = QUESTIONS.find((q) => q.id === "Q22")?.options?.find(
                        (o) => o.key === state.answers.Q22
                      );
                      return opt ? (
                        <>
                          <strong>{opt.main}</strong> — {opt.note}
                        </>
                      ) : (
                        "—"
                      );
                    })()}
                  </div>
                </div>
              </div>
            </section>

            {/* 合规沟通与 FIS 衔接入口 */}
            <section className="rp-card no-print flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-primary/25">
              <div>
                <div className="text-sm font-semibold text-card-foreground">
                  需要基于本档案进一步梳理家庭资产与组合压力测试？
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  您可将上方「档案编号」或导出的 JSON 约束文件提交给顾问，或在 FIS 财富沙盘中进行情景对照。
                </p>
              </div>
              <div className="flex flex-wrap gap-2 shrink-0">
                <a
                  href="mailto:hello@wonderwisdom.online?subject=%E9%A3%8E%E9%99%A9%E6%A1%A3%E6%A1%88%E6%B2%9F%E9%80%9A"
                  className="px-4 py-2 rounded-xl border border-border bg-background hover:bg-muted text-xs font-medium"
                >
                  ✉️ 联系顾问沟通
                </a>
                <a
                  href="https://fis.wonderwisdom.online"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-medium hover:opacity-90"
                >
                  前往 FIS 财富沙盘 →
                </a>
              </div>
            </section>
          </div>
        )}
      </div>

      {/* Toast 提示 */}
      {toast && (
        <div className="fixed bottom-24 md:bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-foreground text-background text-xs md:text-sm font-medium shadow-lg no-print">
          {toast}
        </div>
      )}
    </main>
  );
}
