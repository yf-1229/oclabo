import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import { Box, Button, Container, Stack, Typography } from "@mui/material";
import { PublicNav } from "./PublicNav";
import { navigate } from "./router";

const FEATURES = [
  { title: "ボード", body: "予定・進行中・完了でタスクとファイルを整理。ラベルと自動ラベリング付き。" },
  { title: "決定事項", body: "決めたことを時系列で残し、ピン留めして全員で共有。" },
  { title: "出欠・ログ・議事録", body: "イベントの出欠、LINE 履歴の取り込み、議事録をひとつに。" },
  { title: "グループ", body: "チームごとにデータを分離。ファシリテーターは全グループを横断。" },
];

export function HomePage({ authenticated }: { authenticated: boolean }) {
  return (
    <Box sx={{ minHeight: "100dvh" }}>
      {!authenticated && <PublicNav current="overview" />}
      <Container maxWidth="lg" sx={{ py: { xs: 6, md: 10 } }}>
        <Stack
          spacing={2}
          sx={{ maxWidth: 720, pb: { xs: 4, md: 6 }, borderBottom: "1px solid", borderColor: "divider" }}
        >
          <Typography variant="h3" sx={{ fontSize: { xs: 34, md: 44 }, color: "primary.main" }}>
            oclabo
          </Typography>
          <Typography variant="h4" sx={{ fontSize: { xs: 22, md: 28 } }}>
            OSAKA共創LABO チーム用データ包括管理
          </Typography>
          <Typography variant="body1" color="text.secondary" sx={{ lineHeight: 1.9 }}>
            チームの決定事項・タスク・出欠・共有ファイル・会話ログを一か所で管理します。すべての変更は履歴に残り、
            オーナーは任意の操作をロールバックできます。変更はリアルタイムで全員に同期されます。
          </Typography>
          <Stack direction="row" spacing={1.5} sx={{ pt: 1 }}>
            <Button
              variant="contained"
              size="large"
              endIcon={<ArrowForwardIcon />}
              sx={{ height: 46 }}
              onClick={() => navigate(authenticated ? "/home" : "/login")}
            >
              {authenticated ? "アプリを開く" : "ログイン / 新規登録"}
            </Button>
            <Button
              size="large"
              sx={{ height: 46, color: "text.secondary" }}
              onClick={() => navigate("/preview")}
            >
              プレビューを見る
            </Button>
          </Stack>
        </Stack>

        <Typography variant="h5" sx={{ mt: { xs: 6, md: 9 }, mb: 2, pb: 1, borderBottom: "1px solid", borderColor: "divider" }}>
          使い方
        </Typography>
        <Box
          sx={{
            display: "grid",
            gap: "1px",
            bgcolor: "divider",
            border: "1px solid",
            borderColor: "divider",
            gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
          }}
        >
          {FEATURES.map((feature) => (
            <Box key={feature.title} sx={{ p: 2.5, bgcolor: "background.paper" }}>
              <Typography sx={{ fontSize: 16, fontWeight: 700 }}>{feature.title}</Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75, lineHeight: 1.8 }}>
                {feature.body}
              </Typography>
            </Box>
          ))}
        </Box>

        <Typography variant="body2" color="text.secondary" sx={{ mt: 6, lineHeight: 1.9 }}>
          1. メールアドレスか Google で登録し、確認メールのリンクを開きます。<br />
          2. オーナーが承認すると利用できます。<br />
          3. グループに割り当てられると、そのチームのボードや決定事項を操作できます。
        </Typography>
      </Container>
    </Box>
  );
}
