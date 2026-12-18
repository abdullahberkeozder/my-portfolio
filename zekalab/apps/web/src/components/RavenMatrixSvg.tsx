import React from "react";
import { Sparkles } from "lucide-react";

interface RavenCell {
  shape: "arrow" | "circle" | "square" | "triangle";
  rot?: number;
  dots?: number;
  color?: string;
}

interface RavenMatrixSpec {
  type: "raven_3x3";
  rule: string;
  rows: Array<[RavenCell, RavenCell, RavenCell | null]>;
}

function renderCellSvg(cell: RavenCell | null, compact = false) {
  if (!cell) {
    return (
      <div className="flex h-full w-full items-center justify-center rounded-xl border-2 border-dashed border-[#29CC57] bg-[#29CC57]/10 font-mono font-extrabold text-[#1B8F3C] dark:text-[#29CC57]">
        <span className={compact ? "text-xl" : "text-3xl"}>?</span>
      </div>
    );
  }

  const fill = cell.color ?? "#1D4ED8";
  const svgSize = compact ? "h-8 w-8" : "h-12 w-12";

  return (
    <div className="flex h-full w-full flex-col items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-1.5 shadow-[0_2px_0_rgba(0,0,0,0.05)] dark:shadow-none">
      <svg viewBox="0 0 64 64" className={svgSize}>
        {cell.shape === "arrow" && (
          <g transform={`rotate(${cell.rot ?? 0} 32 32)`}>
            <line x1="32" y1="50" x2="32" y2="16" stroke={fill} strokeWidth="5.5" strokeLinecap="round" />
            <polyline
              points="19,28 32,14 45,28"
              fill="none"
              stroke={fill}
              strokeWidth="5.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        )}
        {cell.shape === "circle" && <circle cx="32" cy="32" r="19" fill={fill} />}
        {cell.shape === "square" && <rect x="14" y="14" width="36" height="36" rx="6" fill={fill} />}
        {cell.shape === "triangle" && <polygon points="32,11 53,51 11,51" fill={fill} />}
      </svg>
      {typeof cell.dots === "number" && (
        <div className="mt-1 flex gap-1">
          {Array.from({ length: cell.dots }).map((_, idx) => (
            <span key={idx} className="h-1.5 w-1.5 rounded-full bg-amber-500 shadow-xs" />
          ))}
        </div>
      )}
    </div>
  );
}

export const RavenMatrixSvg: React.FC<{ spec: Record<string, unknown>; compact?: boolean }> = ({
  spec,
  compact = false,
}) => {
  if (spec.type !== "raven_3x3" || !Array.isArray(spec.rows)) return null;
  const matrix = spec as unknown as RavenMatrixSpec;

  return (
    <div
      className={`${
        compact ? "p-3" : "my-5 p-5"
      } rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] bg-editorial-grid`}
    >
      <div className="mb-3 flex items-center justify-between text-[11px] font-semibold text-[var(--text-muted)]">
        <span className="inline-flex items-center gap-1.5 font-mono uppercase tracking-wider">
          <Sparkles className="h-3.5 w-3.5 text-[#1D4ED8] dark:text-blue-400" />
          Raven 3×3
        </span>
        <span className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono">
          {matrix.rule}
        </span>
      </div>
      <div className={`mx-auto grid ${compact ? "max-w-[216px] gap-2" : "max-w-[312px] gap-2.5"} grid-cols-3`}>
        {matrix.rows.flatMap((row, rIdx) =>
          row.map((cell, cIdx) => (
            <div key={`${rIdx}-${cIdx}`} className="aspect-square">
              {renderCellSvg(cell, compact)}
            </div>
          ))
        )}
      </div>
    </div>
  );
};
