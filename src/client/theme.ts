import { createTheme } from "@mui/material/styles";

const lightPalette = {
  mode: "light" as const,
  primary: { main: "#17170F", contrastText: "#FFFFFF" },
  secondary: { main: "#6E6C60" },
  error: { main: "#B3453A" },
  warning: { main: "#B4771E" },
  success: { main: "#2F7D57" },
  info: { main: "#17170F" },
  background: { default: "#F3F2EB", paper: "#FFFFFF" },
  text: {
    primary: "#17170F",
    secondary: "#6E6C60",
    disabled: "#A6A497",
  },
  divider: "#D5D1C0",
  action: {
    hover: "rgba(23, 23, 15, 0.06)",
    selected: "rgba(23, 23, 15, 0.10)",
    disabledBackground: "rgba(23, 23, 15, 0.08)",
  },
};

const darkPalette = {
  mode: "dark" as const,
  primary: { main: "#F2F1E6", contrastText: "#17170F" },
  secondary: { main: "#A3A193" },
  error: { main: "#E07163" },
  warning: { main: "#D9A05B" },
  success: { main: "#63B98C" },
  info: { main: "#F2F1E6" },
  background: { default: "#121210", paper: "#1B1B17" },
  text: {
    primary: "#F2F1E6",
    secondary: "rgba(242, 241, 230, 0.62)",
    disabled: "rgba(242, 241, 230, 0.34)",
  },
  divider: "#3A3A31",
  action: {
    hover: "rgba(242, 241, 230, 0.08)",
    selected: "rgba(242, 241, 230, 0.12)",
    disabledBackground: "rgba(242, 241, 230, 0.08)",
  },
};

