import BlockOutlinedIcon from "@mui/icons-material/BlockOutlined";
import HourglassEmptyOutlinedIcon from "@mui/icons-material/HourglassEmptyOutlined";
import MarkEmailReadOutlinedIcon from "@mui/icons-material/MarkEmailReadOutlined";
import { Box, Button, Stack, Typography } from "@mui/material";
import { useState } from "react";
import type { SessionUser } from "../shared/tasks";
import { authClient } from "./auth-client";

export function StatusPage({
  user,
  onLogout,
  onRefresh,
}: {
  user: SessionUser;
  onLogout: () => void;
  onRefresh: () => void;
}) {
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function resend() {
    setBusy(true);
    const result = await authClient.sendVerificationEmail({
      email: user.email,
      callbackURL: window.location.origin,
    });
    setBusy(false);
    setNotice(
      result.error ? "送信できませんでした。時間をおいて再試行してください。" : "確認メールを送信しました。",
    );
  }

  const unverified = !user.emailVerified;
  const suspended = user.status === "suspended";

  const content = unverified
    ? {
        icon: <MarkEmailReadOutlinedIcon sx={{ fontSize: 30 }} />,
        title: "メールを確認してください",
        body: "このアカウントはメール未確認です。Google でログインし直すか、オーナーに連絡してください。",
      }
    : suspended
      ? {
          icon: <BlockOutlinedIcon sx={{ fontSize: 30 }} />,
          title: "アクセスが停止されています",
          body: "オーナーに利用の再開を依頼してください。",
        }
      : {
          icon: <HourglassEmptyOutlinedIcon sx={{ fontSize: 30 }} />,
          title: "承認待ちです",
          body: "メールの確認が完了しました。オーナーが承認すると利用できるようになります。",
        };

  return (
    <Box sx={{ minHeight: "100dvh", display: "grid", placeItems: "center", p: 3 }}>
      <Box sx={{ width: "100%", maxWidth: 440, textAlign: "center" }}>
        <Box
          sx={{
            width: 60,
            height: 60,
            border: "1px solid",
            borderColor: "divider",
            bgcolor: "background.paper",
            color: "primary.main",
            display: "grid",
            placeItems: "center",
            mx: "auto",
            mb: 2.5,
          }}
        >
          {content.icon}
        </Box>
        <Typography variant="h5" gutterBottom>
          {content.title}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 3, lineHeight: 1.7 }}>
          {content.body}
        </Typography>

        {notice && (
          <Typography variant="body2" color="primary" sx={{ mb: 2 }}>
            {notice}
          </Typography>
        )}

        <Stack spacing={1.5}>
          <Button variant="contained" size="large" onClick={onRefresh} sx={{ height: 44 }}>
            状態を再確認
          </Button>
          {unverified && (
            <Button onClick={resend} disabled={busy} sx={{ color: "text.secondary" }}>
              確認メールを再送
            </Button>
          )}
          <Button onClick={onLogout} sx={{ color: "text.secondary" }}>
            ログアウト
          </Button>
        </Stack>
      </Box>
    </Box>
  );
}
