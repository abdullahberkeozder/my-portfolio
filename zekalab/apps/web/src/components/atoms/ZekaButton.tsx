import React from "react";
import Button, { type ButtonProps } from "@mui/material/Button";

export type ZekaButtonTone = "primary" | "emerald" | "secondary" | "danger" | "ghost";

export interface ZekaButtonProps extends Omit<ButtonProps, "variant" | "color"> {
  tone?: ZekaButtonTone;
}

export const ZekaButton: React.FC<ZekaButtonProps> = ({
  tone = "secondary",
  sx,
  ...rest
}) => {
  const toneSx =
    tone === "primary"
      ? {
          bgcolor: "primary.main",
          color: "#FFFFFF",
          border: "1px solid transparent",
          px: 2,
          py: 0.9,
          "&:hover": { bgcolor: "primary.dark", opacity: 0.94 },
        }
      : tone === "emerald"
        ? {
            bgcolor: "success.main",
            color: "#FFFFFF",
            border: "1px solid transparent",
            px: 1.75,
            py: 0.75,
            "&:hover": { bgcolor: "success.dark", opacity: 0.94 },
          }
        : tone === "danger"
          ? {
              bgcolor: "transparent",
              color: "error.main",
              border: "1px solid",
              borderColor: "rgba(220, 38, 38, 0.35)",
              px: 1.5,
              py: 0.7,
              "&:hover": { bgcolor: "rgba(220, 38, 38, 0.08)" },
            }
          : tone === "ghost"
            ? {
                bgcolor: "transparent",
                color: "text.secondary",
                border: "1px solid transparent",
                px: 1.25,
                py: 0.6,
                "&:hover": { bgcolor: "action.hover", color: "text.primary" },
              }
            : {
                bgcolor: "background.paper",
                color: "text.primary",
                border: "1px solid",
                borderColor: "divider",
                px: 1.5,
                py: 0.7,
                "&:hover": { bgcolor: "action.hover" },
              };

  return (
    <Button
      size="small"
      variant={tone === "primary" || tone === "emerald" ? "contained" : "outlined"}
      disableElevation
      disableRipple
      sx={[
        {
          minHeight: 32,
          gap: 0.75,
          whiteSpace: "nowrap",
          fontWeight: 600,
          boxShadow: "none",
          "&.Mui-disabled": { opacity: 0.48 },
        },
        toneSx,
        ...(Array.isArray(sx) ? sx : sx ? [sx] : []),
      ]}
      {...rest}
    />
  );
};
