import { Box, keyframes } from "@mui/material";
import { useSyncExternalStore } from "react";
import { isBusy, subscribeBusy } from "./busy";

export const SUNAMERI_COLORS = { d: "#1E3A8A", m: "#2563EB", l: "#93C5FD" } as const;

/** 16x12 pixel sprite: `.` transparent, `d` dark, `m` mid, `l` light. */
export const SUNAMERI_FRAMES = {
  idle: [
    "................",
    "................",
    ".........dd.....",
    "........dmmd....",
    ".......dmmmmd...",
    "..d...dmmmmmmd..",
    ".ddd.dmmmmmmmd..",
    "..d.dmmmmmmmmd..",
    "....dmmmmmmmd...",
    "....dlllllld....",
    ".....dllld......",
    "................",
  ],
  swim: [
    "................",
    "................",
    ".........dd.....",
    "........dmmd....",
    ".......dmmmmd...",
    ".d....dmmmmmmd..",
    "ddd..dmmmmmmmd..",
    ".d..dmmmmmmmmd..",
    "....dmmmmmmmd...",
    "....dlllllld....",
    ".....dllld......",
    "................",
  ],
};

const float = keyframes`
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-2px); }
`;

const swim = keyframes`
  0%, 100% { transform: translateY(0) rotate(-3deg); }
  50% { transform: translateY(-3px) rotate(3deg); }
`;

/** ヘッダー常駐のドット絵スナメリ。API 通信中は速く揺れる。 */
export function Sunameri() {
  const busy = useSyncExternalStore(subscribeBusy, isBusy);
  const frame = busy ? SUNAMERI_FRAMES.swim : SUNAMERI_FRAMES.idle;

  return (
    <Box
      component="span"
      role="img"
      aria-label="スナメリ"
      sx={{
        display: "inline-block",
        width: 32,
        height: 24,
        animation: `${busy ? swim : float} ${busy ? "500ms" : "2400ms"} ease-in-out infinite`,
      }}
    >
      <Box
        component="span"
        sx={{
          display: "grid",
          gridTemplateColumns: "repeat(16, 2px)",
          gridTemplateRows: "repeat(12, 2px)",
          width: 32,
          height: 24,
        }}
      >
        {frame.flatMap((row, y) =>
          [...row].map((cell, x) => (
            <Box
              component="span"
              key={`${y}-${x}`}
              sx={{
                width: 2,
                height: 2,
                bgcolor: cell === "." ? "transparent" : SUNAMERI_COLORS[cell as "d" | "m" | "l"],
              }}
            />
          )),
        )}
      </Box>
    </Box>
  );
}
