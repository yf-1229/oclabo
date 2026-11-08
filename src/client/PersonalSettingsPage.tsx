import { Alert, Box, Card, FormControlLabel, Stack, Switch, Typography } from "@mui/material";
import { useState } from "react";
import type { SessionUser } from "../shared/tasks";
import { api } from "./api";
import { PageHeader } from "./PageHeader";

export function PersonalSettingsPage({
  user,
  onUserChanged,
}: {
  user: SessionUser;
  onUserChanged: (user: SessionUser) => void;
}) {
  const [aiEnabled, setAiEnabled] = useState(user.aiEnabled ?? true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function changeAi(next: boolean) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const data = await api<{ user: SessionUser }>("/me", {
        method: "PATCH",
        body: JSON.stringify({ aiEnabled: next }),
      });
      setAiEnabled(data.user.aiEnabled ?? true);
      onUserChanged(data.user);
      setNotice("保存しました");
    } catch {
      setError("保存できませんでした");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Box>
      <PageHeader title="マイ設定" description="自分のアカウントにだけ適用されます" />

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}
      {notice && (
        <Alert severity="success" sx={{ mb: 2 }}>
          {notice}
        </Alert>
      )}

      <Card sx={{ p: 2, maxWidth: 720 }}>
        <FormControlLabel
          sx={{ m: 0, alignItems: "flex-start", gap: 1 }}
          control={
            <Switch
              checked={aiEnabled}
              disabled={busy}
              onChange={(event) => void changeAi(event.target.checked)}
            />
          }
          label={
            <Stack spacing={0.5}>
              <Typography sx={{ fontSize: 16, fontWeight: 600 }}>AIを使う</Typography>
              <Typography variant="body2" color="text.secondary">
                オフにすると go-with-me はキーワード検索だけになり、コピーは手動選択になります。
              </Typography>
            </Stack>
          }
        />
      </Card>
    </Box>
  );
}
