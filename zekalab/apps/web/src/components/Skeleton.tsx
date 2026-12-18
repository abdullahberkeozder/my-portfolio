import React from "react";

export const SkeletonBlock: React.FC<{ className?: string }> = ({ className = "" }) => (
  <div
    aria-hidden="true"
    className={`skeleton-shimmer rounded-xl border border-[var(--border-hairline)] ${className}`}
  />
);
