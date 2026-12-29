import React from "react";
import { ArrowRight, RefreshCw } from "lucide-react";
import { motion } from "motion/react";
import type { AgentTraceStep, Locale } from "@zekalab/shared";
import { GraphNodeCard, type NodeVisualState } from "../molecules";

type GraphNodeId = AgentTraceStep["node"];

const PIPELINE_NODES: Array<{
  id: GraphNodeId;
  label: string;
  subTr: string;
  subEn: string;
  blindKeyStripped?: boolean;
}> = [
  { id: "generatorNode", label: "generatorNode", subTr: "Taslak üret", subEn: "Synthesize draft" },
  {
    id: "blindSolverNode",
    label: "blindSolverNode",
    subTr: "Kör çözüm",
    subEn: "Zero-key solve",
    blindKeyStripped: true,
  },
  { id: "judgeNode", label: "judgeNode", subTr: "Anahtar kıyas", subEn: "Compare & critique" },
  { id: "calibratorNode", label: "calibratorNode", subTr: "Elo kalibrasyon", subEn: "Elo & rubric" },
  { id: "n8nRouterNode", label: "n8nRouterNode", subTr: "HITL webhook", subEn: "Route to editor" },
];

function getNodeSummary(
  steps: AgentTraceStep[] | null,
  nodeId: GraphNodeId
): { state: NodeVisualState; attempts: number; retries: number; totalMs: number } {
  if (!steps || steps.length === 0) {
    return { state: "idle", attempts: 0, retries: 0, totalMs: 0 };
  }
  const matching = steps.filter((s) => s.node === nodeId);
  if (matching.length === 0) {
    return { state: "idle", attempts: 0, retries: 0, totalMs: 0 };
  }
  const totalMs = matching.reduce((acc, s) => acc + Math.max(0, s.latencyMs), 0);
  const retries = matching.filter((s) => s.status === "retry").length;
  const hasFailed = matching.some((s) => s.status === "failed");
  const lastStatus = matching[matching.length - 1].status;
  const state: NodeVisualState = hasFailed
    ? "failed"
    : lastStatus === "retry"
      ? "retry"
      : retries > 0
        ? "retry"
        : "passed";
  return { state, attempts: matching.length, retries, totalMs };
}

export interface LangGraphPipelineVisualizerProps {
  traceSteps: AgentTraceStep[] | null;
  selectedRunId: string | null;
  nodeFilter: GraphNodeId | null;
  onSelectNode: (nodeId: GraphNodeId) => void;
  onClearFilter: () => void;
  onOpenInspector: () => void;
  locale: Locale;
}

