import { Box, Typography } from "@mui/material";
import type { ReactNode } from "react";
import { stickerColor } from "./theme";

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
        mb: 3,
        display: "flex",
        flexDirection: { xs: "column", md: "row" },
        alignItems: { xs: "stretch", md: "flex-end" },
        gap: 1,
      }}
    >
      <Box sx={{ flexGrow: 1, minWidth: 0 }}>
        <Box
          aria-hidden
          sx={{
            width: 18,
            height: 18,
            mb: 1,
            borderRadius: "50%",
            bgcolor: stickerColor(title),
            border: "1px solid",
            borderColor: "text.primary",
            transform: "rotate(-8deg)",
            transition: "transform 220ms cubic-bezier(0.34, 1.56, 0.64, 1)",
            "&:hover": { transform: "rotate(8deg) scale(1.15)" },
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
            alignItems: "center",
            justifyContent: { xs: "flex-start", md: "flex-end" },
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
