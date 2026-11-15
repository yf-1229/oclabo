import { Box, Typography } from "@mui/material";
import type { ReactNode } from "react";

export function PageHeader({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <Box
      sx={{
        mx: { xs: -2, md: -4 },
        mb: 3,
        display: "flex",
        flexDirection: { xs: "column", md: "row" },
        alignItems: "stretch",
        borderBottom: "1px solid",
        borderColor: "divider",
      }}
    >
      <Box sx={{ flexGrow: 1, minWidth: 0, px: { xs: 2, md: 4 }, pb: 2 }}>
        <Box
          aria-hidden
          sx={{
            width: 18,
            height: 18,
            mb: 1,
            borderRadius: "50%",
            bgcolor: "#ffd731",
            border: "1px solid",
            borderColor: "text.primary",
            transform: "rotate(-8deg)",
          }}
        />
        <Typography variant="h3">{title}</Typography>
        {description && (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            {description}
          </Typography>
        )}
      </Box>
      {action && (
        <Box
          sx={{
            display: "flex",
            flexWrap: "wrap",
            rowGap: 1,
            alignItems: "flex-end",
            justifyContent: { xs: "flex-end", md: "flex-start" },
            px: { xs: 2, md: 3 },
            pt: { xs: 1, md: 0 },
            borderTop: { xs: "1px solid", md: 0 },
            borderLeft: { xs: 0, md: "1px solid" },
            borderColor: "divider",
            // ボタン下辺は帯の罫線に譲る (横罫線が画面端まで続く)
            "& .MuiButton-root.MuiButton-outlined, & .MuiButton-root.MuiButton-contained, & .MuiButton-root.MuiButton-text":
              { borderBottom: "none", flexShrink: 0 },
            "& [role='tablist']": { borderBottom: "none" },
          }}
        >
          {action}
        </Box>
      )}
    </Box>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <Box
      sx={{
        px: 2,
        py: 2,
        border: "1px solid",
        borderRadius: 1,
        borderColor: "divider",
        color: "text.secondary",
      }}
    >
      <Typography variant="body2">{children}</Typography>
    </Box>
  );
}