export const LangGraphPipelineVisualizer: React.FC<LangGraphPipelineVisualizerProps> = ({
  traceSteps,
  selectedRunId,
  nodeFilter,
  onSelectNode,
  onClearFilter,
  onOpenInspector,
  locale,
}) => {
  const hasRetryStep = (traceSteps ?? []).some((s) => s.status === "retry");
  const retryCount = (traceSteps ?? []).filter((s) => s.status === "retry").length;
  const rejected = (traceSteps ?? []).some((s) => s.node === "rejectNode" && s.status === "failed");
  const endState: NodeVisualState = !traceSteps
    ? "idle"
    : rejected
      ? "failed"
      : traceSteps.some((s) => s.node === "calibratorNode" && s.status === "passed")
        ? "passed"
        : "idle";

  return (
    <div className="border-b border-[var(--border-hairline)] px-4 py-5 sm:px-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-mono text-[10px] font-semibold tracking-wider text-[var(--text-muted)]">
          <span lang="en">PIPELINE TOPOLOGY</span>
          {selectedRunId && (
            <span className="tabular-nums rounded border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-1.5 py-0.5 text-[10px] normal-case text-[var(--text-secondary)]">
              run: {selectedRunId}
            </span>
          )}
        </div>
        <div className="flex items-center gap-3">
          {nodeFilter && (
            <button
              type="button"
              onClick={onClearFilter}
              className="font-mono text-[10px] font-semibold text-[#5E6AD2] hover:underline dark:text-[#8E98F5]"
            >
              {locale === "tr" ? "Filtreyi temizle" : "Clear filter"} ({nodeFilter})
            </button>
          )}
          {traceSteps && traceSteps.length > 0 && (
            <button
              type="button"
              onClick={onOpenInspector}
              className="font-mono text-[10px] font-semibold text-[#5E6AD2] hover:underline dark:text-[#8E98F5]"
            >
              {locale === "tr" ? "Kör Kanıt & Diff İncele →" : "Inspect Blind Proof & Diff →"}
            </button>
          )}
        </div>
      </div>

      <div className="overflow-x-auto pb-1">
        <div className="min-w-[820px]">
          <div className="flex items-center gap-1.5">
            <div className="flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-2.5 py-1 font-mono text-[10px] font-bold text-[var(--text-secondary)]">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  traceSteps ? "bg-emerald-500" : "bg-[var(--text-muted)]"
                }`}
              />
              START
            </div>

            <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />

            {PIPELINE_NODES.map((node, idx) => {
              const info = getNodeSummary(traceSteps, node.id);
              return (
                <React.Fragment key={node.id}>
                  <GraphNodeCard
                    label={node.label}
                    subtitle={locale === "tr" ? node.subTr : node.subEn}
                    state={info.state}
                    attempts={info.attempts}
                    retries={info.retries}
                    totalMs={info.totalMs}
                    blindKeyStripped={node.blindKeyStripped}
                    activeFilter={nodeFilter === node.id}
                    disabled={!traceSteps}
                    onClick={() => onSelectNode(node.id)}
                  />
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

            <div
              className={`flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10px] font-bold ${
                endState === "passed"
                  ? "border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-950/30 dark:text-emerald-300"
                  : endState === "failed"
                    ? "border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-500/40 dark:bg-rose-950/30 dark:text-rose-300"
                    : "border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] text-[var(--text-secondary)]"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  endState === "passed"
                    ? "bg-emerald-500"
                    : endState === "failed"
                      ? "bg-rose-500"
                      : "bg-[var(--text-muted)]"
                }`}
              />
              {rejected ? "REJECT" : "END"}
            </div>
          </div>

          {/* Retry Feedback Arc: judgeNode -> generatorNode (retry < 3) */}
          <div className="relative mt-1 grid grid-cols-[68px_3fr_2fr_68px] items-start gap-2">
            <div />
            <div className="relative px-[12%]">
              <svg viewBox="0 0 420 30" className="h-7 w-full overflow-visible" aria-hidden="true">
                <motion.path
                  d="M 386 2 L 386 16 Q 386 24 378 24 L 42 24 Q 34 24 34 16 L 34 5"
                  fill="none"
                  stroke={hasRetryStep ? "#F59E0B" : "currentColor"}
                  strokeWidth={hasRetryStep ? "2" : "1.25"}
                  strokeDasharray={hasRetryStep ? "6 3" : "4 4"}
                  initial={false}
                  animate={hasRetryStep ? { strokeDashoffset: [0, -18] } : undefined}
                  transition={
                    hasRetryStep ? { duration: 1.4, repeat: Infinity, ease: "linear" } : undefined
                  }
                  className={hasRetryStep ? "" : "text-[var(--border-strong)]"}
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
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                    hasRetryStep
                      ? "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/50 dark:bg-amber-950/80 dark:text-amber-200"
                      : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-muted)]"
                  }`}
                >
                  <RefreshCw className="h-2.5 w-2.5" />
                  {hasRetryStep ? `retry < 3 · ${retryCount}×` : "retry < 3"}
                </span>
              </div>
            </div>
            <div />
            <div />
          </div>
        </div>
      </div>
    </div>
  );
};
