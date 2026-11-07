import { Box, Button, Container, Stack, Typography } from "@mui/material";
import { navigate } from "./router";

/** ログアウト状態で表示する上部ナビ。 */
export function PublicNav({ current }: { current: "overview" | "preview" }) {
  return (
    <Box
      component="header"
      sx={{
        position: "sticky",
        top: 0,
        zIndex: 10,
        bgcolor: "background.paper",
        borderBottom: "1px solid",
        borderColor: "divider",
      }}
    >
      <Container maxWidth="lg">
        <Stack direction="row" sx={{ height: 56, alignItems: "center", gap: 1 }}>
          <Typography
            component="button"
            type="button"
            onClick={() => navigate("/")}
            sx={{
              all: "unset",
              cursor: "pointer",
              fontSize: 17,
              fontWeight: 800,
              color: "primary.main",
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
