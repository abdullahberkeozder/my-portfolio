import React from "react";
import Switch from "@mui/material/Switch";

export interface ZekaSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  accent?: "indigo" | "amber" | "emerald";
  disabled?: boolean;
}

export const ZekaSwitch: React.FC<ZekaSwitchProps> = ({
  checked,
  onChange,
  label,
  accent = "indigo",
  disabled = false,
}) => {
  const checkedColor =
    accent === "amber" ? "#F59E0B" : accent === "emerald" ? "#16A34A" : "#5E6AD2";

  return (
    <label className="inline-flex h-9 cursor-pointer select-none items-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-[11px] font-medium text-[var(--text-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]">
      <Switch
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        inputProps={{ role: "switch", "aria-checked": checked, "aria-label": label }}
        sx={{
          "& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track": {
            backgroundColor: checkedColor,
          },
        }}
      />
      <span>{label}</span>
    </label>
  );
};
