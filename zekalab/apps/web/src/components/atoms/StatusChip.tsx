import React from "react";
import Chip, { type ChipProps } from "@mui/material/Chip";
import { useTheme } from "@mui/material/styles";

export type StatusTone = "neutral" | "emerald" | "amber" | "rose" | "indigo";

export interface StatusChipProps extends Omit<ChipProps, "color"> {
  tone?: StatusTone;
  mono?: boolean;
}

export const StatusChip: React.FC<StatusChipProps> = ({
  tone = "neutral",
  mono = false,
  sx,
  ...rest
}) => {
  const isDark = useTheme().palette.mode === "dark";

  const palette: Record<StatusTone, { bg: string; fg: string; border: string }> = {
    neutral: {
      bg: isDark ? "rgba(255,255,255,0.05)" : "rgba(17,24,39,0.04)",
      fg: isDark ? "#A1A1AA" : "#52525B",
      border: isDark ? "rgba(255,255,255,0.10)" : "rgba(17,24,39,0.10)",
    },
    emerald: {
      bg: isDark ? "rgba(34,197,94,0.14)" : "rgba(22,163,74,0.09)",
      fg: isDark ? "#4ADE80" : "#15803D",
      border: isDark ? "rgba(34,197,94,0.32)" : "rgba(22,163,74,0.28)",
    },
    amber: {
      bg: isDark ? "rgba(245,158,11,0.14)" : "rgba(217,119,6,0.10)",
      fg: isDark ? "#FCD34D" : "#B45309",
      border: isDark ? "rgba(245,158,11,0.32)" : "rgba(217,119,6,0.30)",
    },
    rose: {
      bg: isDark ? "rgba(239,68,68,0.14)" : "rgba(220,38,38,0.08)",
      fg: isDark ? "#FCA5A5" : "#B91C1C",
      border: isDark ? "rgba(239,68,68,0.32)" : "rgba(220,38,38,0.26)",
    },
    indigo: {
      bg: isDark ? "rgba(107,119,232,0.16)" : "rgba(94,106,210,0.10)",
      fg: isDark ? "#A5B4FC" : "#4338CA",
      border: isDark ? "rgba(107,119,232,0.36)" : "rgba(94,106,210,0.30)",
    },
  };

  const c = palette[tone];

  return (
    <Chip
      size="small"
      sx={[
        {
          height: 22,
          borderRadius: "6px",
          bgcolor: c.bg,
          color: c.fg,
          border: `1px solid ${c.border}`,
          fontFamily: mono ? '"JetBrains Mono", ui-monospace, monospace' : undefined,
          fontSize: mono ? "0.625rem" : "0.6875rem",
          fontWeight: 600,
          fontVariantNumeric: "tabular-nums",
          "& .MuiChip-icon": { color: c.fg, ml: "6px", mr: "-2px" },
        },
        ...(Array.isArray(sx) ? sx : sx ? [sx] : []),
      ]}
      {...rest}
    />
  );
};
