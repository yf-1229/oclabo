import type { ReactNode } from "react";
import { Box, Typography } from "@mui/material";

/** 角型の入力。PropertyGrid のセル内で使うことを想定。 */
export const boxedInput = {
  "& .MuiInputLabel-root": { display: "none" },
  "& .MuiOutlinedInput-root": {
    borderRadius: 0,
    minHeight: 34,
    "& .MuiOutlinedInput-notchedOutline": { borderColor: "divider" },
  },
} as const;

export type PropertyCell = {
  caption?: string;
  content: ReactNode;
  /** グリッドの列数をまたぐ幅 (既定 1)。 */
  span?: number;
};

/** 属性 (期限・優先度など) を一つの罫線グリッドに並べる。全タブで同じ見た目にするための共有コンポーネント。 */
export function PropertyGrid({ columns = 2, cells }: { columns?: number; cells: PropertyCell[] }) {
  return (
    <Box
      sx={{
        borderTop: "1px solid",
        borderLeft: "1px solid",
        borderColor: "divider",
        display: "grid",
        gridTemplateColumns: `repeat(${columns}, 1fr)`,
      }}
    >
      {cells.map((cell, index) => (
        <Box
          key={index}
          sx={{
            borderRight: "1px solid",
            borderBottom: "1px solid",
            borderColor: "divider",
            p: 1.25,
            gridColumn: `span ${cell.span ?? 1}`,
          }}
        >
          {cell.caption && (
            <Typography
              variant="caption"
              color="text.secondary"
              sx={{ fontWeight: 600, display: "block", mb: 0.75 }}
            >
              {cell.caption}
            </Typography>
          )}
          {cell.content}
        </Box>
      ))}
    </Box>
  );
}
