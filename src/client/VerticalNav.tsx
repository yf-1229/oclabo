import type HomeOutlinedIcon from "@mui/icons-material/HomeOutlined";
import { Box, Stack } from "@mui/material";
import { stickerColor, stickerWash } from "./theme";

export type NavItem<K extends string> = {
  key: K;
  label: string;
  icon: typeof HomeOutlinedIcon;
};

/** 罫線のサイドバー。各項目はステッカー色のアイコンタイルを持ち、選択項目はその色のパステル wash で示す。 */
export function VerticalNav<K extends string>({
  items,
  value,
  onChange,
  ariaLabel,
}: {
  items: Array<NavItem<K>>;
  value: K;
  onChange: (key: K) => void;
  ariaLabel: string;
}) {
  return (
    <Box
      component="nav"
      aria-label={ariaLabel}
      sx={{
        border: "1px solid",
        borderRadius: 1,
        borderColor: "divider",
        bgcolor: "background.paper",
      }}
    >
      <Stack spacing={0}>
        {items.map(({ key, label, icon: Icon }) => {
          const active = value === key;
          const color = stickerColor(key);
          return (
            <Box
              key={key}
              component="button"
              type="button"
              onClick={() => onChange(key)}
              aria-current={active ? "page" : undefined}
              sx={{
                all: "unset",
                display: "flex",
                alignItems: "center",
                gap: 1.25,
                px: 1.5,
                py: 1,
                borderBottom: "1px solid",
                borderColor: "divider",
                borderLeft: "3px solid",
                borderLeftColor: active ? color : "transparent",
                cursor: "pointer",
                fontSize: 13.5,
                fontWeight: active ? 600 : 500,
                color: "text.primary",
                opacity: active ? 1 : 0.62,
                bgcolor: active ? stickerWash(key) : "transparent",
                transition: "background-color 140ms ease, opacity 140ms ease",
                "&:last-child": { borderBottom: 0 },
                "&:hover": { bgcolor: active ? stickerWash(key) : "action.hover", opacity: 1 },
                "&:focus-visible": {
                  outline: "2px solid",
                  outlineColor: "text.primary",
                  outlineOffset: -2,
                },
              }}
            >
              <Box
                aria-hidden
                sx={{
                  width: 26,
                  height: 26,
                  flexShrink: 0,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  border: "1px solid",
                  borderColor: "text.primary",
                  borderRadius: 1.5,
                  bgcolor: color,
                  transform: active ? "rotate(-4deg)" : "none",
                  transition: "transform 220ms cubic-bezier(0.34, 1.56, 0.64, 1)",
                }}
              >
                <Icon sx={{ fontSize: 16 }} />
              </Box>
              {label}
            </Box>
          );
        })}
      </Stack>
    </Box>
  );
}
