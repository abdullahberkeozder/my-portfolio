import React from "react";
import type { DraftRepairDiffItem } from "@zekalab/shared";

/**
 * Adapted from langfuse/DiffViewer & flohoeller/affectui change-summary:
 * flat single-level diff row showing Attempt N-1 -> Attempt N self-healing repair.
 */
export const RepairDiffRow: React.FC<{ diff: DraftRepairDiffItem }> = ({ diff }) => (
  <div className="border-b border-[var(--border-hairline)] py-2.5 last:border-b-0">
    <div className="mb-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
      {diff.field}
    </div>
    <div className="space-y-1 font-mono text-[11px] leading-relaxed">
      <div className="rounded-md bg-rose-500/8 px-2.5 py-1 text-rose-700 line-through decoration-rose-400/70 dark:text-rose-300">
        − {diff.before}
      </div>
      <div className="rounded-md bg-emerald-500/8 px-2.5 py-1 text-emerald-800 dark:text-emerald-300">
        + {diff.after}
      </div>
    </div>
  </div>
);
