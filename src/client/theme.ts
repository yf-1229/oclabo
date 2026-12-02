import { alpha, createTheme } from "@mui/material/styles";

/*
 * 系列トークン: branchead リポジトリ series/tokens.css（コピー）
 * 正本: https://github.com/yf-1229/branchead/blob/main/series/tokens.css
 * 説明: https://github.com/yf-1229/branchead/blob/main/series/DESIGN.md
 * 値の変更は正本 → このリポジトリの順。ここで先に変えない。
 */

/**
 * デザイン参照: branchead series/DESIGN.md「clinical blueprint on frosted paper」
 * shadcn/ui 風のモノクロ設計。白い紙・ヘアライン (#e5e5e5) 境界・ほとんど気づかない
 * 影で奥行きを作る。色はインク (#0a0a0a) と赤 (#e7000b, 破壊的操作のみ) に限る。
 * 形状はユーザー指定により直線的・角ばった (radius 6px) タイプにしている。
 */

// Ui カラートークン (series/tokens.css :root)
const canvas = "#f5f5f5"; // --bh-canvas
const paper = "#ffffff"; // --bh-paper
const ink = "#0a0a0a"; // --bh-ink
const inkSoft = "#171717"; // --bh-ink-soft
const mid = "#737373"; // --bh-mid
const hairline = "#e5e5e5"; // --bh-hairline
const ember = "#e7000b"; // --bh-ember

// Dark — 同じ系の反転 (series/tokens.css :root[data-theme="dark"])
const darkCanvas = "#0a0a0a";
const darkPaper = "#171717";
const darkInk = "#fafafa";
const darkInkSoft = "#ededed";
const darkMid = "#a3a3a3";
const darkHairline = "rgba(255, 255, 255, 0.2)";

const lightPalette = {
  mode: "light" as const,
  primary: { main: inkSoft, contrastText: darkInk },
  secondary: { main: inkSoft, contrastText: darkInk },
  error: { main: ember },
  warning: { main: inkSoft },
  success: { main: inkSoft },
  info: { main: inkSoft },
  background: { default: canvas, paper },
  text: {
    primary: ink,
    secondary: mid,
    // 系列に disabled トークンは無いので mid から導出する。
    disabled: alpha(mid, 0.6),
  },
  divider: hairline,
  action: {
    hover: alpha(ink, 0.04),
    selected: alpha(ink, 0.08),
    disabledBackground: alpha(canvas, 0.9),
  },
};

const darkPalette = {
  mode: "dark" as const,
  primary: { main: darkInk, contrastText: ink },
  secondary: { main: darkInk, contrastText: ink },
  // ダークのエラーだけは可読性のため系列外の調整赤を使う
  // (DESIGN.md「Destructive Action」が許すアプリ固有の status color)。
  error: { main: "#ff4d55" },
  warning: { main: darkInkSoft },
  success: { main: darkInkSoft },
  info: { main: darkInkSoft },
  background: { default: darkCanvas, paper: darkPaper },
  text: {
    primary: darkInk,
    secondary: darkMid,
    disabled: alpha(darkInk, 0.34),
  },
  divider: darkHairline,
  action: {
    hover: alpha(darkInk, 0.06),
    selected: alpha(darkInk, 0.1),
    disabledBackground: alpha(darkInk, 0.08),
  },
};

export const fontStacks = {
  body: '"Inter", "Noto Sans JP", ui-sans-serif, system-ui, -apple-system, sans-serif',
  display: '"Inter", "Noto Sans JP", ui-sans-serif, system-ui, sans-serif',
};

/** カードのヘアライン + 微弱な elevation (branchead_base_DESIGN.md の Elevation 定義)。 */
const cardShadow =
  "0 0 0 1px rgba(23, 23, 23, 0.05), 0 1px 3px rgba(0, 0, 0, 0.1), 0 1px 2px -1px rgba(0, 0, 0, 0.1)";

