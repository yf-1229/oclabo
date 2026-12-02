import { Box, Button, Container, Divider, Stack, Typography } from "@mui/material";
import { PRODUCT_NAME } from "../shared/brand";
import { PublicNav } from "./PublicNav";

/**
 * 公開の無料βページ。ログイン不要。/pricing。
 * 2027年12月までの無料βであることと、正式版の予定だけを載せる。
 */

const FACTS = [
  {
    label: "期間",
    value: "2027年12月まで",
    body: "期間中は、すべて無料で利用できます。",
  },
  {
    label: "募集枠",
    value: "先着5組織",
    body: "先着5組織に達し次第、受付を終了します。",
  },
  {
    label: "機能",
    value: "全機能",
    body: "ボード、決定事項、出欠、議事録、カレンダー、繰り返しタスク、横断検索、メールダイジェスト、Web Push などを利用できます。",
  },
];

export function PricingPage() {
  return (
    <Box sx={{ minHeight: "100dvh" }}>
      <PublicNav current="pricing" />
      <Container maxWidth="lg" sx={{ py: { xs: 5, md: 8 } }}>
        <Typography
          variant="caption"
          sx={{ letterSpacing: "0.08em", fontWeight: 700, color: "text.secondary" }}
        >
          FREE BETA
        </Typography>
        <Typography variant="h3" component="h1" sx={{ mt: 0.5, mb: 1 }}>
          無料β
        </Typography>
        <Typography variant="body1" color="text.secondary" sx={{ maxWidth: 640 }}>
          {PRODUCT_NAME} は現在、無料βとして公開しています。2027年12月までの間、
          すべての機能を無料でご利用いただけます。
        </Typography>

        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "1fr", md: "repeat(3, 1fr)" },
            gap: 2,
            mt: { xs: 4, md: 6 },
          }}
        >
          {FACTS.map((fact) => (
            <Box
              component="section"
              key={fact.label}
              sx={{
                p: { xs: 2.5, md: 3 },
                bgcolor: "background.paper",
                border: "1px solid",
                borderColor: "divider",
              }}
            >
              <Typography
                variant="caption"
                sx={{ letterSpacing: "0.06em", fontWeight: 700, color: "text.secondary" }}
              >
                {fact.label}
              </Typography>
              <Typography
                sx={{ mt: 0.5, mb: 1, fontSize: { xs: 22, md: 24 }, fontWeight: 600, letterSpacing: "-0.02em" }}
              >
                {fact.value}
              </Typography>
              <Divider sx={{ mb: 1.5 }} />
              <Typography variant="body2" color="text.secondary">
                {fact.body}
              </Typography>
            </Box>
          ))}
        </Box>

        <Box
          sx={{
            mt: { xs: 4, md: 6 },
            p: { xs: 2.5, md: 3 },
            bgcolor: "background.paper",
            border: "1px solid",
            borderColor: "divider",
          }}
        >
          <Typography variant="h6" sx={{ mb: 1 }}>
            正式版について
          </Typography>
          <Typography variant="body2" color="text.secondary">
            正式版は2027年12月以降に提供予定です。β期間中は、上記の期間と枠の範囲で無料のまま運営します。
          </Typography>
        </Box>

        <Box
          sx={{
            mt: { xs: 2, md: 3 },
            p: { xs: 2.5, md: 3 },
            bgcolor: "background.paper",
            border: "1px solid",
            borderColor: "text.primary",
          }}
        >
          <Typography variant="h6" sx={{ mb: 0.5 }}>
            無料βに参加する
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            参加のご相談は、メールまたは X の DM でお願いします。
          </Typography>
          <Stack direction="row" spacing={1.5} sx={{ flexWrap: "wrap", rowGap: 1 }}>
            <Button variant="contained" href="mailto:branchead@zohomail.jp">
              メールで相談
            </Button>
            <Button variant="outlined" href="https://x.com/branc_head" target="_blank" rel="noreferrer">
              X の DM
            </Button>
          </Stack>
          <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1.5 }}>
            branchead@zohomail.jp / @branc_head
          </Typography>
        </Box>
      </Container>
    </Box>
  );
}
