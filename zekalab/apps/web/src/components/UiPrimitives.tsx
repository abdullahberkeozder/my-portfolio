import React from "react";
import { getAvatarGradient, getEloTier, getInitials } from "../lib/design";
import type { Locale } from "@zekalab/shared";

export const PlayerAvatar: React.FC<{
  name: string;
  size?: "sm" | "md" | "lg";
  online?: boolean;
}> = ({ name, size = "md", online = false }) => {
  const dims =
    size === "lg" ? "h-14 w-14 text-lg" : size === "sm" ? "h-8 w-8 text-xs" : "h-10 w-10 text-sm";
  const grad = getAvatarGradient(name);

  return (
    <div className="relative inline-flex shrink-0">
      <div
        className={`${dims} flex items-center justify-center rounded-full bg-gradient-to-br ${grad} font-display font-bold text-white shadow-sm ring-2 ring-white dark:ring-[#141517]`}
      >
        {getInitials(name)}
      </div>
      {online && (
        <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-white bg-[#29CC57] dark:border-[#141517]" />
      )}
    </div>
  );
};

export const EloTierBadge: React.FC<{ elo: number; locale: Locale; compact?: boolean }> = ({
  elo,
  locale,
  compact = false,
}) => {
  const tier = getEloTier(elo);
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 font-mono text-[11px] font-bold tracking-tight ${tier.bg}`}
    >
      <span>{tier.shortCode}</span>
      {!compact && <span className="font-sans font-semibold">{locale === "tr" ? tier.labelTr : tier.labelEn}</span>}
    </span>
  );
};

export const ProgressRing: React.FC<{
  percent: number;
  color: string;
  size?: number;
  strokeWidth?: number;
  children?: React.ReactNode;
}> = ({ percent, color, size = 64, strokeWidth = 6, children }) => {
  const clamped = Math.max(0, Math.min(100, percent));
  const r = (size - strokeWidth) / 2;
  const circ = 2 * Math.PI * r;
  const offset = circ - (clamped / 100) * circ;

  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          className="text-black/[0.06] dark:text-white/[0.08]"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={offset}
          className="transition-all duration-700 ease-out"
        />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">{children}</div>
    </div>
  );
};
