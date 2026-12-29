import React from "react";

export const TelemetryMetricCell: React.FC<{
  label: string;
  value: string | number;
  accent?: boolean;
}> = ({ label, value, accent = false }) => (
  <div className="px-5 py-4">
    <div className="text-[11px] font-medium text-[var(--text-muted)]">{label}</div>
    <div
      className={`tabular-nums mt-1.5 text-2xl font-bold ${
        accent ? "text-[#16A34A] dark:text-[#22C55E]" : "text-[var(--text-primary)]"
      }`}
    >
      {value}
    </div>
  </div>
);
