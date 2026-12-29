import React from "react";
import Tab from "@mui/material/Tab";
import Tabs from "@mui/material/Tabs";

export const BilingualTabs: React.FC<{
  value: "tr" | "en";
  onChange: (next: "tr" | "en") => void;
  ariaLabel: string;
}> = ({ value, onChange, ariaLabel }) => (
  <Tabs
    value={value}
    onChange={(_e, next) => onChange(next as "tr" | "en")}
    aria-label={ariaLabel}
    sx={{
      minHeight: 34,
      borderRadius: "10px",
      border: "1px solid",
      borderColor: "divider",
      bgcolor: "background.default",
      p: "3px",
      "& .MuiTabs-indicator": { display: "none" },
    }}
  >
    {(["tr", "en"] as const).map((lang) => (
      <Tab
        key={lang}
        value={lang}
        disableRipple
        label={lang === "tr" ? "Türkçe (TR)" : "English (EN)"}
        sx={{
          minHeight: 28,
          minWidth: 96,
          py: 0.5,
          px: 1.5,
          borderRadius: "7px",
          fontFamily: '"JetBrains Mono", ui-monospace, monospace',
          fontSize: "0.7rem",
          "&.Mui-selected": {
            bgcolor: "background.paper",
            color: "text.primary",
            boxShadow: "0 1px 2px rgba(0,0,0,0.06)",
          },
        }}
      />
    ))}
  </Tabs>
);
