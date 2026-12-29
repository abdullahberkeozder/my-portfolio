import React from "react";
import { Lock } from "lucide-react";
import { StatusChip } from "../atoms";

export type NodeVisualState = "idle" | "passed" | "retry" | "failed";

export interface GraphNodeCardProps {
  label: string;
  subtitle: string;
  state: NodeVisualState;
  attempts: number;
  retries: number;
  totalMs: number;
  blindKeyStripped?: boolean;
  activeFilter?: boolean;
  disabled?: boolean;
  onClick?: () => void;
}

export const GraphNodeCard: React.FC<GraphNodeCardProps> = ({
  label,
  subtitle,
  state,
  attempts,
  retries,
  totalMs,
  blindKeyStripped = false,
  activeFilter = false,
  disabled = false,
  onClick,
}) => {
  const dotClass =
    state === "passed"
      ? "bg-emerald-500"
      : state === "retry"
        ? "bg-amber-500"
        : state === "failed"
          ? "bg-rose-500"
          : "bg-[var(--text-muted)]/50";

  const borderTone = activeFilter
    ? "border-[#5E6AD2] ring-2 ring-[#5E6AD2]/20"
    : state === "passed"
      ? "border-emerald-300/80 bg-emerald-50/50 dark:border-emerald-500/40 dark:bg-emerald-950/20"
      : state === "retry"
        ? "border-amber-300/80 bg-amber-50/60 dark:border-amber-500/45 dark:bg-amber-950/25"
        : state === "failed"
          ? "border-rose-300/80 bg-rose-50/60 dark:border-rose-500/45 dark:bg-rose-950/25"
          : "border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] hover:border-[var(--border-strong)]";

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`flex min-w-0 flex-1 flex-col rounded-xl border px-3 py-2.5 text-left transition ${borderTone} ${
        disabled ? "cursor-default" : "cursor-pointer"
      }`}
    >
      <div className="flex items-center justify-between gap-1.5">
        <span className="flex min-w-0 items-center gap-1.5 font-mono text-[11px] font-semibold text-[var(--text-primary)]">
          <span className={`h-2 w-2 shrink-0 rounded-full ${dotClass}`} />
          <span className="truncate">{label}</span>
        </span>
        {retries > 0 && <StatusChip tone="amber" mono label={`${retries}×`} sx={{ height: 18 }} />}
      </div>

      <div className="mt-1 flex items-center justify-between gap-2">
        <span className="truncate text-[10px] text-[var(--text-muted)]">{subtitle}</span>
        {attempts > 0 && (
          <span className="tabular-nums shrink-0 text-[10px] font-medium text-[var(--text-secondary)]">
            {totalMs}ms
          </span>
        )}
      </div>

      {blindKeyStripped && (
        <div className="mt-1.5">
          <StatusChip
            tone="indigo"
            mono
            icon={<Lock className="h-2.5 w-2.5" />}
            label="Blind · Key Stripped"
            sx={{ height: 18, fontSize: "0.5625rem" }}
          />
        </div>
      )}
    </button>
  );
};
