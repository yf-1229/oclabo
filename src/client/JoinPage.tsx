import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import GroupsOutlinedIcon from "@mui/icons-material/GroupsOutlined";
import { Box, Button, Container, Paper, Stack, Typography } from "@mui/material";
import { useEffect } from "react";
import { extractInviteCode } from "../shared/orgs";
import { rememberInvite } from "./invite";
import { navigate } from "./router";
import { PublicNav } from "./PublicNav";
import { Sunameri } from "./Sunameri";

/**
 * 招待リンク `/join/:code` の入口。まだログインしていない人に向けて、
 * 参加先と「何のための道具か」を短く示す。ログイン後はコードを覚えたまま
 * オンボーディングへ進み、入力の手間をなくす。
 */
export function JoinPage({ code }: { code: string }) {
  const inviteCode = extractInviteCode(code);

  useEffect(() => {
    if (inviteCode) rememberInvite(inviteCode);
  }, [inviteCode]);

  return (
    <Box sx={{ minHeight: "100dvh" }}>
      <PublicNav current="overview" />
      <Container maxWidth="sm" sx={{ py: { xs: 6, md: 10 } }}>
        <Stack direction="row" spacing={1} sx={{ alignItems: "center", mb: 1 }}>
          <Sunameri />
          <Typography variant="caption" color="text.secondary">
            招待リンク
          </Typography>
        </Stack>
        <Typography variant="h3" sx={{ mb: 1.5, lineHeight: 1.25 }}>
          小さいグループに、
          <br />
          参加する。
        </Typography>
        <Typography variant="body1" color="text.secondary" sx={{ mb: 3, lineHeight: 1.8 }}>
          oclabo は、3〜10 人くらいの集まりのための道具です。決定事項・タスク・出欠・議事録・
          共有ファイルがひとつの場所にまとまり、変更はそのまま履歴に残ります。
        </Typography>

        <Paper variant="outlined" sx={{ p: 2.5, borderRadius: 0 }}>
          {inviteCode ? (
            <Stack spacing={2}>
              <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
                <Box
                  sx={{
                    width: 40,
                    height: 40,
                    display: "grid",
                    placeItems: "center",
                    border: "1px solid",
                    borderColor: "divider",
                  }}
                >
                  <GroupsOutlinedIcon fontSize="small" />
                </Box>
                <Box>
                  <Typography sx={{ fontSize: 13, fontWeight: 700, letterSpacing: "0.04em" }}>
                    招待コード
                  </Typography>
                  <Typography component="code" sx={{ fontFamily: "monospace", fontSize: 16, letterSpacing: "0.12em" }}>
                    {inviteCode}
                  </Typography>
                </Box>
              </Stack>
              <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.7 }}>
                ログインまたは新規登録すると、このコードが入力された状態で参加の画面が開きます。
                グループの設定によっては、承認を待たずにそのまま使い始められます。
              </Typography>
              <Button
                variant="contained"
                size="large"
                endIcon={<ArrowForwardIcon />}
                onClick={() => navigate("/login")}
                sx={{ height: 44 }}
              >
                ログイン / 新規登録して参加
              </Button>
            </Stack>
          ) : (
            <Stack spacing={2}>
              <Typography variant="body2" color="text.secondary">
                招待リンクが正しくありません。リンクを送ってくれた人に、もう一度発行してもらってください。
              </Typography>
              <Button variant="outlined" onClick={() => navigate("/")}>
                概要ページへ
              </Button>
            </Stack>
          )}
        </Paper>

        <Stack spacing={1} sx={{ mt: 3 }}>
          <Typography variant="body2" color="text.secondary">
            グループを作る側なら、ログイン後に「グループを作る」を選ぶだけです。招待リンクは
            メンバー画面からコピーできます。
          </Typography>
          <Button size="small" onClick={() => navigate("/")} sx={{ color: "text.secondary", alignSelf: "flex-start" }}>
            oclabo とは
          </Button>
        </Stack>
      </Container>
    </Box>
  );
}
