import React from "react";
import { m } from "motion/react";

/**
 * Compact repair delta badge (ΔN edits).
 */
export const DiffStat: React.FC<{ count: number; label?: string }> = ({ count, label }) => {
  if (count <= 0) return null;
  return (
    <span className="tabular-nums inline-flex items-center gap-1 rounded-md border border-amber-300/60 bg-amber-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-800 dark:border-amber-500/35 dark:bg-amber-950/40 dark:text-amber-200">
      <span>Δ{count}</span>
      {label && <span className="font-sans font-medium">{label}</span>}
    </span>
  );
};

/**
 * Subtle pulsing phase indicator for active LangGraph execution.
 */
export const ThinkingPhasePill: React.FC<{ active: boolean; label: string }> = ({
  active,
  label,
}) => {
  if (!active) return null;
  return (
    <m.div
      initial={{ opacity: 0, y: 2 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -2 }}
      className="inline-flex items-center gap-2 rounded-full border border-[#5E6AD2]/30 bg-[#5E6AD2]/10 px-2.5 py-1 font-mono text-[10px] font-semibold text-[#5E6AD2] dark:text-[#A5B4FC]"
      role="status"
      aria-live="polite"
    >
      <m.span
        className="h-2 w-2 rounded-full bg-[#5E6AD2] dark:bg-[#8E98F5]"
        animate={{ opacity: [0.35, 1, 0.35], scale: [0.85, 1.1, 0.85] }}
        transition={{ duration: 1.2, repeat: Infinity, ease: "easeInOut" }}
      />
      <span>{label}</span>
    </m.div>
  );
};
