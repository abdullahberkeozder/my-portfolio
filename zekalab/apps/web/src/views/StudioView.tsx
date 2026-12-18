import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bot, Check, Cpu, RefreshCw, ShieldCheck, X } from "lucide-react";
import type { AgentTraceStep, CognitiveCategory, Locale, UserRole } from "@zekalab/shared";
import { api } from "../lib/api";
import { CATEGORY_META, UI_TEXT } from "../lib/i18n";

export const StudioView: React.FC<{ role: UserRole; locale: Locale }> = ({ role, locale }) => {
  const t = UI_TEXT[locale];
  const qc = useQueryClient();
  const [category, setCategory] = useState<CognitiveCategory>("logic");
  const [difficulty, setDifficulty] = useState(1400);
  const [simulateRetry, setSimulateRetry] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [latestTrace, setLatestTrace] = useState<AgentTraceStep[] | null>(null);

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

  if (!canAccess) {
    return (
      <div className="mx-auto max-w-[640px] rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
        {t.editorRequired}
      </div>
    );
  }

  const handleGenerate = async () => {
    setGenerating(true);
    try {
      const res = await api.generatePuzzle(role, {
        category,
        targetDifficulty: difficulty,
        simulateRetry,
      });
      setLatestTrace(res.traceSteps);
      await qc.invalidateQueries({ queryKey: ["review-queue"] });
      await qc.invalidateQueries({ queryKey: ["agent-runs"] });
    } finally {
      setGenerating(false);
    }
  };

  const handleDecision = async (questionId: string, action: "publish" | "reject") => {
    if (action === "publish") await api.publishQuestion(role, questionId);
    else await api.rejectQuestion(role, questionId);
    await qc.invalidateQueries({ queryKey: ["review-queue"] });
    await qc.invalidateQueries({ queryKey: ["agent-runs"] });
  };

  const summary = runsQuery.data?.summary;

  return (
    <div className="mx-auto max-w-[1100px] space-y-6">
      {/* Studio Header & Generator Trigger */}
      <div className="rounded-2xl border border-[#E4E8EE] bg-white p-6 shadow-sm dark:border-[#27323F] dark:bg-[#182028]">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-2 text-2xl font-bold">
              <Bot className="h-6 w-6 text-[#1D4ED8]" />
              {t.studioTitle}
            </h2>
            <p className="mt-1 text-xs text-[#5B6472] dark:text-[#9CA3AF]">{t.studioSub}</p>
          </div>
          {summary && (
            <div className="flex gap-3 text-xs">
              <div className="rounded-lg border border-[#E4E8EE] bg-[#F8F9FA] px-3 py-2 dark:border-[#27323F] dark:bg-[#0F1419]">
                <div className="text-[#5B6472]">Validity</div>
                <div className="tabular-nums text-base font-bold text-emerald-600">
                  {summary.validityRatePct}%
                </div>
              </div>
              <div className="rounded-lg border border-[#E4E8EE] bg-[#F8F9FA] px-3 py-2 dark:border-[#27323F] dark:bg-[#0F1419]">
                <div className="text-[#5B6472]">Self-Healed</div>
                <div className="tabular-nums text-base font-bold text-amber-600">
                  {summary.selfHealedCount}
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as CognitiveCategory)}
            className="rounded-lg border border-[#E4E8EE] bg-[#F8F9FA] px-3 py-2 text-sm dark:border-[#27323F] dark:bg-[#0F1419]"
          >
            {(["logic", "numeric", "verbal", "spatial"] as const).map((c) => (
              <option key={c} value={c}>
                {CATEGORY_META[c][locale]}
              </option>
            ))}
          </select>

          <input
            type="number"
            min={900}
            max={2000}
            step={50}
            value={difficulty}
            onChange={(e) => setDifficulty(Number(e.target.value))}
            className="tabular-nums w-28 rounded-lg border border-[#E4E8EE] bg-[#F8F9FA] px-3 py-2 text-sm dark:border-[#27323F] dark:bg-[#0F1419]"
          />

          <label className="flex items-center gap-2 text-xs text-[#5B6472] dark:text-[#9CA3AF]">
            <input
              type="checkbox"
              checked={simulateRetry}
              onChange={(e) => setSimulateRetry(e.target.checked)}
            />
            {t.simulateRetry}
          </label>

          <button
            onClick={handleGenerate}
            disabled={generating}
            className="ml-auto inline-flex items-center gap-2 rounded-xl bg-[#1D4ED8] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${generating ? "animate-spin" : ""}`} />
            {t.generateBtn}
          </button>
        </div>

        {/* AgentPrism-Style Visual Execution Trace Timeline */}
        {latestTrace && (
          <div className="mt-6 rounded-xl border border-[#E4E8EE] bg-[#F8F9FA] p-4 dark:border-[#27323F] dark:bg-[#0F1419]">
            <div className="mb-3 flex items-center gap-2 font-mono text-xs font-semibold uppercase text-[#5B6472]">
              <Cpu className="h-4 w-4 text-[#1D4ED8]" />
              LangGraph StateGraph Execution Trace
            </div>
            <div className="space-y-2">
              {latestTrace.map((step, i) => (
                <div
                  key={i}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E4E8EE] bg-white px-3.5 py-2 text-xs dark:border-[#27323F] dark:bg-[#182028]"
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className={`rounded px-2 py-0.5 font-mono font-semibold ${
                        step.status === "passed"
                          ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                          : step.status === "retry"
                          ? "bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300"
                          : "bg-rose-50 text-rose-700"
                      }`}
                    >
                      {step.node}
                    </span>
                    <span>{step.summary}</span>
                  </div>
                  <span className="tabular-nums text-[#5B6472]">{step.latencyMs}ms</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* HITL ApprovalGate Review Queue */}
      <div className="space-y-3">
        <h3 className="flex items-center gap-2 text-lg font-bold">
          <ShieldCheck className="h-5 w-5 text-emerald-600" />
          {t.reviewQueue} ({queueQuery.data?.items.length ?? 0})
        </h3>

        {(queueQuery.data?.items.length ?? 0) === 0 && (
          <div className="rounded-2xl border border-dashed border-[#CBD5E1] bg-white/70 p-6 text-center text-sm text-[#5B6472] dark:border-[#27323F] dark:bg-[#182028]/50 dark:text-[#9CA3AF]">
            {locale === "tr"
              ? "Onay bekleyen AI taslağı yok. Yukarıdan LangGraph ile yeni bir bilişsel soru üretin."
              : "No pending AI drafts. Click Generate Puzzle via LangGraph above to queue a verified draft."}
          </div>
        )}

        {(queueQuery.data?.items ?? []).map((item) => (
          <div
            key={item.question_id}
            className="rounded-2xl border border-[#E4E8EE] bg-white p-5 shadow-sm dark:border-[#27323F] dark:bg-[#182028]"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className={`rounded px-2.5 py-0.5 text-xs font-semibold ${CATEGORY_META[item.category].bg}`}>
                  {CATEGORY_META[item.category][locale]}
                </span>
                <span className="tabular-nums text-xs text-[#5B6472]">Elo {item.difficulty_rating}</span>
                <span className="tabular-nums rounded bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                  Quality {item.quality_score}/100
                </span>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => void handleDecision(item.question_id, "publish")}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  <Check className="h-3.5 w-3.5" />
                  {t.approvePublish}
                </button>
                <button
                  onClick={() => void handleDecision(item.question_id, "reject")}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-800 dark:text-rose-300"
                >
                  <X className="h-3.5 w-3.5" />
                  {t.rejectDraft}
                </button>
              </div>
            </div>

            <p className="mt-3 text-sm font-medium">
              {locale === "tr" ? item.prompt_tr : item.prompt_en}
            </p>
            <p className="mt-2 font-mono text-xs text-[#5B6472] dark:text-[#9CA3AF]">
              Blind Verifier: {item.verifier_reasoning}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
};
