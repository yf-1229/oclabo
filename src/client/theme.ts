import { createTheme } from "@mui/material/styles";

/**
 * デザイン参照: DESIGN.md「Slush — inflatable sticker universe on pastel paper」
 * パステル紙のキャンバス・黒 1px のステッカーアウトライン・ピルボタン・
 * カード 20px の角丸・6 色のステッカーパレット。影は使わず、色面と黒枠で
 * 奥行きを表現する。ダークモードは同じ言語を暗い紙に適応したもの。
 */

// Slush カラートークン
const carbon = "#000000";
const paperWhite = "#ffffff";
const skyWash = "#dceeff";
const softMist = "#e9e9e9";
const electricBlue = "#4da2ff";
const mintPop = "#55db9c";
const lavender = "#e9ccff";
const ember = "#fb4903";
const sunburst = "#ffd731";
const voltageViolet = "#5c4ade";

const lightPalette = {
  mode: "light" as const,
  primary: { main: carbon, contrastText: paperWhite },
  secondary: { main: electricBlue, contrastText: carbon },
  error: { main: "#D9381E" },
  warning: { main: "#B98A00" },
  success: { main: "#1E9E60" },
  info: { main: "#1F7ADB" },
  background: { default: skyWash, paper: paperWhite },
  text: {
    primary: carbon,
    secondary: "#56586A",
    disabled: "#9A9DA8",
  },
  divider: "#B9C4D6",
  action: {
    hover: "rgba(77, 162, 255, 0.14)",
    selected: "rgba(77, 162, 255, 0.24)",
    disabledBackground: "rgba(233, 233, 233, 0.9)",
  },
};

const darkPalette = {
  mode: "dark" as const,
  primary: { main: paperWhite, contrastText: carbon },
  secondary: { main: electricBlue, contrastText: carbon },
  error: { main: "#FF6B4A" },
  warning: { main: "#F0C000" },
  success: { main: "#4ED99E" },
  info: { main: "#6BB5FF" },
  background: { default: "#141824", paper: "#1D2230" },
  text: {
    primary: "#F4F6FB",
    secondary: "rgba(244, 246, 251, 0.64)",
    disabled: "rgba(244, 246, 251, 0.34)",
  },
  divider: "#39415A",
  action: {
    hover: "rgba(77, 162, 255, 0.18)",
    selected: "rgba(77, 162, 255, 0.28)",
    disabledBackground: "rgba(244, 246, 251, 0.08)",
  },
};

/** ステッカーの 6 色パレット (装飾用)。コンポーネントから参照する。 */
export const stickerPalette = {
  electricBlue,
  mintPop,
  lavender,
  ember,
  sunburst,
  voltageViolet,
};

export const stickerColors = [electricBlue, mintPop, lavender, ember, sunburst, voltageViolet];

/** 各ステッカー色のパステル wash (広い面積の背景用)。stickerColors と同じ順序。 */
export const stickerWashColors = [
  "#dceeff", // electricBlue
  "#d9f6ea", // mintPop
  "#e9ccff", // lavender
  "#ffe4d8", // ember
  "#fff3c2", // sunburst
  "#e6e0fb", // voltageViolet
];

/** 文字列から 6 色パレットへ決定論的に割り当てる。同じキーは必ず同じ色になる。 */
export function stickerColor(key: string): string {
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return stickerColors[hash % stickerColors.length]!;
}

/** stickerColor に対応するパステル wash。 */
export function stickerWash(key: string): string {
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return stickerWashColors[hash % stickerWashColors.length]!;
}

export const fontStacks = {
  body: '"M PLUS Rounded 1c", "Noto Sans JP", ui-sans-serif, system-ui, -apple-system, sans-serif',
  display: '"Bowlby One", "M PLUS Rounded 1c", "Noto Sans JP", sans-serif',
};