export const theme = createTheme({
  cssVariables: { colorSchemeSelector: "class" },
  defaultColorScheme: "light",
  colorSchemes: {
    light: { palette: lightPalette },
    dark: { palette: darkPalette },
  },
  shape: { borderRadius: 6 },
  typography: {
    fontFamily: fontStacks.body,
    h3: { fontSize: 26, fontWeight: 600, letterSpacing: "-0.02em", lineHeight: 1.2 },
    h4: { fontSize: 21, fontWeight: 600, letterSpacing: "-0.02em", lineHeight: 1.25 },
    h5: { fontSize: 18, fontWeight: 600, letterSpacing: "-0.01em" },
    h6: { fontSize: 16, fontWeight: 600, letterSpacing: "-0.01em" },
    body1: { fontSize: 14, lineHeight: 1.5 },
    body2: { fontSize: 13, lineHeight: 1.5 },
    button: { textTransform: "none", fontWeight: 500, fontSize: 14, letterSpacing: "0" },
    caption: { fontSize: 12, lineHeight: 1.33 },
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        html: { WebkitFontSmoothing: "antialiased", MozOsxFontSmoothing: "grayscale" },
        body: {
          backgroundColor: `var(--mui-palette-background-default, ${canvas})`,
          WebkitTouchCallout: "default",
        },
        // どの画面でもテキスト選択・コピーが必ずできるようにする。MUI はボタン・タブ・
        // チップに user-select: none を当て、ブラウザも draggable な要素の選択を禁じる。
        // コンポーネント側の指定より強い形で text に戻す。
        "*, *::before, *::after": {
          userSelect: "text !important",
          WebkitUserSelect: "text !important",
        },
        // カードをドラッグしている間だけ選択を止める (useCardDrag が付けるクラス)。
        // ここを止めないと、持ち上げた後もポインタの下の文字が選ばれ続ける。
        "body.oc-card-dragging, body.oc-card-dragging *": {
          userSelect: "none !important",
          WebkitUserSelect: "none !important",
          cursor: "grabbing",
        },
        "::selection": { backgroundColor: alpha(ink, 0.12) },
        // タッチ端末では操作対象を 44px 以上に拡げる (WCAG 2.5.5)。
        "@media (pointer: coarse)": {
          ".MuiIconButton-root": { padding: 12 },
          ".MuiCheckbox-root": { padding: 11 },
        },
        "@keyframes ocFadeUp": {
          from: { opacity: 0, transform: "translateY(4px)" },
          to: { opacity: 1, transform: "translateY(0)" },
        },
        "@keyframes ocMarquee": {
          from: { transform: "translateX(0)" },
          to: { transform: "translateX(-50%)" },
        },
        "@keyframes ocScaleIn": {
          from: { opacity: 0, transform: "scale(0.98)" },
          to: { opacity: 1, transform: "scale(1)" },
        },
        "@keyframes ocPulse": {
          "0%, 100%": { opacity: 0.25 },
          "50%": { opacity: 1 },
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
          paddingInline: 14,
          borderRadius: 6,
          border: "1px solid transparent",
          backgroundColor: "transparent",
          transition: "background-color 120ms ease, border-color 120ms ease, color 120ms ease",
          "&:hover": { backgroundColor: "var(--mui-palette-action-hover)" },
          "&.Mui-focusVisible": {
            outline: "2px solid",
            outlineColor: "var(--mui-palette-primary-main)",
            outlineOffset: 2,
          },
          "&.Mui-disabled": {
            color: "var(--mui-palette-text-disabled)",
          },
        },
        sizeSmall: {
          minHeight: 32,
          paddingInline: 12,
          fontSize: 13,
        },
        sizeLarge: { minHeight: 40, paddingInline: 18 },
        contained: {
          backgroundColor: "var(--mui-palette-primary-main)",
          color: "var(--mui-palette-primary-contrastText)",
          "&:hover": {
            backgroundColor: "var(--mui-palette-primary-main)",
            backgroundImage: `linear-gradient(${alpha(paper, 0.08)}, ${alpha(paper, 0.08)})`,
          },
          "&.Mui-disabled": {
            backgroundColor: "var(--mui-palette-action-disabledBackground)",
            color: "var(--mui-palette-text-disabled)",
            backgroundImage: "none",
          },
        },
        outlined: {
          backgroundColor: "transparent",
          borderColor: "var(--mui-palette-divider)",
          "&:hover": { borderColor: "var(--mui-palette-divider)" },
        },
        text: {
          "&:hover": { backgroundColor: "var(--mui-palette-action-hover)" },
        },
      },
    },
    MuiIconButton: {
      styleOverrides: {
        root: {
          borderRadius: 6,
          border: "1px solid transparent",
          transition: "background-color 120ms ease",
          padding: 7,
          "&:hover": { backgroundColor: "var(--mui-palette-action-hover)" },
          "&.Mui-focusVisible": {
            outline: "2px solid",
            outlineColor: "var(--mui-palette-primary-main)",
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
          borderColor: "var(--mui-palette-divider)",
          borderRadius: 8,
          boxShadow: cardShadow,
          backgroundImage: "none",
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
          borderRadius: 8,
          border: "1px solid",
          borderColor: "var(--mui-palette-divider)",
          boxShadow: cardShadow,
          animation: "ocScaleIn 140ms ease-out both",
        },
      },
    },
    MuiDialogTitle: {
      styleOverrides: {
        root: {
          fontSize: 16,
          fontWeight: 600,
          paddingBottom: 12,
          borderBottom: "1px solid",
          borderColor: "var(--mui-palette-divider)",
        },
      },
    },
    MuiDialogActions: {
      styleOverrides: {
        root: {
          padding: "12px 20px",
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
          borderRadius: 8,
          border: "1px solid",
          borderColor: "var(--mui-palette-divider)",
          boxShadow: cardShadow,
          transformOrigin: "top",
          animation: "ocScaleIn 120ms ease-out both",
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
          fontWeight: 500,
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
          borderRadius: 6,
          backgroundColor: "var(--mui-palette-background-default)",
          "& .MuiOutlinedInput-notchedOutline": {
            border: "1px solid transparent",
            borderColor: "transparent",
          },
          "&:hover .MuiOutlinedInput-notchedOutline": {
            borderColor: "transparent",
          },
          "&.Mui-focused .MuiOutlinedInput-notchedOutline": {
            border: "1px solid",
            borderColor: "var(--mui-palette-divider)",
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
        },
      },
    },
    MuiSwitch: {
      styleOverrides: {
        root: { padding: 6 },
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
          backgroundColor: "var(--mui-palette-primary-main)",
          transition: "transform 200ms ease, width 200ms ease",
        },
      },
    },
    MuiTab: {
      styleOverrides: {
        root: {
          minHeight: 44,
          minWidth: 0,
          paddingInline: 14,
          fontSize: 13.5,
          fontWeight: 500,
          color: "var(--mui-palette-text-secondary)",
          "&.Mui-selected": {
            color: "var(--mui-palette-text-primary)",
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
          height: 24,
          fontSize: 12,
          borderRadius: 6,
          border: "1px solid",
          borderColor: "transparent",
          backgroundColor: "var(--mui-palette-background-default)",
          color: "var(--mui-palette-text-primary)",
        },
        outlined: {
          backgroundColor: "transparent",
          borderColor: "var(--mui-palette-divider)",
        },
        sizeSmall: { height: 22, fontSize: 12 },
      },
    },
    MuiAlert: {
      styleOverrides: {
        root: {
          borderRadius: 8,
          alignItems: "center",
          border: "1px solid",
          borderColor: "var(--mui-palette-divider)",
          borderLeft: "3px solid",
          animation: "ocFadeUp 180ms ease-out both",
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
          fontWeight: 500,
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
          borderRadius: 6,
          border: "1px solid",
          borderColor: "var(--mui-palette-divider)",
          backgroundColor: "var(--mui-palette-background-paper)",
          color: "var(--mui-palette-text-primary)",
          fontSize: 12,
          fontWeight: 500,
          boxShadow: cardShadow,
          animation: "ocScaleIn 120ms ease-out both",
        },
        arrow: { color: "var(--mui-palette-background-paper)" },
      },
    },
    MuiFab: {
      styleOverrides: {
        primary: {
          boxShadow: "none",
        },
      },
    },
  },
});
