import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import {
  Box,
  Button,
  Container,
  Divider,
  Stack,
  Typography,
} from "@mui/material";
import { PRODUCT_NAME } from "../shared/brand";
import { DOCS_SECTIONS } from "../shared/docs";
import { PublicNav } from "./PublicNav";
import { navigate } from "./router";

/**
 * 機能ガイド。/docs で公開し、ログイン前は公開ナビ、ログイン後はアプリの
 * ヘッダー付きで表示する。内容は shared/docs.ts が正。
 */
export function DocsPage({ authenticated }: { authenticated: boolean }) {
  return (
    <Box sx={{ minHeight: "100dvh" }}>
      {!authenticated && <PublicNav current="docs" />}
      <Container maxWidth="lg" sx={{ py: { xs: 4, md: 6 } }}>
        <Button
          size="small"
          startIcon={<ArrowBackIcon />}
          onClick={() => navigate(authenticated ? "/home" : "/")}
          sx={{ color: "text.secondary", mb: 2 }}
        >
          {authenticated ? "ホームに戻る" : "概要に戻る"}
        </Button>
        <Typography variant="h4" sx={{ mb: 1 }}>
          使い方
        </Typography>
        <Typography variant="body1" color="text.secondary" sx={{ maxWidth: 720 }}>
          {PRODUCT_NAME} の最新機能をまとめました。カレンダー、繰り返しタスク、テンプレート、自動化、
          保存ビュー、メールダイジェスト、横断検索まで、画面ごとの使い方を説明します。
        </Typography>

        <Divider sx={{ my: 3 }} />

        <Box sx={{ display: { xs: "block", md: "flex" }, gap: 5, alignItems: "flex-start" }}>
          <Box
            component="nav"
            aria-label="目次"
            sx={{
              display: { xs: "none", md: "block" },
              width: 220,
              flexShrink: 0,
              position: "sticky",
              top: 76,
            }}
          >
            <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>
              目次
            </Typography>
            <Stack spacing={0.25} sx={{ mt: 1 }}>
              {DOCS_SECTIONS.map((section, index) => (
                <Typography
                  key={section.id}
                  component="a"
                  href={`#${section.id}`}
                  variant="body2"
                  sx={{
                    color: "text.secondary",
                    textDecoration: "none",
                    py: 0.25,
                    "&:hover": { color: "text.primary" },
                  }}
                >
                  {String(index + 1).padStart(2, "0")} {section.title}
                </Typography>
              ))}
            </Stack>
          </Box>

          <Box sx={{ flexGrow: 1, minWidth: 0 }}>
            <Stack spacing={{ xs: 4, md: 5 }}>
              {DOCS_SECTIONS.map((section, index) => (
                <Box
                  component="section"
                  key={section.id}
                  id={section.id}
                  sx={{ scrollMarginTop: 76 }}
                >
                  <Stack direction="row" spacing={1.5} sx={{ alignItems: "baseline", mb: 0.75 }}>
                    <Typography
                      sx={{
                        fontSize: 13,
                        fontWeight: 700,
                        color: "text.secondary",
                        letterSpacing: "0.08em",
                      }}
                    >
                      {String(index + 1).padStart(2, "0")}
                    </Typography>
                    <Typography variant="h6">{section.title}</Typography>
                  </Stack>
                  <Typography variant="body2" color="text.secondary" sx={{ mb: 1.25 }}>
                    {section.summary}
                  </Typography>
                  <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
                    {section.points.map((point) => (
                      <Typography
                        key={point}
                        component="li"
                        variant="body2"
                        sx={{ mb: 0.5, lineHeight: 1.7 }}
                      >
                        {point}
                      </Typography>
                    ))}
                  </Box>
                  {section.link && authenticated && (
                    <Button
                      size="small"
                      onClick={() => navigate(section.link!.href)}
                      sx={{ mt: 1 }}
                    >
                      {section.link.label} →
                    </Button>
                  )}
                </Box>
              ))}
            </Stack>
          </Box>
        </Box>
      </Container>
    </Box>
  );
}
