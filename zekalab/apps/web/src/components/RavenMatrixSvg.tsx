import React from "react";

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

function renderCellSvg(cell: RavenCell | null) {
  if (!cell) {
    return (
      <div className="flex h-full w-full items-center justify-center rounded-lg border-2 border-dashed border-blue-400 bg-blue-50/70 font-mono text-2xl font-bold text-blue-600 dark:border-blue-500 dark:bg-blue-950/40 dark:text-blue-300">
        ?
      </div>
    );
  }

  const fill = cell.color ?? "#1D4ED8";

  return (
    <div className="flex h-full w-full flex-col items-center justify-center rounded-lg border border-[#E4E8EE] bg-white p-2 dark:border-[#27323F] dark:bg-[#0F1419]">
      <svg viewBox="0 0 64 64" className="h-12 w-12">
        {cell.shape === "arrow" && (
          <g transform={`rotate(${cell.rot ?? 0} 32 32)`}>
            <line x1="32" y1="50" x2="32" y2="16" stroke={fill} strokeWidth="5" strokeLinecap="round" />
            <polyline
              points="20,28 32,14 44,28"
              fill="none"
              stroke={fill}
              strokeWidth="5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        )}
        {cell.shape === "circle" && <circle cx="32" cy="32" r="18" fill={fill} />}
        {cell.shape === "square" && <rect x="15" y="15" width="34" height="34" rx="4" fill={fill} />}
        {cell.shape === "triangle" && <polygon points="32,12 52,50 12,50" fill={fill} />}
      </svg>
      {typeof cell.dots === "number" && (
        <div className="mt-1 flex gap-1">
          {Array.from({ length: cell.dots }).map((_, idx) => (
            <span key={idx} className="h-1.5 w-1.5 rounded-full bg-amber-500" />
          ))}
        </div>
      )}
    </div>
  );
}

export const RavenMatrixSvg: React.FC<{ spec: Record<string, unknown> }> = ({ spec }) => {
  if (spec.type !== "raven_3x3" || !Array.isArray(spec.rows)) return null;
  const matrix = spec as unknown as RavenMatrixSpec;

  return (
    <div className="my-4 rounded-xl border border-[#E4E8EE] bg-[#F8F9FA] p-4 dark:border-[#27323F] dark:bg-[#141B22]">
      <div className="mb-2 flex items-center justify-between text-xs text-[#5B6472] dark:text-[#9CA3AF]">
        <span className="font-mono uppercase tracking-wider">Raven 3×3 Visual Matrix</span>
        <span className="font-mono">{matrix.rule}</span>
      </div>
      <div className="mx-auto grid max-w-[300px] grid-cols-3 gap-2">
        {matrix.rows.flatMap((row, rIdx) =>
          row.map((cell, cIdx) => (
            <div key={`${rIdx}-${cIdx}`} className="aspect-square">
              {renderCellSvg(cell)}
            </div>
          ))
        )}
      </div>
    </div>
  );
};
