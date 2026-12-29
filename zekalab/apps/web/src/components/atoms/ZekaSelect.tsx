import React from "react";
import FormControl from "@mui/material/FormControl";
import MenuItem from "@mui/material/MenuItem";
import Select, { type SelectChangeEvent } from "@mui/material/Select";

export interface ZekaSelectOption<T extends string> {
  value: T;
  label: string;
  dotColor?: string;
}

export interface ZekaSelectProps<T extends string> {
  value: T;
  onChange: (value: T) => void;
  options: ZekaSelectOption<T>[];
  ariaLabel: string;
}

export function ZekaSelect<T extends string>({
  value,
  onChange,
  options,
  ariaLabel,
}: ZekaSelectProps<T>) {
  return (
    <FormControl size="small">
      <Select<T>
        value={value}
        onChange={(e: SelectChangeEvent<T>) => onChange(e.target.value as T)}
        inputProps={{ "aria-label": ariaLabel }}
        sx={{
          height: 36,
          minWidth: 132,
          fontSize: "0.75rem",
          fontWeight: 600,
          "& .MuiSelect-select": {
            display: "flex",
            alignItems: "center",
            gap: 1,
            py: "7px",
          },
        }}
      >
        {options.map((opt) => (
          <MenuItem key={opt.value} value={opt.value} sx={{ fontSize: "0.75rem", gap: 1 }}>
            {opt.dotColor && (
              <span
                className="inline-block h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: opt.dotColor }}
              />
            )}
            <span>{opt.label}</span>
          </MenuItem>
        ))}
      </Select>
    </FormControl>
  );
}
