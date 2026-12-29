import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Lock } from "lucide-react";
import type {
  AgentTraceStep,
  CognitiveCategory,
  Locale,
  UserRole,
} from "@zekalab/shared";
import {
  api,
  ApiError,
  type AgentRunRecord,
  type ReviewQueueItem,
} from "../lib/api";
import { UI_TEXT } from "../lib/i18n";
import { useToast } from "../components/ToastProvider";
import { TelemetryMetricCell } from "../components/molecules/TelemetryMetricCell";
import {
  AgentRunsTable,
  CalibrationAuditPanel,
  DraftEditorDialog,
  GeneratorCommandBar,
  HitlReviewQueue,
  LangGraphPipelineVisualizer,
  LatencyWaterfallPanel,
  TraceInspectorDrawer,
  type EditableDraft,
  type TraceInspectorSubject,
} from "../components/organisms";
import { StudioWorkspaceTemplate } from "../components/templates";

type GeneratePuzzleResult = Awaited<ReturnType<typeof api.generatePuzzle>>;

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.round(value)));
}

function fromGenerateResult(res: GeneratePuzzleResult): TraceInspectorSubject {
  return {
    workflowRunId: res.workflowRunId,
    questionId: res.questionId,
    blindPayloadHash: res.blindPayloadHash ?? null,
    traceSteps: res.traceSteps,
    draftAttempts: res.draftAttempts ?? [],
    n8nStatus: res.n8nRouting?.status ?? null,
    n8nExecutionId: res.n8nRouting?.executionId ?? null,
    n8nResumeUrl: res.n8nRouting?.resumeUrl ?? null,
    n8nDispatchedAt: res.n8nRouting?.dispatchedAt ?? null,
    n8nLastError: res.n8nRouting?.lastError ?? null,
    decisionSource: null,
    checkpointThreadId: res.checkpoint?.threadId ?? res.workflowRunId,
    checkpointStatus: res.checkpoint?.status ?? null,
  };
}

function fromReviewItem(item: ReviewQueueItem): TraceInspectorSubject {
  return {
    workflowRunId: item.workflow_run_id ?? null,
    questionId: item.question_id,
    blindPayloadHash: item.blind_payload_hash ?? null,
    traceSteps: item.trace_steps,
    draftAttempts: item.draft_attempts ?? [],
    n8nStatus: item.n8n_status ?? null,
    n8nExecutionId: item.n8n_execution_id ?? null,
    n8nResumeUrl: item.n8n_resume_url ?? null,
    n8nDispatchedAt: item.n8n_dispatched_at ?? null,
    n8nLastError: item.n8n_last_error ?? null,
    decisionSource: item.decision_source ?? null,
    checkpointThreadId: item.checkpoint_thread_id ?? null,
    checkpointStatus: item.checkpoint_status ?? null,
  };
}

function fromAgentRun(run: AgentRunRecord): TraceInspectorSubject {
  return {
    workflowRunId: run.workflow_run_id,
    questionId: null,
    blindPayloadHash: run.blind_payload_hash ?? null,
    traceSteps: run.trace_steps,
    draftAttempts: run.draft_attempts ?? [],
    n8nStatus: run.n8n_status ?? null,
    n8nExecutionId: run.n8n_execution_id ?? null,
    n8nResumeUrl: run.n8n_resume_url ?? null,
    n8nDispatchedAt: run.n8n_dispatched_at ?? null,
    n8nLastError: run.n8n_last_error ?? null,
    decisionSource: run.decision_source ?? null,
    checkpointThreadId: run.checkpoint_thread_id ?? null,
    checkpointStatus: run.checkpoint_status ?? null,
  };
}

function toEditableDraft(item: ReviewQueueItem): EditableDraft {
  const optionsTr: [string, string, string, string] = [
    item.options_tr[0] ?? "",
    item.options_tr[1] ?? "",
    item.options_tr[2] ?? "",
    item.options_tr[3] ?? "",
  ];
  const optionsEn: [string, string, string, string] = [
    item.options_en[0] ?? "",
    item.options_en[1] ?? "",
    item.options_en[2] ?? "",
    item.options_en[3] ?? "",
  ];
  return {
    questionId: item.question_id,
    category: item.category,
    difficultyRating: item.difficulty_rating,
    promptTr: item.prompt_tr,
    promptEn: item.prompt_en,
    optionsTr,
    optionsEn,
    correctOptionIndex: item.correct_option_index,
    explanationTr: item.explanation_tr,
    explanationEn: item.explanation_en,
  };
}

