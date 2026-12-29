import React from "react";
import type { AgentTraceStep } from "@zekalab/shared";
import { StatusChip, type StatusTone } from "../atoms";

export interface WaterfallStepRowProps {
  step: AgentTraceStep;
  startMs: number;
  endMs: number;
  startPct: number;
  widthPct: number;
  onInspect?: () => void;
}

export const WaterfallStepRow: React.FC<WaterfallStepRowProps> = ({
  step,
  startMs,
  endMs,
  startPct,
  widthPct,
  onInspect,
}) => {
  const tone: StatusTone =
    step.status === "passed" ? "emerald" : step.status === "retry" ? "amber" : "rose";
  const barColor =
    step.status === "passed"
      ? "bg-emerald-500 dark:bg-emerald-400"
      : step.status === "retry"
        ? "bg-amber-500 dark:bg-amber-400"
        : "bg-rose-500 dark:bg-rose-400";

  return (
    <div
      role={onInspect ? "button" : undefined}
      tabIndex={onInspect ? 0 : undefined}
      onClick={onInspect}
      onKeyDown={(e) => {
        if (onInspect && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          onInspect();
        }
      }}
      className={`grid grid-cols-1 items-center gap-2 px-3 py-2.5 text-xs transition md:grid-cols-[155px_46px_1fr_160px_64px] md:gap-3 ${
        onInspect ? "cursor-pointer hover:bg-[var(--bg-surface-elevated)]/75" : ""
      }`}
    >
      <div className="flex items-center gap-2">
        <StatusChip tone={tone} mono label={step.node} />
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

      <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface-elevated)] ring-1 ring-inset ring-[var(--border-hairline)]">
        <div
          className={`absolute inset-y-0 rounded-full transition-all duration-300 ${barColor}`}
          style={{ left: `${startPct}%`, width: `${Math.max(4, widthPct)}%` }}
          title={`${startMs}ms → ${endMs}ms (${step.latencyMs}ms)`}
        />
      </div>

      <div className="text-right">
        <span className="tabular-nums text-[11px] font-semibold text-[var(--text-primary)]">
          {step.latencyMs}ms
        </span>
      </div>
    </div>
  );
};
