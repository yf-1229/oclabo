import BrightnessAutoIcon from "@mui/icons-material/BrightnessAuto";
import DarkModeOutlinedIcon from "@mui/icons-material/DarkModeOutlined";
import LightModeOutlinedIcon from "@mui/icons-material/LightModeOutlined";
import { Box, IconButton } from "@mui/material";
import { useColorScheme } from "@mui/material/styles";

const OPTIONS = [
  { value: "system", label: "システム", icon: <BrightnessAutoIcon fontSize="small" /> },
  { value: "light", label: "ライト", icon: <LightModeOutlinedIcon fontSize="small" /> },
  { value: "dark", label: "ダーク", icon: <DarkModeOutlinedIcon fontSize="small" /> },
] as const;

export function ModeToggle() {
  const { mode, setMode } = useColorScheme();
  if (!mode) return null;

  return (
    <Box
      role="group"
      aria-label="表示モード"
      sx={{
        display: "inline-flex",
        border: "1px solid",
        borderColor: "divider",
        bgcolor: "background.paper",
      }}
    >
      {OPTIONS.map((option, index) => {
        const selected = mode === option.value;
        return (
          <IconButton
            key={option.value}
            size="small"
            aria-label={option.label}
            aria-pressed={selected}
            onClick={() => setMode(option.value)}
            sx={{
              width: 26,
              height: 26,
              borderRadius: 0,
              border: 0,
              borderLeft: index === 0 ? 0 : "1px solid",
              borderColor: "divider",
              color: selected ? "background.default" : "text.secondary",
              bgcolor: selected ? "text.primary" : "transparent",
              "&:hover": { bgcolor: selected ? "text.primary" : "action.hover" },
            }}
          >
            {option.icon}
          </IconButton>
        );
      })}
    </Box>
  );
}
