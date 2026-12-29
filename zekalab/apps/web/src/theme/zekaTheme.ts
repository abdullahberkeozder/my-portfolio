import { createTheme, type Theme } from "@mui/material/styles";

/**
 * Calm, Linear/shadcn-inspired Material UI v7 Theme aligned with ZekaLab DESIGN.md.
 * Eliminates stock Material drop shadows, ripple spam, and dark-mode grey elevation overlays.
 */
export function createZekaTheme(mode: "light" | "dark"): Theme {
  const isDark = mode === "dark";
  const hairline = isDark ? "rgba(255, 255, 255, 0.08)" : "rgba(17, 24, 39, 0.08)";
  const hairlineStrong = isDark ? "rgba(255, 255, 255, 0.14)" : "rgba(17, 24, 39, 0.14)";
  const bgCanvas = isDark ? "#09090B" : "#FAF9F7";
  const bgSurface = isDark ? "#121215" : "#FFFFFF";
  const bgElevated = isDark ? "#1A1A1F" : "#F5F4F1";
  const textPrimary = isDark ? "#FAFAFA" : "#111827";
  const textSecondary = isDark ? "#A1A1AA" : "#52525B";
  const textMuted = "#71717A";
  const studioAccent = isDark ? "#6B77E8" : "#5E6AD2";
  const arenaEmerald = isDark ? "#22C55E" : "#16A34A";

  return createTheme({
    palette: {
      mode,
      primary: {
        main: studioAccent,
        contrastText: "#FFFFFF",
      },
      success: {
        main: arenaEmerald,
        contrastText: "#FFFFFF",
      },
      warning: {
        main: isDark ? "#F59E0B" : "#D97706",
      },
      error: {
        main: isDark ? "#EF4444" : "#DC2626",
      },
      divider: hairline,
      background: {
        default: bgCanvas,
        paper: bgSurface,
      },
      text: {
        primary: textPrimary,
        secondary: textSecondary,
        disabled: textMuted,
      },
    },
    shape: {
      borderRadius: 10,
    },
    typography: {
      fontFamily: '"Inter", system-ui, -apple-system, sans-serif',
      h1: { fontFamily: '"Plus Jakarta Sans", system-ui, sans-serif', letterSpacing: "-0.025em", fontWeight: 700 },
      h2: { fontFamily: '"Plus Jakarta Sans", system-ui, sans-serif', letterSpacing: "-0.025em", fontWeight: 700 },
      h3: { fontFamily: '"Plus Jakarta Sans", system-ui, sans-serif', letterSpacing: "-0.02em", fontWeight: 700 },
      button: {
        textTransform: "none",
        fontWeight: 600,
      },
    },
    components: {
      MuiButtonBase: {
        defaultProps: {
          disableRipple: true,
        },
      },
      MuiButton: {
        defaultProps: {
          disableElevation: true,
          disableRipple: true,
        },
        styleOverrides: {
          root: {
            borderRadius: 10,
            fontSize: "0.75rem",
            lineHeight: 1.25,
            boxShadow: "none",
            transition: "background-color 140ms ease, border-color 140ms ease, color 140ms ease, opacity 140ms ease",
          },
        },
      },
      MuiPaper: {
        defaultProps: {
          elevation: 0,
        },
        styleOverrides: {
          root: {
            backgroundImage: "none",
            boxShadow: "none",
          },
          outlined: {
            borderColor: hairline,
          },
        },
      },
      MuiDialog: {
        styleOverrides: {
          paper: {
            backgroundImage: "none",
            backgroundColor: bgSurface,
            border: `1px solid ${hairline}`,
            borderRadius: 14,
            boxShadow: isDark
              ? "0 24px 48px -12px rgba(0, 0, 0, 0.65)"
              : "0 24px 48px -12px rgba(17, 24, 39, 0.16)",
          },
        },
      },
      MuiDrawer: {
        styleOverrides: {
          paper: {
            backgroundImage: "none",
            backgroundColor: bgSurface,
            borderLeft: `1px solid ${hairline}`,
            boxShadow: isDark
              ? "-16px 0 40px -12px rgba(0, 0, 0, 0.6)"
              : "-16px 0 40px -12px rgba(17, 24, 39, 0.12)",
          },
        },
      },
      MuiChip: {
        styleOverrides: {
          root: {
            borderRadius: 7,
            height: 22,
            fontSize: "0.6875rem",
            fontWeight: 600,
          },
          label: {
            paddingLeft: 8,
            paddingRight: 8,
          },
        },
      },
      MuiTableCell: {
        styleOverrides: {
          root: {
            borderBottom: `1px solid ${hairline}`,
            padding: "9px 12px",
            fontSize: "0.75rem",
          },
          head: {
            fontFamily: '"JetBrains Mono", ui-monospace, monospace',
            fontSize: "0.625rem",
            fontWeight: 600,
            textTransform: "uppercase",
            letterSpacing: "0.05em",
            lineHeight: 1.2,
            color: textMuted,
            backgroundColor: bgElevated,
          },
        },
      },
      MuiOutlinedInput: {
        styleOverrides: {
          root: {
            borderRadius: 8,
            backgroundColor: bgSurface,
            fontSize: "0.75rem",
            "&:hover .MuiOutlinedInput-notchedOutline": {
              borderColor: hairlineStrong,
            },
            "&.Mui-focused .MuiOutlinedInput-notchedOutline": {
              borderColor: studioAccent,
              borderWidth: "1px",
            },
          },
          notchedOutline: {
            borderColor: hairline,
          },
        },
      },
      MuiTabs: {
        styleOverrides: {
          root: {
            minHeight: 34,
          },
          indicator: {
            height: 2,
            borderRadius: 2,
            backgroundColor: studioAccent,
          },
        },
      },
      MuiTab: {
        styleOverrides: {
          root: {
            minHeight: 34,
            padding: "6px 12px",
            textTransform: "none",
            fontSize: "0.75rem",
            fontWeight: 600,
            color: textSecondary,
            "&.Mui-selected": {
              color: textPrimary,
            },
          },
        },
      },
      MuiSwitch: {
        styleOverrides: {
          root: {
            width: 34,
            height: 20,
            padding: 0,
            display: "flex",
          },
          switchBase: {
            padding: 2,
            "&.Mui-checked": {
              transform: "translateX(14px)",
              color: "#FFFFFF",
              "& + .MuiSwitch-track": {
                opacity: 1,
                border: "none",
              },
            },
          },
          thumb: {
            width: 16,
            height: 16,
            boxShadow: "0 1px 2px rgba(0, 0, 0, 0.16)",
          },
          track: {
            borderRadius: 10,
            opacity: 1,
            backgroundColor: isDark ? "rgba(255,255,255,0.16)" : "rgba(17,24,39,0.16)",
          },
        },
      },
      MuiTooltip: {
        styleOverrides: {
          tooltip: {
            backgroundColor: isDark ? "#1A1A1F" : "#111827",
            color: "#FAFAFA",
            border: `1px solid ${isDark ? "rgba(255,255,255,0.12)" : "transparent"}`,
            fontSize: "0.6875rem",
            fontFamily: '"JetBrains Mono", ui-monospace, monospace',
            padding: "6px 10px",
            borderRadius: 8,
          },
        },
      },
    },
  });
}