/** 境界線ベースのデザイン: 控えめな角丸・1px の境界線・影なし。 */
export const theme = createTheme({
  cssVariables: { colorSchemeSelector: "class" },
  defaultColorScheme: "light",
  colorSchemes: {
    light: { palette: lightPalette },
    dark: { palette: darkPalette },
  },
  shape: { borderRadius: 10 },
  typography: {
    fontFamily:
      '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Helvetica Neue", "Hiragino Sans", "Noto Sans JP", sans-serif',
    h3: { fontSize: 26, fontWeight: 700, letterSpacing: "-0.03em", lineHeight: 1.2 },
    h4: { fontSize: 21, fontWeight: 700, letterSpacing: "-0.03em", lineHeight: 1.25 },
    h5: { fontSize: 18, fontWeight: 600, letterSpacing: "-0.02em" },
    h6: { fontSize: 16, fontWeight: 700, letterSpacing: "-0.01em" },
    body1: { fontSize: 15, lineHeight: 1.65 },
    body2: { fontSize: 13.5, lineHeight: 1.65 },
    button: { textTransform: "none", fontWeight: 600, fontSize: 14 },
    caption: { fontSize: 12, lineHeight: 1.5 },
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        html: { WebkitFontSmoothing: "antialiased", MozOsxFontSmoothing: "grayscale" },
        body: {
          backgroundColor: "var(--mui-palette-background-default, #F3F2EB)",
          // どの画面でもテキスト選択・コピーが必ずできるようにする。
          userSelect: "text",
          WebkitTouchCallout: "default",
        },
        "::selection": { backgroundColor: "rgba(23, 23, 15, 0.14)" },
        // タッチ端末では操作対象を 44px 以上に拡げる (WCAG 2.5.5)。
        "@media (pointer: coarse)": {
          ".MuiIconButton-root": { padding: 12 },
          ".MuiCheckbox-root": { padding: 11 },
        },
        // UI モーションは yui540/css-animations (MIT) のスクワッシュ & オーバーシュート手法を参考にしている。
        // 著作権表示は /licenses に記載。
        "@keyframes ocPopIn": {
          from: { opacity: 0, transform: "translateY(6px) scaleY(0.92)" },
          "70%": { opacity: 1, transform: "translateY(0) scaleY(1.03)" },
          to: { opacity: 1, transform: "translateY(0) scaleY(1)" },
        },
        "@keyframes ocFadeUp": {
          from: { opacity: 0, transform: "translateY(8px)" },
          to: { opacity: 1, transform: "translateY(0)" },
        },
        "@keyframes ocDotBounce": {
          "0%, 100%": { transform: "translateY(0) scaleY(0.8)" },
          "50%": { transform: "translateY(-9px) scaleY(1.15)" },
        },
        "@keyframes ocCheckPop": {
          from: { transform: "scale(0.7)" },
          "60%": { transform: "scale(1.18)" },
          to: { transform: "scale(1)" },
        },
        "@keyframes ocScaleIn": {
          from: { opacity: 0, transform: "scale(0.85)" },
          "70%": { opacity: 1, transform: "scale(1.06)" },
          to: { opacity: 1, transform: "scale(1)" },
        },
        "@media (prefers-reduced-motion: reduce)": {
          "*, *::before, *::after": {
            animationDuration: "0.01ms !important",
            transitionDuration: "0.01ms !important",
          },
        },
      },
    },
    MuiButtonBase: {
      defaultProps: { disableRipple: true },
    },
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: {
        root: {
          minHeight: 36,
          paddingInline: 16,
          border: "1px solid",
          borderColor: "var(--mui-palette-divider)",
          backgroundColor: "var(--mui-palette-background-paper)",
          color: "var(--mui-palette-text-primary)",
          boxShadow: "none",
          transition: "background-color 120ms ease, border-color 120ms ease, color 120ms ease, transform 80ms ease-out",
          "transformOrigin": "center",
          "&:hover": {
            boxShadow: "none",
            backgroundColor: "var(--mui-palette-action-hover)",
            borderColor: "var(--mui-palette-text-secondary)",
          },
          "&:active": { backgroundColor: "var(--mui-palette-action-selected)", transform: "scale(0.97)" },
          "&.Mui-focusVisible": {
            outline: "2px solid",
            outlineColor: "var(--mui-palette-primary-main)",
            outlineOffset: 1,
          },
          "&.Mui-disabled": {
            borderColor: "var(--mui-palette-divider)",
            color: "var(--mui-palette-text-disabled)",
            backgroundColor: "transparent",
          },
        },
        sizeSmall: {
          minHeight: 32,
          paddingInline: 12,
          fontSize: 13,
        },
        sizeLarge: { minHeight: 44, paddingInline: 20 },
        contained: {
          backgroundColor: "var(--mui-palette-primary-main)",
          color: "var(--mui-palette-primary-contrastText)",
          borderColor: "var(--mui-palette-primary-main)",
          "&:hover": {
            backgroundColor: "var(--mui-palette-primary-main)",
            borderColor: "var(--mui-palette-primary-main)",
            backgroundImage: "linear-gradient(rgba(255, 255, 255, 0.12), rgba(255, 255, 255, 0.12))",
          },
          "&.Mui-disabled": {
            backgroundColor: "var(--mui-palette-action-disabledBackground)",
            color: "var(--mui-palette-text-disabled)",
            borderColor: "var(--mui-palette-divider)",
            backgroundImage: "none",
          },
        },
        outlined: {
          backgroundColor: "var(--mui-palette-background-paper)",
          borderColor: "var(--mui-palette-divider)",
        },
        text: {
          backgroundColor: "transparent",
          borderColor: "var(--mui-palette-divider)",
        },
      },
    },
    MuiIconButton: {
      styleOverrides: {
        root: {
          borderRadius: "var(--mui-shape-borderRadius)",
          border: "1px solid",
          borderColor: "var(--mui-palette-divider)",
          backgroundColor: "var(--mui-palette-background-paper)",
          transition: "background-color 120ms ease, border-color 120ms ease, transform 80ms ease-out",
          "padding": 7,
          "&:hover": {
            backgroundColor: "var(--mui-palette-action-hover)",
            borderColor: "var(--mui-palette-text-secondary)",
          },
          "&:active": { backgroundColor: "var(--mui-palette-action-selected)", transform: "scale(0.95)" },
          "&.Mui-disabled": {
            borderColor: "var(--mui-palette-divider)",
            color: "var(--mui-palette-text-disabled)",
            backgroundColor: "transparent",
          },
          "&.Mui-focusVisible": {
            outline: "2px solid",
            outlineColor: "var(--mui-palette-primary-main)",
            outlineOffset: 1,
          },
        },
      },
    },
    MuiCard: {
      defaultProps: { elevation: 0 },
      styleOverrides: {
        root: {
          border: "1px solid",
          borderColor: "var(--mui-palette-divider)",
          boxShadow: "none",
          backgroundImage: "none",
          transition:
            "background-color 140ms ease, border-color 140ms ease, transform 180ms cubic-bezier(0.34, 1.56, 0.64, 1)",
          "&:hover": { transform: "translateY(-1px)" },
        },
      },
    },
    MuiPaper: {
      styleOverrides: {
        root: { backgroundImage: "none" },
      },
    },
    MuiDialog: {
      styleOverrides: {
        paper: {
          borderRadius: "calc(var(--mui-shape-borderRadius) + 2px)",
          border: "1px solid",
          borderColor: "var(--mui-palette-divider)",
          boxShadow: "none",
          animation: "ocPopIn 200ms cubic-bezier(0.34, 1.56, 0.64, 1) both",
        },
      },
    },
    MuiDialogTitle: {
      styleOverrides: {
        root: {
          fontSize: 17,
          fontWeight: 700,
          paddingBottom: 12,
          borderBottom: "1px solid",
          borderColor: "var(--mui-palette-divider)",
        },
      },
    },
    MuiDialogActions: {
      styleOverrides: {
        root: {
          padding: "12px 24px",
          borderTop: "1px solid",
          borderColor: "var(--mui-palette-divider)",
        },
      },
    },
    MuiDrawer: {
      styleOverrides: {
        paper: {
          backgroundImage: "none",
          borderLeft: "1px solid",
          borderColor: "var(--mui-palette-divider)",
          boxShadow: "none",
        },
      },
    },
    MuiMenu: {
      styleOverrides: {
        paper: {
          marginTop: 4,
          borderRadius: "var(--mui-shape-borderRadius)",
          border: "1px solid",
          borderColor: "var(--mui-palette-divider)",
          boxShadow: "none",
          transformOrigin: "top",
          animation: "ocPopIn 180ms cubic-bezier(0.34, 1.56, 0.64, 1) both",
          overflow: "hidden",
        },
        list: { padding: 0 },
      },
    },
    MuiMenuItem: {
      styleOverrides: {
        root: {
          fontSize: 14,
          minHeight: 36,
          borderRadius: 0,
          margin: 0,
          "&.Mui-selected": { backgroundColor: "var(--mui-palette-action-selected)" },
          "&.Mui-selected:hover": { backgroundColor: "var(--mui-palette-action-selected)" },
        },
      },
    },
    MuiInputLabel: {
      styleOverrides: {
        root: {
          position: "static",
          transform: "none",
          fontSize: 12,
          fontWeight: 600,
          lineHeight: 1.4,
          color: "var(--mui-palette-text-secondary)",
          marginBottom: 4,
          maxWidth: "100%",
          "&.MuiInputLabel-outlined, &.MuiInputLabel-filled, &.MuiInputLabel-shrink, &.MuiInputLabel-sizeSmall": {
            transform: "none",
          },
          "&.Mui-focused": { color: "var(--mui-palette-text-secondary)" },
        },
      },
    },
    MuiOutlinedInput: {
      styleOverrides: {
        root: {
          borderRadius: "var(--mui-shape-borderRadius)",
          backgroundColor: "var(--mui-palette-background-paper)",
          "& .MuiOutlinedInput-notchedOutline": {
            border: "1px solid",
            borderColor: "var(--mui-palette-divider)",
          },
          "&:hover .MuiOutlinedInput-notchedOutline": {
            borderColor: "var(--mui-palette-text-secondary)",
          },
          "&.Mui-focused .MuiOutlinedInput-notchedOutline": {
            border: "2px solid",
            borderColor: "var(--mui-palette-primary-main)",
          },
          "& .MuiOutlinedInput-notchedOutline legend": { display: "none" },
        },
      },
    },
    MuiSelect: {
      styleOverrides: {
        icon: { color: "var(--mui-palette-text-secondary)" },
      },
    },
    MuiCheckbox: {
      styleOverrides: {
        root: {
          padding: 6,
          "& .MuiSvgIcon-root": { fontSize: 20 },
          "&.Mui-checked .MuiSvgIcon-root, &.MuiCheckbox-indeterminate .MuiSvgIcon-root": {
            animation: "ocCheckPop 220ms cubic-bezier(0.34, 1.56, 0.64, 1) both",
          },
        },
      },
    },
    MuiSwitch: {
      styleOverrides: {
        root: { padding: 6 },
        track: { opacity: 0.5 },
        thumb: {
          transition: "transform 220ms cubic-bezier(0.34, 1.56, 0.64, 1)",
        },
      },
    },
    MuiTabs: {
      styleOverrides: {
        root: {
          minHeight: 44,
          borderBottom: "1px solid",
          borderColor: "var(--mui-palette-divider)",
        },
        indicator: {
          height: 2,
          borderRadius: 2,
          backgroundColor: "var(--mui-palette-primary-main)",
          transition: "transform 300ms cubic-bezier(0.34, 1.56, 0.64, 1), width 300ms cubic-bezier(0.34, 1.56, 0.64, 1)",
        },
      },
    },
    MuiTab: {
      styleOverrides: {
        root: {
          minHeight: 44,
          minWidth: 0,
          paddingInline: 16,
          fontSize: 13.5,
          fontWeight: 600,
          color: "var(--mui-palette-text-secondary)",
          "borderRight": "1px solid",
          borderColor: "var(--mui-palette-divider)" ,
          "&:last-of-type": { borderRight: 0 },
          "&.Mui-selected": {
            color: "var(--mui-palette-text-primary)",
            backgroundColor: "var(--mui-palette-action-selected)",
          },
          "&.Mui-focusVisible": {
            outline: "2px solid",
            outlineColor: "var(--mui-palette-primary-main)",
            outlineOffset: -2,
          },
        },
      },
    },
    MuiChip: {
      styleOverrides: {
        root: {
          fontWeight: 500,
          height: 26,
          fontSize: 12.5,
          border: "1px solid",
          borderColor: "var(--mui-palette-divider)",
          transition: "transform 140ms cubic-bezier(0.34, 1.56, 0.64, 1)",
          "&:hover": { transform: "scale(1.03)", backgroundColor: "var(--mui-palette-action-hover)" },
        },
        sizeSmall: { height: 22, fontSize: 12 },
      },
    },
    MuiAlert: {
      styleOverrides: {
        root: {
          borderRadius: "var(--mui-shape-borderRadius)",
          alignItems: "center",
          border: "1px solid",
          borderColor: "var(--mui-palette-divider)",
          borderLeft: "3px solid",
          animation: "ocFadeUp 240ms cubic-bezier(0.22, 1, 0.36, 1) both",
          "&.MuiAlert-standardError, &.MuiAlert-filledError": {
            borderLeftColor: "var(--mui-palette-error-main)",
          },
          "&.MuiAlert-standardWarning, &.MuiAlert-filledWarning": {
            borderLeftColor: "var(--mui-palette-warning-main)",
          },
          "&.MuiAlert-standardSuccess, &.MuiAlert-filledSuccess": {
            borderLeftColor: "var(--mui-palette-success-main)",
          },
          "&.MuiAlert-standardInfo, &.MuiAlert-filledInfo": {
            borderLeftColor: "var(--mui-palette-info-main)",
          },
        },
      },
    },
    MuiAvatar: {
      styleOverrides: {
        root: {
          border: "1px solid",
          borderColor: "var(--mui-palette-divider)",
        },
      },
    },
    MuiBadge: {
      styleOverrides: {
        badge: {
          border: "1px solid",
          borderColor: "var(--mui-palette-background-paper)",
        },
      },
    },
    MuiTooltip: {
      styleOverrides: {
        tooltip: {
          borderRadius: "calc(var(--mui-shape-borderRadius) - 2px)",
          border: "1px solid",
          borderColor: "var(--mui-palette-divider)",
          backgroundColor: "var(--mui-palette-background-paper)",
          color: "var(--mui-palette-text-primary)",
          fontSize: 12,
          boxShadow: "none",
          animation: "ocScaleIn 160ms cubic-bezier(0.34, 1.56, 0.64, 1) both",
        },
        arrow: { color: "var(--mui-palette-background-paper)" },
      },
    },
    MuiFab: {
      styleOverrides: {
        primary: {
          border: "1px solid",
          borderColor: "var(--mui-palette-primary-main)",
          boxShadow: "none",
        },
      },
    },
  },
});
