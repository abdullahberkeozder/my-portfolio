import React, { useMemo } from "react";
import { Cpu, ShieldCheck } from "lucide-react";
import type { AgentTraceStep, Locale } from "@zekalab/shared";
import { ZekaButton } from "../atoms";
import { WaterfallStepRow } from "../molecules";

export interface LatencyWaterfallPanelProps {
  traceSteps: AgentTraceStep[] | null;
  nodeFilter: AgentTraceStep["node"] | null;
  onInspectProof: () => void;
  locale: Locale;
}

export const LatencyWaterfallPanel: React.FC<LatencyWaterfallPanelProps> = ({
  traceSteps,
  nodeFilter,
  onInspectProof,
  locale,
}) => {
  const { segments, totalMs } = useMemo(() => {
    const list = traceSteps ?? [];
    const total = Math.max(
      list.reduce((acc, s) => acc + Math.max(0, s.latencyMs), 0),
      1
    );
    let cursor = 0;
    const segs = list.map((step, index) => {
      const dur = Math.max(0, step.latencyMs);
      const startMs = cursor;
      const endMs = cursor + dur;
      cursor = endMs;
      return {
        step,
        index,
        startMs,
        endMs,
        startPct: (startMs / total) * 100,
        widthPct: Math.max(4, (dur / total) * 100),
      };
    });
    return { segments: segs, totalMs: total };
  }, [traceSteps]);

  const visibleSegments = nodeFilter
    ? segments.filter((s) => s.step.node === nodeFilter)
    : segments;

  if (!traceSteps || traceSteps.length === 0) {
    return (
      <div className="flex items-center gap-2 px-4 py-3 text-xs text-[var(--text-muted)] sm:px-5">
        <Cpu className="h-3.5 w-3.5" />
        <span>
          {locale === "tr"
            ? "Canlı yürütme izini görmek için yukarıdan yeni soru üretin veya tablodan bir çalıştırma seçin."
            : "Generate a puzzle above or click a run below to inspect its live waterfall execution trace."}
        </span>
      </div>
    );
  }

  return (
    <div className="bg-[var(--bg-surface)] px-4 py-4 sm:px-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-mono text-xs font-semibold tracking-wide text-[var(--text-secondary)]">
          <Cpu className="h-4 w-4 text-[#5E6AD2]" />
          <span lang="en">LANGGRAPH STATEGRAPH EXECUTION TRACE</span>
          <span className="tabular-nums rounded border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-2 py-0.5 text-[10px] normal-case text-[var(--text-muted)]">
            {traceSteps.length} {locale === "tr" ? "adım" : "spans"} · {totalMs}ms
          </span>
        </div>

        <ZekaButton tone="secondary" onClick={onInspectProof} sx={{ fontFamily: '"JetBrains Mono", monospace', fontSize: "0.6875rem" }}>
          <ShieldCheck className="h-3.5 w-3.5 text-[#5E6AD2]" />
          {locale === "tr" ? "Kör Kanıt & Diff" : "Inspect Blind Proof"}
        </ZekaButton>
      </div>

      <div className="overflow-hidden rounded-xl border border-[var(--border-hairline)]">
        <div className="hidden grid-cols-[155px_46px_1fr_160px_64px] items-center gap-3 border-b border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] px-3 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] md:grid">
          <span>Node</span>
          <span>Try</span>
          <span>Summary</span>
          <div className="flex items-center justify-between">
            <span>0ms</span>
            <span>{totalMs}ms</span>
          </div>
          <span className="text-right">Latency</span>
        </div>

        <div className="divide-y divide-[var(--border-hairline)]">
          {visibleSegments.map((seg) => (
            <WaterfallStepRow
              key={`${seg.step.node}-${seg.step.attempt}-${seg.index}`}
              step={seg.step}
              startMs={seg.startMs}
              endMs={seg.endMs}
              startPct={seg.startPct}
              widthPct={seg.widthPct}
              onInspect={onInspectProof}
            />
          ))}
        </div>
      </div>
    </div>
  );
};
