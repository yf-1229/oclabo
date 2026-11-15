import { Box, Button, Container, Stack, Typography } from "@mui/material";
import { navigate } from "./router";

/** ログアウト状態で表示する上部ナビ。浮いたピルバー。 */
export function PublicNav({ current }: { current: "overview" | "preview" }) {
  return (
    <Box
      component="header"
      sx={{
        position: "sticky",
        top: 0,
        zIndex: 10,
        px: { xs: 1.5, md: 3 },
        pt: { xs: 1, md: 1.5 },
      }}
    >
      <Container maxWidth="lg" sx={{ px: { xs: 1, md: 2 } }}>
        <Stack
          direction="row"
          sx={{
            height: 52,
            alignItems: "center",
            gap: 1,
            bgcolor: "background.paper",
            border: "1px solid",
            borderColor: "text.primary",
            borderRadius: 1600,
            px: 1,
            overflow: "hidden",
          }}
        >
          <Typography
            component="button"
            type="button"
            onClick={() => navigate("/")}
            sx={{
              all: "unset",
              cursor: "pointer",
              px: 1.5,
              fontSize: 17,
              fontWeight: 800,
              color: "primary.main",
              transition: "transform 180ms cubic-bezier(0.34, 1.56, 0.64, 1)",
              "&:hover": { transform: "rotate(-2deg)" },
            }}
          >
            oclabo
          </Typography>
          <Box sx={{ flexGrow: 1 }} />
          <Button
            size="small"
            onClick={() => navigate("/")}
            sx={{
              color: current === "overview" ? "text.primary" : "text.secondary",
              borderColor: current === "overview" ? "text.primary" : "divider",
            }}
          >
            概要
          </Button>
          <Button
            size="small"
            onClick={() => navigate("/preview")}
            sx={{
              color: current === "preview" ? "text.primary" : "text.secondary",
              borderColor: current === "preview" ? "text.primary" : "divider",
            }}
          >
            プレビュー
          </Button>
          <Button size="small" variant="contained" onClick={() => navigate("/login")}>
            ログイン
          </Button>
        </Stack>
      </Container>
    </Box>
  );
}
