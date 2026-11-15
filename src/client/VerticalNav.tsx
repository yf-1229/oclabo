import type HomeOutlinedIcon from "@mui/icons-material/HomeOutlined";
import { Box, Stack } from "@mui/material";

export type NavItem<K extends string> = {
  key: K;
  label: string;
  icon: typeof HomeOutlinedIcon;
};

/** ヘアライン区切りのサイドバー。選択項目はトーン違いの背景で示す。 */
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
                borderLeft: "2px solid",
                borderLeftColor: active ? "primary.main" : "transparent",
                cursor: "pointer",
                fontSize: 13.5,
                fontWeight: active ? 600 : 400,
                color: active ? "text.primary" : "text.secondary",
                bgcolor: active ? "action.selected" : "transparent",
                transition: "background-color 120ms ease, color 120ms ease",
                "&:last-child": { borderBottom: 0 },
                "&:hover": { bgcolor: active ? "action.selected" : "action.hover", color: "text.primary" },
                "&:focus-visible": {
                  outline: "2px solid",
                  outlineColor: "primary.main",
                  outlineOffset: -2,
                },
              }}
            >
              <Icon sx={{ fontSize: 17 }} />
              {label}
            </Box>
          );
        })}
      </Stack>
    </Box>
  );
}
