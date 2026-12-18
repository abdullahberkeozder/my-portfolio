import React, { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bot,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Code2,
  Copy,
  Cpu,
  Layers,
  Lock,
  Pencil,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import type {
  AgentTraceStep,
  CognitiveCategory,
  Locale,
  OrderingSlotsSpec,
  UserRole,
} from "@zekalab/shared";
import { api } from "../lib/api";
import { CATEGORY_META, UI_TEXT } from "../lib/i18n";
import { useToast } from "../components/ToastProvider";
import { InteractiveOrderingBoard } from "../components/InteractiveOrderingBoard";

type GraphNodeId = AgentTraceStep["node"];
type NodeVisualState = "idle" | "passed" | "retry" | "failed";

const OPTION_LETTERS = ["A", "B", "C", "D"] as const;

const PIPELINE_NODES: Array<{
  id: Exclude<GraphNodeId, "rejectNode">;
  label: string;
  subEn: string;
  subTr: string;
}> = [
  { id: "generatorNode", label: "generatorNode", subEn: "Synthesize draft", subTr: "Taslak üret" },
  { id: "verifierNode", label: "verifierNode (Blind)", subEn: "Zero-hint solve", subTr: "Kör doğrulama" },
  { id: "calibratorNode", label: "calibratorNode", subEn: "Elo & rubric", subTr: "Elo kalibrasyon" },
];

interface WaterfallSegment {
  step: AgentTraceStep;
  index: number;
  startMs: number;
  endMs: number;
  startPct: number;
  widthPct: number;
}

function computeWaterfall(steps: AgentTraceStep[]): {
  segments: WaterfallSegment[];
  totalMs: number;
} {
  const totalRaw = steps.reduce((acc, s) => acc + Math.max(0, s.latencyMs), 0);
  const totalMs = Math.max(totalRaw, 1);
  let cursor = 0;

  const segments = steps.map((step, index) => {
    const dur = Math.max(0, step.latencyMs);
    const startMs = cursor;
    const endMs = cursor + dur;
    cursor = endMs;
    const startPct = (startMs / totalMs) * 100;
    const widthPct = totalRaw > 0 ? Math.max((dur / totalMs) * 100, 4) : 100 / Math.max(steps.length, 1);
    return {
      step,
      index,
      startMs,
      endMs,
      startPct: Math.min(startPct, 100 - widthPct),
      widthPct,
    };
  });

  return { segments, totalMs: totalRaw };
}

function getNodeSummary(steps: AgentTraceStep[] | null, nodeId: GraphNodeId): {
  state: NodeVisualState;
  attempts: number;
  retries: number;
  totalMs: number;
} {
  if (!steps || steps.length === 0) {
    return { state: "idle", attempts: 0, retries: 0, totalMs: 0 };
  }
  const matching = steps.filter((s) => s.node === nodeId);
  if (matching.length === 0) {
    return { state: "idle", attempts: 0, retries: 0, totalMs: 0 };
  }
  const retries = matching.filter((s) => s.status === "retry").length;
  const hasFailed = matching.some((s) => s.status === "failed");
  const last = matching[matching.length - 1];
  const state: NodeVisualState = hasFailed ? "failed" : last.status === "retry" ? "retry" : "passed";
  const totalMs = matching.reduce((sum, s) => sum + s.latencyMs, 0);
  return { state, attempts: matching.length, retries, totalMs };
}

function shortRunId(id: string): string {
  if (id.length <= 16) return id;
  return `${id.slice(0, 8)}…${id.slice(-6)}`;
}

function isKnownCategory(value: string): value is CognitiveCategory {
  return value === "logic" || value === "numeric" || value === "verbal" || value === "spatial";
}

function nodeContainerClasses(state: NodeVisualState, active: boolean): string {
  const ring = active ? "ring-2 ring-[#5E6AD2]/50 dark:ring-[#6B77E8]/60" : "";
  if (state === "passed") {
    return `border-emerald-300/90 bg-emerald-50/70 shadow-[0_0_0_1px_rgba(16,185,129,0.08),0_0_20px_-6px_rgba(16,185,129,0.35)] dark:border-emerald-500/40 dark:bg-emerald-950/25 ${ring}`;
  }
  if (state === "retry") {
    return `border-amber-300/90 bg-amber-50/70 shadow-[0_0_0_1px_rgba(245,158,11,0.1),0_0_20px_-6px_rgba(245,158,11,0.4)] dark:border-amber-500/45 dark:bg-amber-950/25 ${ring}`;
  }
  if (state === "failed") {
    return `border-rose-300/90 bg-rose-50/70 shadow-[0_0_0_1px_rgba(244,63,94,0.1),0_0_20px_-6px_rgba(244,63,94,0.35)] dark:border-rose-500/45 dark:bg-rose-950/25 ${ring}`;
  }
  return `border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] hover:border-[var(--border-strong)] ${ring}`;
}

function statusBadgeClasses(status: string): string {
  const normalized = status.toLowerCase();
  if (normalized === "passed" || normalized === "valid" || normalized === "published" || normalized === "completed" || normalized === "pending_review") {
    return normalized === "pending_review"
      ? "border-blue-200/80 bg-blue-50 text-blue-700 dark:border-blue-500/30 dark:bg-blue-950/40 dark:text-blue-300"
      : "border-emerald-200/80 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-300";
  }
  if (normalized === "retry" || normalized === "self_healed" || normalized === "retrying") {
    return "border-amber-200/80 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-300";
  }
  if (normalized === "failed" || normalized === "rejected" || normalized === "invalid") {
    return "border-rose-200/80 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-300";
  }
  return "border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] text-[var(--text-secondary)]";
}

function statusDotColor(state: NodeVisualState): string {
  if (state === "passed") return "bg-emerald-500";
  if (state === "retry") return "bg-amber-500";
  if (state === "failed") return "bg-rose-500";
  return "bg-[var(--text-muted)]/50";
}

export const StudioView: React.FC<{ role: UserRole; locale: Locale }> = ({ role, locale }) => {
  const t = UI_TEXT[locale];
  const qc = useQueryClient();
  const { toast } = useToast();
  const modalRef = React.useRef<HTMLDivElement | null>(null);
  const firstInputRef = React.useRef<HTMLTextAreaElement | null>(null);
  const prevFocusedRef = React.useRef<HTMLElement | null>(null);

  const [category, setCategory] = useState<CognitiveCategory>("logic");
  const [difficulty, setDifficulty] = useState(1400);
  const [simulateRetry, setSimulateRetry] = useState(true);
  const [interactiveMode, setInteractiveMode] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [busyQuestionId, setBusyQuestionId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [latestTrace, setLatestTrace] = useState<AgentTraceStep[] | null>(null);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [nodeFilter, setNodeFilter] = useState<GraphNodeId | null>(null);
  const [showRawJson, setShowRawJson] = useState(false);
  const [copiedJson, setCopiedJson] = useState(false);

  const [editingItem, setEditingItem] = useState<{
    questionId: string;
    category: CognitiveCategory;
    difficultyRating: number;
    promptTr: string;
    promptEn: string;
    optionsTr: [string, string, string, string];
    optionsEn: [string, string, string, string];
    correctOptionIndex: number;
    explanationTr: string;
    explanationEn: string;
  } | null>(null);
  const [editLangTab, setEditLangTab] = useState<"tr" | "en">(locale);
  const [savingDraft, setSavingDraft] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const isModalOpen = Boolean(editingItem);

  useEffect(() => {
    if (isModalOpen) {
      prevFocusedRef.current = document.activeElement as HTMLElement | null;
      const timer = window.setTimeout(() => firstInputRef.current?.focus(), 10);
      return () => window.clearTimeout(timer);
    }
    if (prevFocusedRef.current && document.contains(prevFocusedRef.current)) {
      prevFocusedRef.current.focus();
      prevFocusedRef.current = null;
    }
  }, [isModalOpen]);

  useEffect(() => {
    if (!editingItem) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !savingDraft) {
        e.preventDefault();
        setEditingItem(null);
        setModalError(null);
      } else if (e.key === "Tab" && modalRef.current) {
        const focusables = Array.from(
          modalRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [editingItem, savingDraft]);

  const canAccess = role === "editor" || role === "admin";

  const queueQuery = useQuery({
    queryKey: ["review-queue", role],
    queryFn: () => api.getReviewQueue(role),
    enabled: canAccess,
  });

  const runsQuery = useQuery({
    queryKey: ["agent-runs", role],
    queryFn: () => api.getAgentRuns(role),
    enabled: canAccess,
  });

  const waterfall = useMemo(() => computeWaterfall(latestTrace ?? []), [latestTrace]);
  const hasRetryStep = useMemo(
    () => (latestTrace ?? []).some((s) => s.status === "retry"),
    [latestTrace]
  );
  const retryStepCount = useMemo(
    () => (latestTrace ?? []).filter((s) => s.status === "retry").length,
    [latestTrace]
  );
  const rejectInfo = useMemo(() => getNodeSummary(latestTrace, "rejectNode"), [latestTrace]);

  if (!canAccess) {
    return (
      <div className="mx-auto max-w-[640px] py-8">
        <div className="surface-card flex flex-col items-center gap-3 p-8 text-center">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-amber-200 bg-amber-50 text-amber-600 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-400">
            <Lock className="h-5 w-5" />
          </div>
          <h3 className="text-base font-bold text-[var(--text-primary)]">{t.studioTitle}</h3>
          <p className="max-w-md text-sm text-[var(--text-secondary)]">{t.editorRequired}</p>
        </div>
      </div>
    );
  }

  const handleGenerate = async () => {
    setActionError(null);
    setGenerating(true);
    try {
      const clampedDifficulty = Math.min(2000, Math.max(900, Number.isFinite(difficulty) ? difficulty : 1400));
      const res = await api.generatePuzzle(role, {
        category,
        targetDifficulty: clampedDifficulty,
        simulateRetry,
        interactiveMode,
      });
      setLatestTrace(res.traceSteps);
      setSelectedRunId(res.workflowRunId);
      setNodeFilter(null);
      await qc.invalidateQueries({ queryKey: ["review-queue"] });
      await qc.invalidateQueries({ queryKey: ["agent-runs"] });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Generation failed");
    } finally {
      setGenerating(false);
    }
  };

  const handleDecision = async (questionId: string, action: "publish" | "reject") => {
    setActionError(null);
    setBusyQuestionId(questionId);
    try {
      if (action === "publish") await api.publishQuestion(role, questionId);
      else await api.rejectQuestion(role, questionId);
      await qc.invalidateQueries({ queryKey: ["review-queue"] });
      await qc.invalidateQueries({ queryKey: ["agent-runs"] });
      toast({
        tone: action === "publish" ? "success" : "info",
        message:
          locale === "tr"
            ? action === "publish"
              ? "Soru onaylandı ve yayınlandı"
              : "Taslak reddedildi"
            : action === "publish"
              ? "Question approved and published"
              : "Draft rejected",
      });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Action failed");
      toast({
        tone: "error",
        message: err instanceof Error ? err.message : locale === "tr" ? "İşlem başarısız" : "Action failed",
      });
    } finally {
      setBusyQuestionId(null);
    }
  };

  const openEditModal = (item: NonNullable<typeof queueQuery.data>["items"][number]) => {
    setModalError(null);
    setEditLangTab(locale);
    setEditingItem({
      questionId: item.question_id,
      category: item.category,
      difficultyRating: item.difficulty_rating,
      promptTr: item.prompt_tr,
      promptEn: item.prompt_en,
      optionsTr: [
        item.options_tr[0] ?? "",
        item.options_tr[1] ?? "",
        item.options_tr[2] ?? "",
        item.options_tr[3] ?? "",
      ],
      optionsEn: [
        item.options_en[0] ?? "",
        item.options_en[1] ?? "",
        item.options_en[2] ?? "",
        item.options_en[3] ?? "",
      ],
      correctOptionIndex: item.correct_option_index,
      explanationTr: item.explanation_tr ?? "",
      explanationEn: item.explanation_en ?? "",
    });
  };

  const handleSaveDraft = async (andPublish: boolean) => {
    if (!editingItem) return;
    setModalError(null);

    if (!editingItem.promptTr.trim() || !editingItem.promptEn.trim()) {
      setModalError(
        locale === "tr"
          ? "Soru metni hem TR hem EN sekmesinde dolu olmalıdır."
          : "Question stem is required in both TR and EN tabs."
      );
      return;
    }
    if (
      editingItem.optionsTr.some((o) => !o.trim()) ||
      editingItem.optionsEn.some((o) => !o.trim())
    ) {
      setModalError(
        locale === "tr"
          ? "Tüm 4 şık hem TR hem EN sekmesinde dolu olmalıdır."
          : "All 4 options must be filled in both TR and EN tabs."
      );
      return;
    }
    if (!editingItem.explanationTr.trim() || !editingItem.explanationEn.trim()) {
      setModalError(
        locale === "tr"
          ? "Çözüm açıklaması hem TR hem EN sekmesinde dolu olmalıdır."
          : "Explanation is required in both TR and EN tabs."
      );
      return;
    }

    setSavingDraft(true);
    try {
      const clampedElo = Math.min(2200, Math.max(800, Number(editingItem.difficultyRating) || 1300));
      await api.updateDraftQuestion(role, editingItem.questionId, {
        difficultyRating: clampedElo,
        promptTr: editingItem.promptTr.trim(),
        promptEn: editingItem.promptEn.trim(),
        optionsTr: editingItem.optionsTr.map((o) => o.trim()) as [string, string, string, string],
        optionsEn: editingItem.optionsEn.map((o) => o.trim()) as [string, string, string, string],
        correctOptionIndex: editingItem.correctOptionIndex,
        explanationTr: editingItem.explanationTr.trim(),
        explanationEn: editingItem.explanationEn.trim(),
      });
      if (andPublish) {
        await api.publishQuestion(role, editingItem.questionId);
      }
      await qc.invalidateQueries({ queryKey: ["review-queue"] });
      await qc.invalidateQueries({ queryKey: ["agent-runs"] });
      setEditingItem(null);
      toast({
        tone: "success",
        message:
          locale === "tr"
            ? andPublish
              ? "Taslak kaydedildi ve yayınlandı"
              : "Taslak değişiklikleri kaydedildi"
            : andPublish
              ? "Draft saved and published"
              : "Draft changes saved",
      });
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Failed to save draft");
    } finally {
      setSavingDraft(false);
    }
  };

  const handleCopyJson = async () => {
    if (!latestTrace) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(latestTrace, null, 2));
      setCopiedJson(true);
      toast({
        tone: "success",
        message: locale === "tr" ? "JSON izi panoya kopyalandı" : "Trace JSON copied to clipboard",
      });
      window.setTimeout(() => setCopiedJson(false), 1600);
    } catch {
      toast({
        tone: "error",
        message:
          locale === "tr"
            ? "Panoya erişilemedi — tarayıcı iznini kontrol edin"
            : "Clipboard unavailable — check browser permissions",
      });
    }
  };

  const toggleNodeFilter = (nodeId: GraphNodeId) => {
    if (!latestTrace) return;
    setNodeFilter((prev) => (prev === nodeId ? null : nodeId));
  };

  const summary = runsQuery.data?.summary;
  const queueItems = queueQuery.data?.items ?? [];
  const runs = runsQuery.data?.runs ?? [];

  const visibleSegments = nodeFilter
    ? waterfall.segments.filter((seg) => seg.step.node === nodeFilter)
    : waterfall.segments;

  const endState: NodeVisualState = !latestTrace
    ? "idle"
    : rejectInfo.state === "failed"
    ? "failed"
    : latestTrace.some((s) => s.node === "calibratorNode" && s.status === "passed")
    ? "passed"
    : "idle";

  return (
    <div className="mx-auto max-w-[1160px] space-y-5 pb-8">
      {/* Page Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="mb-1.5 flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              LangGraph · StateGraph
            </span>
          </div>
          <h2 className="flex items-center gap-2.5 text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-blue-200 bg-blue-50 text-[#1D4ED8] dark:border-blue-500/30 dark:bg-blue-950/40 dark:text-[#6B93FF]">
              <Bot className="h-5 w-5" />
            </span>
            {t.studioTitle}
          </h2>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">{t.studioSub}</p>
        </div>
      </div>

      {/* 1. Top KPI Telemetry Strip (4 crisp hairline cards) */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="surface-card px-4 py-3.5">
          <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
            <span>{locale === "tr" ? "Doğrulama Oranı" : "Validity Rate"}</span>
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
          </div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="tabular-nums text-2xl font-bold text-emerald-600 dark:text-emerald-400">
              {summary ? `${summary.validityRatePct}%` : "—"}
            </span>
            <CheckCircle2 className="h-4 w-4 text-emerald-500/70" />
          </div>
        </div>

        <div className="surface-card px-4 py-3.5">
          <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
            <span>{locale === "tr" ? "Self-Heal Çalışma" : "Self-Healed Runs"}</span>
            <span className="h-2 w-2 rounded-full bg-amber-500" />
          </div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="tabular-nums text-2xl font-bold text-amber-600 dark:text-amber-400">
              {summary ? summary.selfHealedCount : "—"}
            </span>
            <RefreshCw className="h-4 w-4 text-amber-500/70" />
          </div>
        </div>

        <div className="surface-card px-4 py-3.5">
          <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
            <span>{locale === "tr" ? "Toplam Çalışma" : "Total Runs"}</span>
            <span className="h-2 w-2 rounded-full bg-[#5E6AD2]" />
          </div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="tabular-nums text-2xl font-bold text-[var(--text-primary)]">
              {summary ? summary.totalRuns : "—"}
            </span>
            <Activity className="h-4 w-4 text-[#5E6AD2]/80" />
          </div>
        </div>

        <div className="surface-card px-4 py-3.5">
          <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
            <span>{locale === "tr" ? "Bekleyen HITL" : "Pending HITL Queue"}</span>
            <span
              className={`h-2 w-2 rounded-full ${
                queueItems.length > 0 ? "bg-blue-500" : "bg-[var(--text-muted)]/40"
              }`}
            />
          </div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="tabular-nums text-2xl font-bold text-[var(--text-primary)]">
              {queueItems.length}
            </span>
            <Layers className="h-4 w-4 text-blue-500/75" />
          </div>
        </div>
      </div>

      {/* Inline Action Error */}
      {actionError && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-500/30 dark:bg-rose-950/30 dark:text-rose-300">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      {/* 2. Command Bar / Generator Panel + 3. StateGraph Diagram + 4. Waterfall Trace */}
      <section className="surface-card overflow-hidden">
        {/* Single-Row Command Toolbar */}
        <div className="flex flex-wrap items-center gap-3 border-b border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-4 py-3">
          {/* Category Select */}
          <div className="relative flex items-center">
            <span
              className="pointer-events-none absolute left-2.5 h-2 w-2 rounded-full"
              style={{ backgroundColor: CATEGORY_META[category].color }}
            />
            <select
              aria-label={locale === "tr" ? "Kategori" : "Category"}
              value={category}
              onChange={(e) => setCategory(e.target.value as CognitiveCategory)}
              className="h-9 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] pl-6 pr-7 text-xs font-semibold text-[var(--text-primary)] outline-none transition focus:border-[#5E6AD2]"
            >
              {(["logic", "numeric", "verbal", "spatial"] as const).map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_META[c][locale]}
                </option>
              ))}
            </select>
          </div>

          {/* Target Elo Numeric Input */}
          <label className="flex h-9 items-center overflow-hidden rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] transition focus-within:border-[#5E6AD2]">
            <span className="border-r border-[var(--border-hairline)] px-2.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Elo
            </span>
            <input
              type="number"
              min={900}
              max={2000}
              step={50}
              value={difficulty}
              onChange={(e) => setDifficulty(Number(e.target.value))}
              aria-label={locale === "tr" ? "Hedef Elo" : "Target Elo"}
              className="tabular-nums h-full w-20 bg-transparent px-2.5 text-xs font-semibold text-[var(--text-primary)] outline-none"
            />
          </label>

          {/* Toggle Switch for Simulate Retry */}
          <button
            type="button"
            role="switch"
            aria-checked={simulateRetry}
            onClick={() => setSimulateRetry((prev) => !prev)}
            className="group flex h-9 items-center gap-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-xs transition hover:border-[var(--border-strong)]"
          >
            <span
              className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors ${
                simulateRetry ? "bg-amber-500" : "bg-[var(--border-strong)]"
              }`}
            >
              <span
                className={`inline-block h-3 w-3 rounded-full bg-white shadow-sm transition-transform ${
                  simulateRetry ? "translate-x-3.5" : "translate-x-0.5"
                }`}
              />
            </span>
            <span className="text-left text-[11px] font-medium text-[var(--text-secondary)] group-hover:text-[var(--text-primary)]">
              {t.simulateRetry}
            </span>
          </button>

          {/* Toggle Switch for Neuro-Symbolic Interactive Ordering Puzzle */}
          <button
            type="button"
            role="switch"
            aria-checked={interactiveMode}
            onClick={() => setInteractiveMode((prev) => !prev)}
            className="group flex h-9 items-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-xs transition hover:border-[var(--border-strong)]"
          >
            <span
              className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors ${
                interactiveMode ? "bg-[#5E6AD2]" : "bg-[var(--border-strong)]"
              }`}
            >
              <span
                className={`inline-block h-3 w-3 rounded-full bg-white shadow-sm transition-transform ${
                  interactiveMode ? "translate-x-3.5" : "translate-x-0.5"
                }`}
              />
            </span>
            <span className="text-left text-[11px] font-medium text-[var(--text-secondary)] group-hover:text-[var(--text-primary)]">
              {locale === "tr" ? "Neuro-Symbolic Kısıt Tahtası" : "Neuro-Symbolic Ordering"}
            </span>
          </button>

          {/* Context-matched Linear Primary Generate CTA */}
          <button
            type="button"
            onClick={handleGenerate}
            disabled={generating}
            className="btn-tactile btn-linear-primary ml-auto whitespace-nowrap px-4 py-2 text-xs"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${generating ? "animate-spin" : ""}`} />
            {t.generateBtn}
          </button>
        </div>

        {/* 3. Interactive Visual StateGraph Flow Diagram */}
        <div className="border-b border-[var(--border-hairline)] px-4 py-5 sm:px-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-mono text-[10px] font-semibold tracking-wider text-[var(--text-muted)]">
              <span lang={locale === "tr" ? "en" : "en"}>
                {locale === "tr" ? "PIPELINE TOPOLOJİSİ" : "PIPELINE TOPOLOGY"}
              </span>
              {selectedRunId && (
                <span className="tabular-nums rounded border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-1.5 py-0.5 text-[10px] normal-case text-[var(--text-secondary)]">
                  run: {shortRunId(selectedRunId)}
                </span>
              )}
            </div>
            {nodeFilter && (
              <button
                type="button"
                onClick={() => setNodeFilter(null)}
                className="font-mono text-[10px] font-semibold text-[#5E6AD2] hover:underline dark:text-[#8E98F5]"
              >
                {locale === "tr" ? "Filtreyi temizle" : "Clear filter"} ({nodeFilter})
              </button>
            )}
          </div>

          <div className="overflow-x-auto pb-1">
            <div className="min-w-[660px]">
              {/* Horizontal Node Pipeline */}
              <div className="flex items-center gap-2">
                {/* START */}
                <div className="flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-3 py-1.5 font-mono text-[10px] font-bold tracking-wider text-[var(--text-secondary)]">
                  <span className={`h-1.5 w-1.5 rounded-full ${latestTrace ? "bg-emerald-500" : "bg-[var(--text-muted)]"}`} />
                  START
                </div>

                <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />

                {/* 3 Core Pipeline Nodes */}
                {PIPELINE_NODES.map((node, idx) => {
                  const info = getNodeSummary(latestTrace, node.id);
                  const isFiltered = nodeFilter === node.id;
                  return (
                    <React.Fragment key={node.id}>
                      <button
                        type="button"
                        onClick={() => toggleNodeFilter(node.id)}
                        disabled={!latestTrace}
                        className={`flex min-w-0 flex-1 flex-col rounded-xl border px-3 py-2.5 text-left transition ${nodeContainerClasses(
                          info.state,
                          isFiltered
                        )} ${latestTrace ? "cursor-pointer" : "cursor-default"}`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5 truncate font-mono text-[11px] font-semibold text-[var(--text-primary)]">
                            <span className={`h-2 w-2 shrink-0 rounded-full ${statusDotColor(info.state)}`} />
                            <span className="truncate">{node.label}</span>
                          </span>
                          {info.retries > 0 && (
                            <span className="tabular-nums shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold uppercase text-amber-800 dark:bg-amber-900/50 dark:text-amber-200">
                              {info.retries}× retry
                            </span>
                          )}
                        </div>
                        <div className="mt-1 flex items-center justify-between gap-2">
                          <span className="truncate text-[10px] text-[var(--text-muted)]">
                            {locale === "tr" ? node.subTr : node.subEn}
                          </span>
                          {info.attempts > 0 && (
                            <span className="tabular-nums shrink-0 text-[10px] font-medium text-[var(--text-secondary)]">
                              {info.totalMs}ms
                            </span>
                          )}
                        </div>
                      </button>

                      {idx < PIPELINE_NODES.length - 1 && (
                        <ArrowRight
                          className={`h-3.5 w-3.5 shrink-0 ${
                            info.state === "passed"
                              ? "text-emerald-500"
                              : info.state === "retry"
                              ? "text-amber-500"
                              : "text-[var(--text-muted)]"
                          }`}
                        />
                      )}
                    </React.Fragment>
                  );
                })}

                <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />

                {/* END */}
                <div
                  className={`flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 font-mono text-[10px] font-bold tracking-wider ${
                    endState === "passed"
                      ? "border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-950/30 dark:text-emerald-300"
                      : endState === "failed"
                      ? "border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-500/40 dark:bg-rose-950/30 dark:text-rose-300"
                      : "border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] text-[var(--text-secondary)]"
                  }`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${statusDotColor(endState)}`} />
                  {rejectInfo.state === "failed" ? "REJECT" : "END"}
                </div>
              </div>

              {/* Feedback Arc Indicator: verifierNode -> generatorNode (retry < 3) */}
              <div className="relative mt-1 grid grid-cols-[76px_1fr_1fr_1fr_76px] items-start gap-2">
                <div />
                <div className="relative col-span-2 px-[22%]">
                  <svg
                    viewBox="0 0 360 30"
                    className="h-7 w-full overflow-visible"
                    aria-hidden="true"
                  >
                    <path
                      d="M 326 2 L 326 16 Q 326 24 318 24 L 42 24 Q 34 24 34 16 L 34 5"
                      fill="none"
                      stroke={hasRetryStep ? "#F59E0B" : "currentColor"}
                      strokeWidth={hasRetryStep ? "2" : "1.25"}
                      strokeDasharray={hasRetryStep ? "6 3" : "4 4"}
                      className={hasRetryStep ? "motion-safe:animate-pulse" : "text-[var(--border-strong)]"}
                    />
                    <path
                      d="M 29 9 L 34 3 L 39 9"
                      fill="none"
                      stroke={hasRetryStep ? "#F59E0B" : "currentColor"}
                      strokeWidth={hasRetryStep ? "2" : "1.25"}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className={hasRetryStep ? "" : "text-[var(--border-strong)]"}
                    />
                  </svg>
                  <div className="pointer-events-none absolute inset-x-0 top-[14px] flex justify-center">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold transition ${
                        hasRetryStep
                          ? "border-amber-300 bg-amber-50 text-amber-800 shadow-[0_0_12px_-2px_rgba(245,158,11,0.45)] dark:border-amber-500/50 dark:bg-amber-950/80 dark:text-amber-200"
                          : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-muted)]"
                      }`}
                    >
                      <RefreshCw className={`h-2.5 w-2.5 ${hasRetryStep ? "text-amber-600 dark:text-amber-300" : ""}`} />
                      {hasRetryStep ? `retry < 3 · ${retryStepCount}×` : "retry < 3"}
                    </span>
                  </div>
                </div>
                <div />
                <div />
              </div>
            </div>
          </div>
        </div>

        {/* 4. Waterfall Latency Trace Timeline */}
        {latestTrace ? (
          <div className="bg-[var(--bg-surface)] px-4 py-4 sm:px-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-mono text-xs font-semibold tracking-wide text-[var(--text-secondary)]">
                <Cpu className="h-4 w-4 text-[#1D4ED8] dark:text-[#6B93FF]" />
                <span lang="en">LANGGRAPH STATEGRAPH EXECUTION TRACE</span>
                <span className="tabular-nums rounded border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-2 py-0.5 text-[10px] normal-case text-[var(--text-muted)]">
                  {latestTrace.length} {locale === "tr" ? "adım" : "spans"} · {waterfall.totalMs}ms
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowRawJson((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-2.5 py-1 font-mono text-[10px] font-semibold text-[var(--text-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                >
                  {showRawJson ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
                  <Code2 className="h-3 w-3" />
                  Raw JSON Trace
                </button>
              </div>
            </div>

            {visibleSegments.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[var(--border-hairline)] px-4 py-5 text-center text-xs text-[var(--text-muted)]">
                {locale === "tr" ? "Bu çalıştırmada iz adımı bulunamadı." : "No trace spans recorded for this run."}
              </div>
            ) : (
              <div className="overflow-hidden rounded-xl border border-[var(--border-hairline)]">
                {/* Waterfall Header */}
                <div className="hidden grid-cols-[155px_46px_1fr_170px_68px] items-center gap-3 border-b border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-3 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] md:grid">
                  <span>Node</span>
                  <span>Try</span>
                  <span>Summary</span>
                  <div className="flex items-center justify-between">
                    <span>0ms</span>
                    <span>{waterfall.totalMs}ms</span>
                  </div>
                  <span className="text-right">Latency</span>
                </div>

                {/* Waterfall Rows */}
                <div className="divide-y divide-[var(--border-hairline)]">
                  {visibleSegments.map((seg) => {
                    const { step, index, startPct, widthPct } = seg;
                    const barColor =
                      step.status === "passed"
                        ? "bg-emerald-500 dark:bg-emerald-400"
                        : step.status === "retry"
                        ? "bg-amber-500 dark:bg-amber-400"
                        : "bg-rose-500 dark:bg-rose-400";
                    const nodeTone =
                      step.status === "passed"
                        ? "border-emerald-200/80 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-300"
                        : step.status === "retry"
                        ? "border-amber-200/80 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-300"
                        : "border-rose-200/80 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-300";

                    return (
                      <div
                        key={`${step.node}-${step.attempt}-${index}`}
                        className="grid grid-cols-1 items-center gap-2 px-3 py-2.5 text-xs transition hover:bg-[var(--bg-surface-elevated)]/70 md:grid-cols-[155px_46px_1fr_170px_68px] md:gap-3"
                      >
                        <div className="flex items-center gap-2">
                          <span className={`rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold ${nodeTone}`}>
                            {step.node}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 md:block">
                          <span className="tabular-nums inline-flex rounded border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-secondary)]">
                            #{step.attempt}
                          </span>
                          <span className="text-[var(--text-primary)] md:hidden">{step.summary}</span>
                        </div>

                        <p className="hidden truncate text-[var(--text-secondary)] md:block" title={step.summary}>
                          {step.summary}
                        </p>

                        {/* Proportional Latency Waterfall Bar */}
                        <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface-elevated)] ring-1 ring-inset ring-[var(--border-hairline)]">
                          <div
                            className={`absolute inset-y-0 rounded-full transition-all duration-300 ${barColor}`}
                            style={{
                              left: `${startPct}%`,
                              width: `${widthPct}%`,
                            }}
                            title={`${seg.startMs}ms → ${seg.endMs}ms (${step.latencyMs}ms)`}
                          />
                        </div>

                        <div className="flex items-center justify-end gap-1 text-right">
                          <Clock className="h-3 w-3 text-[var(--text-muted)] md:hidden" />
                          <span className="tabular-nums text-[11px] font-semibold text-[var(--text-primary)]">
                            {step.latencyMs}ms
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Expandable Raw JSON Trace Inspector */}
            {showRawJson && (
              <div className="mt-3 overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[#0F1011] text-[#E5E7EB]">
                <div className="flex items-center justify-between border-b border-white/10 px-3 py-1.5">
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                    trace_steps.json
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyJson}
                    className="inline-flex items-center gap-1 rounded px-2 py-0.5 font-mono text-[10px] font-medium text-zinc-300 transition hover:bg-white/10"
                  >
                    {copiedJson ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                    {copiedJson ? (locale === "tr" ? "Kopyalandı" : "Copied") : locale === "tr" ? "Kopyala" : "Copy"}
                  </button>
                </div>
                <pre className="max-h-72 overflow-auto p-3 font-mono text-[11px] leading-relaxed text-zinc-200">
                  {JSON.stringify(latestTrace, null, 2)}
                </pre>
              </div>
            )}
          </div>
        ) : (
          <div className="flex items-center justify-between gap-3 px-4 py-3 text-xs text-[var(--text-muted)] sm:px-5">
            <span className="flex items-center gap-2">
              <Cpu className="h-3.5 w-3.5 text-[var(--text-muted)]" />
              {locale === "tr"
                ? "Canlı yürütme izini görmek için yukarıdan yeni soru üretin veya aşağıdaki tablodan bir çalıştırma seçin."
                : "Generate a puzzle above or click a run below to inspect its live waterfall execution trace."}
            </span>
          </div>
        )}
      </section>

      {/* 5a. HITL ApprovalGate Review Queue */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-base font-bold text-[var(--text-primary)]">
            <ShieldCheck className="h-4.5 w-4.5 text-emerald-600 dark:text-emerald-400" />
            {t.reviewQueue}
            <span className="tabular-nums rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text-secondary)]">
              {queueItems.length}
            </span>
          </h3>
        </div>

        {queueItems.length === 0 && (
          <div className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)]/60 p-7 text-center text-sm text-[var(--text-secondary)]">
            {locale === "tr"
              ? "Onay bekleyen AI taslağı yok. Yukarıdan LangGraph ile yeni bir bilişsel soru üretin."
              : "No pending AI drafts. Click Generate Puzzle via LangGraph above to queue a verified draft."}
          </div>
        )}

        <div className="space-y-3">
          {queueItems.map((item) => {
            const options = locale === "tr" ? item.options_tr : item.options_en;
            const stem = locale === "tr" ? item.prompt_tr : item.prompt_en;
            const isBusy = busyQuestionId === item.question_id;

            return (
              <article key={item.question_id} className="surface-card overflow-hidden">
                {/* Card Meta Header */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-4 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${CATEGORY_META[item.category].bg}`}>
                      {CATEGORY_META[item.category][locale]}
                    </span>
                    <span className="tabular-nums rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text-secondary)]">
                      Elo {item.difficulty_rating}
                    </span>
                    <span className="tabular-nums rounded-md border border-emerald-200/80 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-300">
                      Quality {item.quality_score}/100
                    </span>
                    {item.retry_count > 0 && (
                      <span className="tabular-nums inline-flex items-center gap-1 rounded-md border border-amber-200/80 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-300">
                        <RefreshCw className="h-3 w-3" />
                        Self-Healed ({item.retry_count}×)
                      </span>
                    )}
                    {item.visual_spec?.type === "ordering_slots" && (
                      <span className="inline-flex items-center gap-1 rounded-md border border-indigo-300/60 bg-indigo-50 px-2 py-0.5 font-mono text-[10px] font-bold text-indigo-700 dark:border-[#5E6AD2]/50 dark:bg-[#5E6AD2]/20 dark:text-indigo-200">
                        <Sparkles className="h-3 w-3" />
                        1/24 Formal Verified
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => openEditModal(item)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--border-strong)] disabled:opacity-45"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      {locale === "tr" ? "Düzenle" : "Edit Draft"}
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleDecision(item.question_id, "publish")}
                      className="btn-tactile btn-brilliant px-3.5 py-1.5 text-xs"
                    >
                      <Check className="h-3.5 w-3.5" />
                      {t.approvePublish}
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleDecision(item.question_id, "reject")}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-transparent px-3 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-50 disabled:opacity-45 dark:border-rose-500/40 dark:text-rose-300 dark:hover:bg-rose-950/40"
                    >
                      <X className="h-3.5 w-3.5" />
                      {t.rejectDraft}
                    </button>
                  </div>
                </div>

                {/* Puzzle Stem + Optional Interactive Board + 4 Options Grid + Blind Verifier Reasoning */}
                <div className="space-y-4 p-4">
                  <p className="text-sm font-medium leading-relaxed text-[var(--text-primary)]">{stem}</p>

                  {item.visual_spec?.type === "ordering_slots" && (
                    <InteractiveOrderingBoard
                      spec={item.visual_spec as unknown as OrderingSlotsSpec}
                      locale={locale}
                      compact
                    />
                  )}

                  {options && options.length > 0 && (
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {options.map((opt, idx) => {
                        const isCanonical = idx === item.correct_option_index;
                        return (
                          <div
                            key={idx}
                            className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 text-xs transition ${
                              isCanonical
                                ? "border-emerald-300/90 bg-emerald-50/75 text-emerald-950 dark:border-emerald-500/40 dark:bg-emerald-950/30 dark:text-emerald-100"
                                : "border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] text-[var(--text-secondary)]"
                            }`}
                          >
                            <span
                              className={`tabular-nums flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[10px] font-bold ${
                                isCanonical
                                  ? "bg-emerald-500 text-white"
                                  : "border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-muted)]"
                              }`}
                            >
                              {OPTION_LETTERS[idx] ?? idx + 1}
                            </span>
                            <span className="min-w-0 flex-1 leading-snug">{opt}</span>
                            {isCanonical && (
                              <span className="inline-flex shrink-0 items-center gap-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                                <Check className="h-3 w-3" />
                                {locale === "tr" ? "Doğru" : "Verified"}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Blind Verifier Reasoning Box */}
                  <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-3.5 py-2.5">
                    <div
                      lang="en"
                      className="mb-1 flex items-center gap-1.5 font-mono text-[10px] font-semibold tracking-wider text-[var(--text-muted)]"
                    >
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                      BLIND VERIFIER REASONING
                    </div>
                    <p className="font-mono text-[11px] leading-relaxed text-[var(--text-secondary)]">
                      {item.verifier_reasoning}
                    </p>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* 5b. Compact Recent Pipeline Runs Table */}
      <section className="surface-card overflow-hidden">
        <div className="flex items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-4 py-2.5">
          <h3 className="flex items-center gap-2 text-xs font-bold tracking-wider text-[var(--text-secondary)]">
            <Activity className="h-3.5 w-3.5 text-[#5E6AD2]" />
            <span>{locale === "tr" ? "SON PIPELINE ÇALIŞTIRMALARI" : "RECENT PIPELINE RUNS"}</span>
          </h3>
          <span className="tabular-nums text-[11px] text-[var(--text-muted)]">
            {runs.length} {locale === "tr" ? "kayıt" : "runs"}
          </span>
        </div>

        {runs.length === 0 ? (
          <div className="px-4 py-8 text-center text-xs text-[var(--text-muted)]">
            {locale === "tr" ? "Henüz çalıştırma kaydı yok." : "No pipeline runs recorded yet."}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-hairline)] font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  <th className="px-4 py-2">workflow_run_id</th>
                  <th className="px-3 py-2">{locale === "tr" ? "Kategori" : "Category"}</th>
                  <th className="px-3 py-2">Model</th>
                  <th className="px-3 py-2 text-right">{locale === "tr" ? "Tekrar" : "Retries"}</th>
                  <th className="px-3 py-2 text-right">{locale === "tr" ? "Kalite" : "Quality"}</th>
                  <th className="px-3 py-2 text-right">{locale === "tr" ? "Gecikme" : "Latency"}</th>
                  <th className="px-4 py-2 text-right">{locale === "tr" ? "Durum" : "Status"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)]">
                {runs.map((run) => {
                  const isSelected = selectedRunId === run.workflow_run_id;
                  const knownCat = isKnownCategory(run.category);
                  return (
                    <tr
                      key={run.id}
                      onClick={() => {
                        setLatestTrace(run.trace_steps ?? []);
                        setSelectedRunId(run.workflow_run_id);
                        setNodeFilter(null);
                      }}
                      title={locale === "tr" ? "İz detayını görüntülemek için tıklayın" : "Click to inspect execution trace"}
                      className={`cursor-pointer transition ${
                        isSelected
                          ? "bg-[#5E6AD2]/8 dark:bg-[#6B77E8]/12"
                          : "hover:bg-[var(--bg-surface-elevated)]"
                      }`}
                    >
                      <td className="tabular-nums px-4 py-2.5 text-[11px] font-medium text-[var(--text-primary)]">
                        {shortRunId(run.workflow_run_id)}
                      </td>
                      <td className="px-3 py-2.5">
                        {knownCat ? (
                          <span className={`rounded px-2 py-0.5 text-[10px] font-semibold ${CATEGORY_META[run.category as CognitiveCategory].bg}`}>
                            {CATEGORY_META[run.category as CognitiveCategory][locale]}
                          </span>
                        ) : (
                          <span className="font-mono text-[11px] text-[var(--text-secondary)]">{run.category}</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[11px] text-[var(--text-secondary)]">
                        {run.model_name}
                      </td>
                      <td className="tabular-nums px-3 py-2.5 text-right">
                        {run.retry_count > 0 ? (
                          <span className="font-semibold text-amber-600 dark:text-amber-400">
                            {run.retry_count}
                          </span>
                        ) : (
                          <span className="text-[var(--text-muted)]">0</span>
                        )}
                      </td>
                      <td className="tabular-nums px-3 py-2.5 text-right font-semibold text-[var(--text-primary)]">
                        {run.quality_score}/100
                      </td>
                      <td className="tabular-nums px-3 py-2.5 text-right text-[var(--text-secondary)]">
                        {run.latency_ms}ms
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <span
                          className={`inline-flex rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${statusBadgeClasses(
                            run.status
                          )}`}
                        >
                          {run.status}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* HITL Draft Editor Modal (Linear-grade precision) */}
      {editingItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
          onClick={() => {
            if (!savingDraft) {
              setEditingItem(null);
              setModalError(null);
            }
          }}
        >
          <div
            ref={modalRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="hitl-draft-editor-title"
            onClick={(e) => e.stopPropagation()}
            className="surface-card animate-zeka-pop flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden shadow-2xl"
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-5 py-3.5">
              <div className="flex items-center gap-2.5">
                <Pencil className="h-4 w-4 text-[#1D4ED8] dark:text-[#6B77E8]" />
                <h3 id="hitl-draft-editor-title" className="text-sm font-bold text-[var(--text-primary)]">
                  {locale === "tr" ? "HITL Taslak Düzenleyici" : "HITL Draft Editor"}
                </h3>
                <span className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${CATEGORY_META[editingItem.category].bg}`}>
                  {CATEGORY_META[editingItem.category][locale]}
                </span>
              </div>
              <button
                type="button"
                disabled={savingDraft}
                onClick={() => {
                  setEditingItem(null);
                  setModalError(null);
                }}
                aria-label={locale === "tr" ? "Kapat" : "Close"}
                className="rounded-lg p-1 text-[var(--text-muted)] transition hover:bg-black/5 hover:text-[var(--text-primary)] dark:hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              {modalError && (
                <div
                  role="alert"
                  className="flex items-center gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800 dark:border-rose-500/40 dark:bg-rose-950/40 dark:text-rose-200"
                >
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>{modalError}</span>
                </div>
              )}

              {/* TR / EN Tabs + Target Elo */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div
                  role="tablist"
                  aria-label={locale === "tr" ? "Düzenleme Dili" : "Editing Language"}
                  className="inline-flex rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] p-1"
                >
                  {(["tr", "en"] as const).map((lang) => (
                    <button
                      key={lang}
                      type="button"
                      role="tab"
                      aria-selected={editLangTab === lang}
                      onClick={() => setEditLangTab(lang)}
                      className={`rounded-lg px-3 py-1 font-mono text-xs font-semibold transition ${
                        editLangTab === lang
                          ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs"
                          : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      {lang === "tr" ? "Türkçe (TR)" : "English (EN)"}
                    </button>
                  ))}
                </div>

                <label
                  htmlFor="hitl-difficulty-elo"
                  className="flex items-center gap-2 text-xs font-semibold text-[var(--text-secondary)]"
                >
                  <span>{locale === "tr" ? "Zorluk Elo:" : "Difficulty Elo:"}</span>
                  <input
                    id="hitl-difficulty-elo"
                    type="number"
                    min={800}
                    max={2200}
                    step={25}
                    value={editingItem.difficultyRating}
                    onChange={(e) =>
                      setEditingItem({
                        ...editingItem,
                        difficultyRating: Number(e.target.value),
                      })
                    }
                    className="tabular-nums w-24 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] outline-none focus:ring-2 focus:ring-[#5E6AD2]/40"
                  />
                </label>
              </div>

              {/* Stem */}
              <div className="space-y-1.5">
                <label
                  htmlFor="hitl-prompt-input"
                  className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]"
                >
                  {editLangTab === "tr" ? "Soru Metni (TR)" : "Question Stem (EN)"}
                </label>
                <textarea
                  ref={firstInputRef}
                  id="hitl-prompt-input"
                  rows={3}
                  value={editLangTab === "tr" ? editingItem.promptTr : editingItem.promptEn}
                  onChange={(e) =>
                    setEditingItem({
                      ...editingItem,
                      ...(editLangTab === "tr" ? { promptTr: e.target.value } : { promptEn: e.target.value }),
                    })
                  }
                  className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-3.5 py-2.5 text-sm leading-relaxed text-[var(--text-primary)] outline-none focus:ring-2 focus:ring-[#5E6AD2]/40"
                />
              </div>

              {/* 4 Options + Canonical Selector */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    {editLangTab === "tr" ? "Şıklar (TR) — Doğru Cevabı Seç" : "Options (EN) — Select Correct Answer"}
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {[0, 1, 2, 3].map((idx) => {
                    const currentOptions = editLangTab === "tr" ? editingItem.optionsTr : editingItem.optionsEn;
                    const isCanonical = editingItem.correctOptionIndex === idx;
                    return (
                      <div
                        key={idx}
                        className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 transition ${
                          isCanonical
                            ? "border-emerald-400/80 bg-emerald-50/60 dark:border-emerald-500/50 dark:bg-emerald-950/30"
                            : "border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)]"
                        }`}
                      >
                        <input
                          type="radio"
                          name="canonical-option"
                          checked={isCanonical}
                          onChange={() => setEditingItem({ ...editingItem, correctOptionIndex: idx })}
                          aria-label={`Correct option ${OPTION_LETTERS[idx]}`}
                          className="h-3.5 w-3.5 accent-emerald-600"
                        />
                        <span className="font-mono text-xs font-bold text-[var(--text-muted)]">
                          {OPTION_LETTERS[idx]}
                        </span>
                        <input
                          id={`hitl-option-${editLangTab}-${idx}`}
                          type="text"
                          aria-label={`${editLangTab.toUpperCase()} Option ${OPTION_LETTERS[idx]}`}
                          value={currentOptions[idx]}
                          onChange={(e) => {
                            const updated = [...currentOptions] as [string, string, string, string];
                            updated[idx] = e.target.value;
                            setEditingItem({
                              ...editingItem,
                              ...(editLangTab === "tr" ? { optionsTr: updated } : { optionsEn: updated }),
                            });
                          }}
                          className="min-w-0 flex-1 bg-transparent text-xs font-medium text-[var(--text-primary)] outline-none"
                        />
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Explanation */}
              <div className="space-y-1.5">
                <label
                  htmlFor="hitl-explanation-input"
                  className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]"
                >
                  {editLangTab === "tr" ? "Çözüm Açıklaması (TR)" : "Explanation (EN)"}
                </label>
                <textarea
                  id="hitl-explanation-input"
                  rows={2}
                  value={editLangTab === "tr" ? editingItem.explanationTr : editingItem.explanationEn}
                  onChange={(e) =>
                    setEditingItem({
                      ...editingItem,
                      ...(editLangTab === "tr"
                        ? { explanationTr: e.target.value }
                        : { explanationEn: e.target.value }),
                    })
                  }
                  className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-3.5 py-2 text-xs leading-relaxed text-[var(--text-primary)] outline-none focus:ring-2 focus:ring-[#5E6AD2]/40"
                />
              </div>
            </div>

            {/* Modal Footer */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-5 py-3.5">
              <span className="font-mono text-[11px] text-[var(--text-muted)]">Esc</span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={savingDraft}
                  onClick={() => {
                    setEditingItem(null);
                    setModalError(null);
                  }}
                  className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
                >
                  {locale === "tr" ? "İptal" : "Cancel"}
                </button>
                <button
                  type="button"
                  disabled={savingDraft}
                  onClick={() => void handleSaveDraft(false)}
                  className="btn-tactile btn-linear-primary px-4 py-2 text-xs"
                >
                  <Save className="h-3.5 w-3.5" />
                  {locale === "tr" ? "Değişiklikleri Kaydet" : "Save Changes"}
                </button>
                <button
                  type="button"
                  disabled={savingDraft}
                  onClick={() => void handleSaveDraft(true)}
                  className="btn-tactile btn-brilliant px-4 py-2 text-xs"
                >
                  <Check className="h-3.5 w-3.5" />
                  {locale === "tr" ? "Kaydet & Yayınla" : "Save & Publish"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