function conflictMessage(locale: Locale): string {
  return locale === "tr"
    ? "Çakışma (409): Bu taslak başka bir oturum veya iş akışı tarafından güncellendi. Kuyruk yenilendi."
    : "Conflict (409): This draft was already updated by another session or workflow. Queue refreshed.";
}

export const StudioView: React.FC<{ role: UserRole; locale: Locale }> = ({
  role,
  locale,
}) => {
  const t = UI_TEXT[locale];
  const qc = useQueryClient();
  const { toast } = useToast();
  const canAccess = role === "editor" || role === "admin";

  const [category, setCategory] = useState<CognitiveCategory>("logic");
  const [difficulty, setDifficulty] = useState<number>(1400);
  const [simulateRetry, setSimulateRetry] = useState<boolean>(true);
  const [interactiveMode, setInteractiveMode] = useState<boolean>(false);
  const [generating, setGenerating] = useState<boolean>(false);
  const [activePhaseLabel, setActivePhaseLabel] = useState<string | null>(null);
  const [busyQuestionId, setBusyQuestionId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [activeSubject, setActiveSubject] =
    useState<TraceInspectorSubject | null>(null);
  const [nodeFilter, setNodeFilter] = useState<AgentTraceStep["node"] | null>(
    null
  );
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [editingItem, setEditingItem] = useState<EditableDraft | null>(null);
  const [savingDraft, setSavingDraft] = useState<boolean>(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [runningCalibration, setRunningCalibration] = useState<boolean>(false);

  const reviewQuery = useQuery({
    queryKey: ["review-queue", role],
    queryFn: () => api.getReviewQueue(role),
    enabled: canAccess,
  });

  const runsQuery = useQuery({
    queryKey: ["agent-runs", role],
    queryFn: () => api.getAgentRuns(role),
    enabled: canAccess,
  });

  const calibrationQuery = useQuery({
    queryKey: ["calibration-audit", role],
    queryFn: () => api.getCalibrationAudit(role),
    enabled: canAccess,
  });

  if (!canAccess) {
    return (
      <div className="mx-auto max-w-[640px] py-12">
        <div className="surface-card space-y-2 p-8 text-center">
          <Lock
            className="mx-auto h-6 w-6 text-[var(--text-muted)]"
            aria-hidden="true"
          />
          <h2 className="text-lg font-bold tracking-tight text-[var(--text-primary)]">
            {t.studioTitle}
          </h2>
          <p className="text-sm text-[var(--text-secondary)]">
            {t.editorRequired}
          </p>
        </div>
      </div>
    );
  }

  const queueItems = reviewQuery.data?.items ?? [];
  const runs = runsQuery.data?.runs ?? [];
  const calibrationItems = calibrationQuery.data?.items ?? [];
  const calibrationHistory = calibrationQuery.data?.history ?? [];
  const calibrationSummary = calibrationQuery.data?.summary ?? {
    totalPublished: 0,
    eligibleCount: 0,
    driftedCount: 0,
    avgAbsDrift: 0,
  };
  const summary = runsQuery.data?.summary ?? {
    totalRuns: 0,
    validRuns: 0,
    validityRatePct: 0,
    selfHealedCount: 0,
  };

  const handleRunCalibration = async (dryRun: boolean) => {
    setRunningCalibration(true);
    setActionError(null);
    try {
      const res = await api.runItemCalibration(role, { minAttempts: 5, minDelta: 15, dryRun });
      await qc.invalidateQueries({ queryKey: ["calibration-audit"] });
      toast({
        tone: "success",
        message:
          locale === "tr"
            ? dryRun
              ? `Dry-run tamamlandı: ${res.calibratedCount} soru kalibrasyona uygun.`
              : `Kalibrasyon uygulandı: ${res.calibratedCount} soru güncellendi.`
            : dryRun
              ? `Dry-run complete: ${res.calibratedCount} items eligible for recalibration.`
              : `Calibration applied: ${res.calibratedCount} items updated.`,
      });
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : locale === "tr"
            ? "Kalibrasyon başarısız oldu."
            : "Calibration failed.";
      setActionError(message);
      toast({ tone: "error", message });
    } finally {
      setRunningCalibration(false);
    }
  };

  const reconcileConflict = async (target: "action" | "modal") => {
    await qc.invalidateQueries({ queryKey: ["review-queue"] });
    await qc.invalidateQueries({ queryKey: ["agent-runs"] });
    const message = conflictMessage(locale);
    if (target === "modal") {
      setModalError(message);
    } else {
      setActionError(message);
    }
    toast({ tone: "error", message });
  };

  const handleGenerate = async () => {
    const targetDifficulty = clamp(difficulty, 900, 2000);
    setDifficulty(targetDifficulty);
    setGenerating(true);
    setActivePhaseLabel(locale === "tr" ? "Akış başlatılıyor" : "Starting stream");
    setActionError(null);

    try {
      const res = await api.generatePuzzleStream(
        role,
        {
          category,
          targetDifficulty,
          simulateRetry,
          interactiveMode,
        },
        {
          onStart: (meta) => {
            setActiveSubject({
              workflowRunId: meta.workflowRunId,
              questionId: null,
              blindPayloadHash: null,
              traceSteps: [],
              draftAttempts: [],
            });
            setNodeFilter(null);
          },
          onStep: (step) => {
            setActivePhaseLabel(`${step.node} (#${step.attempt})`);
            setActiveSubject((prev) =>
              prev
                ? { ...prev, traceSteps: [...prev.traceSteps, step] }
                : { workflowRunId: null, traceSteps: [step], draftAttempts: [] }
            );
          },
        }
      );
      setActiveSubject(fromGenerateResult(res));
      setNodeFilter(null);
      await qc.invalidateQueries({ queryKey: ["review-queue"] });
      await qc.invalidateQueries({ queryKey: ["agent-runs"] });
      toast({
        tone: res.isValid ? "success" : "info",
        message:
          locale === "tr"
            ? res.isValid
              ? "Taslak doğrulandı ve HITL kuyruğuna eklendi."
              : "Çalıştırma tamamlandı; doğrulama başarısız."
            : res.isValid
              ? "Draft verified and queued for HITL review."
              : "Run completed; verification did not pass.",
      });
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : locale === "tr"
            ? "Soru üretimi başarısız oldu."
            : "Puzzle generation failed.";
      setActionError(message);
      toast({ tone: "error", message });
    } finally {
      setGenerating(false);
      setActivePhaseLabel(null);
    }
  };

  const handleDecision = async (
    questionId: string,
    action: "publish" | "reject"
  ) => {
    setBusyQuestionId(questionId);
    setActionError(null);

    try {
      if (action === "publish") {
        await api.publishQuestion(role, questionId);
      } else {
        await api.rejectQuestion(role, questionId);
      }
      await qc.invalidateQueries({ queryKey: ["review-queue"] });
      await qc.invalidateQueries({ queryKey: ["agent-runs"] });
      toast({
        tone: action === "publish" ? "success" : "info",
        message:
          locale === "tr"
            ? action === "publish"
              ? "Soru onaylandı ve yayınlandı."
              : "Taslak reddedildi."
            : action === "publish"
              ? "Question approved and published."
              : "Draft rejected.",
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        await reconcileConflict("action");
      } else {
        const message =
          err instanceof Error
            ? err.message
            : locale === "tr"
              ? "İşlem başarısız oldu."
              : "Action failed.";
        setActionError(message);
        toast({ tone: "error", message });
      }
    } finally {
      setBusyQuestionId(null);
    }
  };

  const handleRetryN8n = async (questionId: string) => {
    setBusyQuestionId(questionId);
    setActionError(null);

    try {
      const res = await api.retryN8nDispatch(role, questionId);
      setActiveSubject((prev) =>
        prev && prev.questionId === questionId
          ? {
              ...prev,
              n8nStatus: res.n8nRouting.status,
              n8nExecutionId: res.n8nRouting.executionId ?? null,
              n8nResumeUrl: res.n8nRouting.resumeUrl ?? null,
              n8nDispatchedAt: res.n8nRouting.dispatchedAt ?? null,
              n8nLastError: res.n8nRouting.lastError ?? null,
            }
          : prev
      );
      await qc.invalidateQueries({ queryKey: ["review-queue"] });
      await qc.invalidateQueries({ queryKey: ["agent-runs"] });
      toast({
        tone: "success",
        message:
          locale === "tr"
            ? "n8n webhook dağıtımı yeniden denendi."
            : "n8n webhook dispatch retried.",
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        await reconcileConflict("action");
      } else {
        const message =
          err instanceof Error
            ? err.message
            : locale === "tr"
              ? "n8n yeniden gönderimi başarısız oldu."
              : "n8n retry failed.";
        setActionError(message);
        toast({ tone: "error", message });
      }
    } finally {
      setBusyQuestionId(null);
    }
  };

  const handleSimulateN8nApproval = async (questionId: string) => {
    setBusyQuestionId(questionId);
    setActionError(null);

    try {
      const res = await api.submitN8nDecision(role, questionId, {
        decision: "approve",
        editorNote: "Simulated via Studio UI",
      });
      setActiveSubject((prev) =>
        prev && prev.questionId === questionId
          ? {
              ...prev,
              n8nStatus: res.n8nStatus,
              decisionSource: res.decisionSource,
            }
          : prev
      );
      await qc.invalidateQueries({ queryKey: ["review-queue"] });
      await qc.invalidateQueries({ queryKey: ["agent-runs"] });
      toast({
        tone: "success",
        message:
          locale === "tr"
            ? "n8n onayı simüle edildi ve uygulandı."
            : "n8n approval simulated and applied.",
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        await reconcileConflict("action");
      } else {
        const message =
          err instanceof Error
            ? err.message
            : locale === "tr"
              ? "n8n onay simülasyonu başarısız oldu."
              : "n8n approval simulation failed.";
        setActionError(message);
        toast({ tone: "error", message });
      }
    } finally {
      setBusyQuestionId(null);
    }
  };

  const handleSaveDraft = async (andPublish: boolean) => {
    if (!editingItem) return;

    const promptTr = editingItem.promptTr.trim();
    const promptEn = editingItem.promptEn.trim();
    const optionsTr = editingItem.optionsTr.map((o) => o.trim()) as [
      string,
      string,
      string,
      string,
    ];
    const optionsEn = editingItem.optionsEn.map((o) => o.trim()) as [
      string,
      string,
      string,
      string,
    ];
    const explanationTr = editingItem.explanationTr.trim();
    const explanationEn = editingItem.explanationEn.trim();

    if (
      !promptTr ||
      !promptEn ||
      optionsTr.some((o) => !o) ||
      optionsEn.some((o) => !o) ||
      !explanationTr ||
      !explanationEn
    ) {
      setModalError(
        locale === "tr"
          ? "Lütfen TR ve EN soru metnini, tüm 4 şıkkı ve açıklamaları eksiksiz doldurun."
          : "Please fill out both TR and EN prompts, all 4 options, and explanations."
      );
      return;
    }

    const difficultyRating = clamp(editingItem.difficultyRating, 800, 2200);
    setSavingDraft(true);
    setModalError(null);

    try {
      await api.updateDraftQuestion(role, editingItem.questionId, {
        difficultyRating,
        promptTr,
        promptEn,
        optionsTr,
        optionsEn,
        correctOptionIndex: editingItem.correctOptionIndex,
        explanationTr,
        explanationEn,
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
              ? "Taslak kaydedildi ve yayınlandı."
              : "Taslak güncellendi."
            : andPublish
              ? "Draft saved and published."
              : "Draft updated.",
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        await reconcileConflict("modal");
      } else {
        const message =
          err instanceof Error
            ? err.message
            : locale === "tr"
              ? "Taslak kaydedilemedi."
              : "Failed to save draft.";
        setModalError(message);
        toast({ tone: "error", message });
      }
    } finally {
      setSavingDraft(false);
    }
  };

  return (
    <StudioWorkspaceTemplate
      title={t.studioTitle}
      subtitle={t.studioSub}
      telemetry={
        <>
          <TelemetryMetricCell
            label={locale === "tr" ? "Doğrulama Oranı" : "Validity Rate"}
            value={`${summary.validityRatePct}%`}
            accent
          />
          <TelemetryMetricCell
            label={locale === "tr" ? "Self-Heal" : "Self-Healed"}
            value={summary.selfHealedCount}
          />
          <TelemetryMetricCell
            label={locale === "tr" ? "Toplam Çalışma" : "Total Runs"}
            value={summary.totalRuns}
          />
          <TelemetryMetricCell
            label={locale === "tr" ? "Bekleyen HITL" : "Pending HITL"}
            value={queueItems.length}
          />
        </>
      }
      alert={
        actionError ? (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300"
          >
            <span>{actionError}</span>
            <button
              type="button"
              onClick={() => setActionError(null)}
              className="shrink-0 text-[11px] font-semibold underline-offset-2 hover:underline"
            >
              {locale === "tr" ? "Kapat" : "Dismiss"}
            </button>
          </div>
        ) : undefined
      }
      pipelinePanel={
        <>
          <GeneratorCommandBar
            category={category}
            onCategoryChange={setCategory}
            difficulty={difficulty}
            onDifficultyChange={setDifficulty}
            simulateRetry={simulateRetry}
            onSimulateRetryChange={setSimulateRetry}
            interactiveMode={interactiveMode}
            onInteractiveModeChange={setInteractiveMode}
            generating={generating}
            activePhaseLabel={activePhaseLabel}
            onGenerate={handleGenerate}
            locale={locale}
          />
          <LangGraphPipelineVisualizer
            traceSteps={activeSubject?.traceSteps ?? null}
            selectedRunId={activeSubject?.workflowRunId ?? null}
            nodeFilter={nodeFilter}
            onSelectNode={(nodeId) =>
              setNodeFilter((prev) => (prev === nodeId ? null : nodeId))
            }
            onClearFilter={() => setNodeFilter(null)}
            onOpenInspector={() => setDrawerOpen(true)}
            locale={locale}
          />
          <LatencyWaterfallPanel
            traceSteps={activeSubject?.traceSteps ?? null}
            nodeFilter={nodeFilter}
            onInspectProof={() => setDrawerOpen(true)}
            locale={locale}
          />
        </>
      }
      reviewQueue={
        <HitlReviewQueue
          items={queueItems}
          busyQuestionId={busyQuestionId}
          locale={locale}
          onEdit={(item) => {
            setModalError(null);
            setEditingItem(toEditableDraft(item));
          }}
          onPublish={(questionId) => handleDecision(questionId, "publish")}
          onReject={(questionId) => handleDecision(questionId, "reject")}
          onInspectProof={(item) => {
            setActiveSubject(fromReviewItem(item));
            setNodeFilter(null);
            setDrawerOpen(true);
          }}
          onRetryN8n={handleRetryN8n}
          onSimulateN8nApproval={handleSimulateN8nApproval}
        />
      }
      runsTable={
        <AgentRunsTable
          runs={runs}
          selectedRunId={activeSubject?.workflowRunId ?? null}
          onSelectRun={(run) => {
            setActiveSubject(fromAgentRun(run));
            setNodeFilter(null);
          }}
          onInspectRun={(run) => {
            setActiveSubject(fromAgentRun(run));
            setNodeFilter(null);
            setDrawerOpen(true);
          }}
          locale={locale}
        />
      }
      calibrationPanel={
        <CalibrationAuditPanel
          items={calibrationItems}
          history={calibrationHistory}
          summary={calibrationSummary}
          running={runningCalibration}
          locale={locale}
          onRunCalibration={handleRunCalibration}
        />
      }
      drawer={
        <TraceInspectorDrawer
          open={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          subject={activeSubject}
          locale={locale}
          busy={Boolean(
            activeSubject?.questionId &&
              busyQuestionId === activeSubject.questionId
          )}
          onRetryN8n={handleRetryN8n}
          onSimulateN8nApproval={handleSimulateN8nApproval}
        />
      }
      dialog={
        <DraftEditorDialog
          draft={editingItem}
          locale={locale}
          saving={savingDraft}
          error={modalError}
          onChange={setEditingItem}
          onClose={() => {
            if (!savingDraft) {
              setEditingItem(null);
              setModalError(null);
            }
          }}
          onSave={handleSaveDraft}
        />
      }
    />
  );
};
