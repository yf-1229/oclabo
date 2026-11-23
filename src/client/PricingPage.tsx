import { Box, Button, Container, Divider, Stack, Typography } from "@mui/material";
import { PublicNav } from "./PublicNav";

/**
 * 公開料金ページ。ログイン不要。/pricing。
 * 価格・提供範囲はアプリの実装に合わせ、決済は未実装であることを明記する。
 */

type Plan = {
  name: string;
  price: string;
  unit: string;
  summary: string;
  features: string[];
  highlight?: boolean;
};

const PLANS: Plan[] = [
  {
    name: "Free",
    price: "¥0",
    unit: "",
    summary: "小さなチームが、まずひとつに。",
    features: [
      "5人まで",
      "1グループ",
      "基本機能（ボード、決定事項、出欠、議事録リンク）",
    ],
  },
  {
    name: "Standard",
    price: "¥9,800",
    unit: "/月（組織）",
    summary: "チームの運営をひとつの場所で。",
    features: [
      "30人まで",
      "全機能（カレンダー、繰り返しタスク、横断検索、メールダイジェスト、履歴ロールバック、Web Push）",
      "サポート",
    ],
    highlight: true,
  },
  {
    name: "導入支援",
    price: "¥50,000〜",
    unit: "（一回）",
    summary: "立ち上げを一緒に進めます。",
    features: ["初期設定", "既存データ移行", "メンバー招待", "研修1回"],
  },
  {
    name: "追加研修",
    price: "¥30,000",
    unit: "/回",
    summary: "操作の定着までサポートします。",
    features: ["研修1回"],
  },
];

const NOTES = [
  "価格はすべて税別です。",
  "お支払いは請求書（銀行振込）で承ります。",
  "決済システムは未実装です。お申し込み・ご相談は X の DM からお願いします。",
  "解約はいつでも可能です。",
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
          PRICING
        </Typography>
        <Typography variant="h3" component="h1" sx={{ mt: 0.5, mb: 1 }}>
          料金プラン
        </Typography>
        <Typography variant="body1" color="text.secondary" sx={{ maxWidth: 640 }}>
          oclabo は、チームの決定事項・タスク・出欠・ファイル・議事録をひとつにまとめる
          データ包括管理システムです。使い方に合わせてプランを選べます。
        </Typography>

        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" },
            gap: 2,
            mt: { xs: 4, md: 6 },
          }}
        >
          {PLANS.map((plan) => (
            <Box
              component="section"
              key={plan.name}
              sx={{
                p: { xs: 2.5, md: 3 },
                bgcolor: "background.paper",
                border: "1px solid",
                borderColor: plan.highlight ? "text.primary" : "divider",
              }}
            >
              <Stack direction="row" spacing={1} sx={{ alignItems: "center", mb: 1.5 }}>
                <Typography variant="h6">{plan.name}</Typography>
                {plan.highlight && (
                  <Typography variant="caption" sx={{ color: "text.secondary" }}>
                    組織向け
                  </Typography>
                )}
                <Box sx={{ flexGrow: 1 }} />
                <Typography variant="caption" color="text.secondary">
                  税別
                </Typography>
              </Stack>
              <Stack direction="row" spacing={0.5} sx={{ alignItems: "baseline", mb: 1 }}>
                <Typography
                  sx={{ fontSize: { xs: 28, md: 32 }, fontWeight: 600, letterSpacing: "-0.02em" }}
                >
                  {plan.price}
                </Typography>
                {plan.unit && (
                  <Typography variant="body2" color="text.secondary">
                    {plan.unit}
                  </Typography>
                )}
              </Stack>
              <Typography variant="body2" color="text.secondary">
                {plan.summary}
              </Typography>
              <Divider sx={{ my: 2 }} />
              <Box component="ul" sx={{ m: 0, pl: 0, listStyle: "none" }}>
                {plan.features.map((feature) => (
                  <Stack
                    component="li"
                    key={feature}
                    direction="row"
                    spacing={1}
                    sx={{ alignItems: "flex-start", mb: 1 }}
                  >
                    <Typography aria-hidden sx={{ color: "text.disabled", lineHeight: 1.5 }}>
                      —
                    </Typography>
                    <Typography variant="body2">{feature}</Typography>
                  </Stack>
                ))}
              </Box>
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
          <Typography variant="h6" sx={{ mb: 1.5 }}>
            お支払い・契約について
          </Typography>
          <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
            {NOTES.map((note) => (
              <Typography component="li" key={note} variant="body2" color="text.secondary" sx={{ mb: 0.75 }}>
                {note}
              </Typography>
            ))}
          </Box>
        </Box>

        <Stack spacing={1} sx={{ mt: 4, alignItems: "flex-start" }}>
          <Button
            variant="contained"
            size="large"
            href="https://x.com/branc_head"
            target="_blank"
            rel="noreferrer"
          >
            相談する
          </Button>
          <Typography variant="caption" color="text.secondary">
            X の DM で、プラン選びや導入のご相談を承ります。
          </Typography>
        </Stack>
      </Container>
    </Box>
  );
}