export const theme = createTheme({
  cssVariables: { colorSchemeSelector: "class" },
  defaultColorScheme: "light",
  colorSchemes: {
    light: { palette: lightPalette },
    dark: { palette: darkPalette },
  },
  shape: { borderRadius: 24 },
  typography: {
    fontFamily: fontStacks.body,
    h3: { fontSize: 26, fontWeight: 800, letterSpacing: "-0.02em", lineHeight: 1.2 },
    h4: { fontSize: 21, fontWeight: 800, letterSpacing: "-0.02em", lineHeight: 1.25 },
    h5: { fontSize: 18, fontWeight: 700, letterSpacing: "-0.01em" },
    h6: { fontSize: 16, fontWeight: 700, letterSpacing: "-0.01em" },
    body1: { fontSize: 15, lineHeight: 1.65 },
    body2: { fontSize: 13.5, lineHeight: 1.65 },
    button: { textTransform: "none", fontWeight: 700, fontSize: 14, letterSpacing: "0.02em" },
    caption: { fontSize: 12, lineHeight: 1.5 },
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        html: { WebkitFontSmoothing: "antialiased", MozOsxFontSmoothing: "grayscale" },
        body: {
          backgroundColor: "var(--mui-palette-background-default, #dceeff)",
          // どの画面でもテキスト選択・コピーが必ずできるようにする。
          userSelect: "text",
          WebkitTouchCallout: "default",
        },
        "::selection": { backgroundColor: "rgba(255, 215, 49, 0.45)" },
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
        "@keyframes ocMarquee": {
          from: { transform: "translateX(0)" },
          to: { transform: "translateX(-50%)" },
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
          borderRadius: 1600,
          border: "1px solid",
          borderColor: "var(--mui-palette-text-primary)",
          backgroundColor: "var(--mui-palette-background-paper)",
          color: "var(--mui-palette-text-primary)",
          boxShadow: "none",
          transition: "background-color 140ms ease, border-color 140ms ease, color 140ms ease, transform 80ms ease-out",
          transformOrigin: "center",
          "&:hover": {
            boxShadow: "none",
            backgroundColor: "var(--mui-palette-action-hover)",
            borderColor: "var(--mui-palette-text-primary)",
            transform: "translateY(-1px)",
          },
          "&:active": { backgroundColor: "var(--mui-palette-action-selected)", transform: "scale(0.96)" },
          "&.Mui-focusVisible": {
            outline: "2px solid",
            outlineColor: electricBlue,
            outlineOffset: 2,
          },
          "&.Mui-disabled": {
            borderColor: "var(--mui-palette-divider)",
            color: "var(--mui-palette-text-disabled)",
            backgroundColor: "transparent",
          },
        },
        sizeSmall: {
          minHeight: 32,
          paddingInline: 14,
          fontSize: 13,
        },
        sizeLarge: { minHeight: 44, paddingInline: 22 },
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
          borderColor: "var(--mui-palette-text-primary)",
        },
        text: {
          backgroundColor: "transparent",
          borderColor: "transparent",
          "&:hover": { borderColor: "transparent" },
        },
      },
    },
    MuiIconButton: {
      styleOverrides: {
        root: {
          borderRadius: 1600,
          border: "1px solid",
          borderColor: "var(--mui-palette-text-primary)",
          backgroundColor: "var(--mui-palette-background-paper)",
          transition: "background-color 140ms ease, border-color 140ms ease, transform 80ms ease-out",
          padding: 7,
          "&:hover": {
            backgroundColor: "var(--mui-palette-action-hover)",
            borderColor: "var(--mui-palette-text-primary)",
          },
          "&:active": { backgroundColor: "var(--mui-palette-action-selected)", transform: "scale(0.95)" },
          "&.Mui-disabled": {
            borderColor: "var(--mui-palette-divider)",
            color: "var(--mui-palette-text-disabled)",
            backgroundColor: "transparent",
          },
          "&.Mui-focusVisible": {
            outline: "2px solid",
            outlineColor: electricBlue,
            outlineOffset: 2,
          },
        },
      },
    },
    MuiCard: {
      defaultProps: { elevation: 0 },
      styleOverrides: {
        root: {
          border: "1px solid",
          borderColor: "var(--mui-palette-text-primary)",
          borderRadius: 24,
          boxShadow: "none",
          backgroundImage: "none",
          transition:
            "background-color 140ms ease, border-color 140ms ease, transform 220ms cubic-bezier(0.34, 1.56, 0.64, 1)",
          "&:hover": { transform: "translateY(-3px) rotate(-0.5deg)" },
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
          borderRadius: 40,
          border: "1px solid",
          borderColor: "var(--mui-palette-text-primary)",
          boxShadow: "none",
          animation: "ocPopIn 200ms cubic-bezier(0.34, 1.56, 0.64, 1) both",
        },
      },
    },
    MuiDialogTitle: {
      styleOverrides: {
        root: {
          fontSize: 17,
          fontWeight: 800,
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
          borderColor: "var(--mui-palette-text-primary)",
          boxShadow: "none",
        },
      },
    },
    MuiMenu: {
      styleOverrides: {
        paper: {
          marginTop: 6,
          borderRadius: 24,
          border: "1px solid",
          borderColor: "var(--mui-palette-text-primary)",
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
          fontWeight: 700,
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
          borderRadius: 20,
          backgroundColor: "var(--mui-palette-background-paper)",
          "& .MuiOutlinedInput-notchedOutline": {
            border: "1px solid",
            borderColor: "var(--mui-palette-text-primary)",
          },
          "&:hover .MuiOutlinedInput-notchedOutline": {
            borderColor: "var(--mui-palette-text-primary)",
          },
          "&.Mui-focused .MuiOutlinedInput-notchedOutline": {
            border: "2px solid",
            borderColor: electricBlue,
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
          "& .MuiSvgIcon-root": { fontSize: 20, borderRadius: 4 },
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
          height: 3,
          borderRadius: 3,
          backgroundColor: electricBlue,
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
          fontWeight: 700,
          color: "var(--mui-palette-text-secondary)",
          "&.Mui-selected": {
            color: "var(--mui-palette-text-primary)",
          },
          "&.Mui-focusVisible": {
            outline: "2px solid",
            outlineColor: electricBlue,
            outlineOffset: -2,
          },
        },
      },
    },
    MuiChip: {
      styleOverrides: {
        root: {
          fontWeight: 700,
          height: 26,
          fontSize: 12.5,
          borderRadius: 1600,
          border: "1px solid",
          borderColor: "var(--mui-palette-text-primary)",
          transition: "transform 180ms cubic-bezier(0.34, 1.56, 0.64, 1)",
          "&:hover": { transform: "scale(1.05) rotate(-2deg)", backgroundColor: "var(--mui-palette-action-hover)" },
        },
        sizeSmall: { height: 22, fontSize: 12 },
      },
    },
    MuiAlert: {
      styleOverrides: {
        root: {
          borderRadius: 20,
          alignItems: "center",
          border: "1px solid",
          borderColor: "var(--mui-palette-divider)",
          borderLeft: "4px solid",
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
          borderColor: "var(--mui-palette-text-primary)",
          fontWeight: 700,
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
          borderRadius: 1600,
          border: "1px solid",
          borderColor: "var(--mui-palette-text-primary)",
          backgroundColor: "var(--mui-palette-background-paper)",
          color: "var(--mui-palette-text-primary)",
          fontSize: 12,
          fontWeight: 700,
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
