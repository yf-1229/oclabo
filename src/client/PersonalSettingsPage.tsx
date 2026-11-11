import {
  Alert,
  Box,
  Button,
  Card,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Stack,
  Switch,
  TextField,
  Typography,
} from "@mui/material";
import { useState } from "react";
import type { SessionUser } from "../shared/tasks";
import { api } from "./api";
import { ApiTokensCard } from "./ApiTokensCard";
import { CalendarCard } from "./CalendarCard";
import { describeError } from "./errors";
import { PageHeader } from "./PageHeader";
import { TallyCard } from "./TallyCard";

export function PersonalSettingsPage({
  user,
  version = 0,
  onUserChanged,
}: {
  user: SessionUser;
  version?: number;
  onUserChanged: (user: SessionUser) => void;
}) {
  const [name, setName] = useState(user.name);
  const [aiEnabled, setAiEnabled] = useState(user.aiEnabled ?? true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const isOwner = user.role === "owner";

  function resetFeedback() {
    setError(null);
    setNotice(null);
  }

  async function patchMe(body: { aiEnabled?: boolean; name?: string }) {
    setBusy(true);
    resetFeedback();
    try {
      const data = await api<{ user: SessionUser }>("/me", {
        method: "PATCH",
        body: JSON.stringify(body),
      });
      setAiEnabled(data.user.aiEnabled ?? true);
      onUserChanged(data.user);
      setNotice("保存しました");
    } catch (err) {
      setError(describeError(err, "保存できませんでした"));
    } finally {
      setBusy(false);
    }
  }

  async function changeAi(next: boolean) {
    setAiEnabled(next);
    await patchMe({ aiEnabled: next });
  }

  async function saveName() {
    await patchMe({ name });
  }

  async function deleteAccount() {
    setBusy(true);
    resetFeedback();
    try {
      await api("/me", { method: "DELETE", body: JSON.stringify({ email: user.email }) });
      // セッションはサーバー側で消えているため、アプリを最初から読み込み直す
      window.location.assign("/");
    } catch (err) {
      setError(describeError(err, "アカウントを削除できませんでした"));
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

      <Stack spacing={2} sx={{ maxWidth: 720 }}>
        <Card sx={{ p: 2 }}>
          <Typography sx={{ fontSize: 16, fontWeight: 600, mb: 0.5 }}>プロフィール</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            名前はボードや履歴に表示されます。
          </Typography>
          <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
            <TextField
              label="名前"
              value={name}
              onChange={(event) => setName(event.target.value)}
              slotProps={{ htmlInput: { maxLength: 50 } }}
              fullWidth
              size="small"
              sx={{ maxWidth: 360 }}
            />
            <Button
              variant="outlined"
              disabled={busy || name.trim().length === 0 || name.trim() === user.name}
              onClick={() => void saveName()}
              sx={{ height: 40 }}
            >
              保存
            </Button>
          </Stack>
          <TextField
            label="メールアドレス"
            value={user.email}
            fullWidth
            size="small"
            slotProps={{ input: { readOnly: true } }}
            sx={{ maxWidth: 360, mt: 1.5 }}
          />
        </Card>

        <TallyCard version={version} />
        <CalendarCard version={version} />
        <ApiTokensCard version={version} />

        <Card sx={{ p: 2 }}>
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

        <Card sx={{ p: 2, borderColor: "error.main" }}>
          <Typography sx={{ fontSize: 16, fontWeight: 600, color: "error.main", mb: 0.5 }}>
            危険区域
          </Typography>
          {isOwner ? (
            <Typography variant="body2" color="text.secondary">
              オーナーは削除できません。
            </Typography>
          ) : (
            <>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
                アカウントを削除すると、ログイン手段とグループ所属・通知は消え、名前は「退会したユーザー」になります。
                タスクやファイルなどのコンテンツは残ります。この操作は戻せません。
              </Typography>
              <Button variant="outlined" color="error" onClick={() => setDeleteOpen(true)}>
                アカウントを削除
              </Button>
            </>
          )}
        </Card>
      </Stack>

      <DeleteAccountDialog
        open={deleteOpen}
        email={user.email}
        busy={busy}
        onClose={() => setDeleteOpen(false)}
        onDelete={() => void deleteAccount()}
      />
    </Box>
  );
}

function DeleteAccountDialog({
  open,
  email,
  busy,
  onClose,
  onDelete,
}: {
  open: boolean;
  email: string;
  busy: boolean;
  onClose: () => void;
  onDelete: () => void;
}) {
  const [confirmText, setConfirmText] = useState("");

  const matched = confirmText.trim().toLowerCase() === email.toLowerCase();

  return (
    <Dialog open={open} onClose={busy ? undefined : onClose} fullWidth maxWidth="sm">
      <DialogTitle>アカウントを削除しますか?</DialogTitle>
      <DialogContent>
        <Stack spacing={2}>
          <Typography variant="body2" color="text.secondary">
            確認のため、自分のメールアドレスを入力してください。この操作は取り消せません。
          </Typography>
          <TextField
            label="メールアドレス"
            value={confirmText}
            onChange={(event) => setConfirmText(event.target.value)}
            placeholder={email}
            autoFocus
            fullWidth
            error={confirmText.length > 0 && !matched}
            helperText={confirmText.length > 0 && !matched ? "メールアドレスが一致しません" : ""}
          />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={busy} sx={{ color: "text.secondary" }}>
          キャンセル
        </Button>
        <Button variant="contained" color="error" disabled={!matched || busy} onClick={onDelete}>
          アカウントを削除
        </Button>
      </DialogActions>
    </Dialog>
  );
}
