import { Alert, Box, Button, Paper, Stack, TextField, Typography } from "@mui/material";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { PRODUCT_NAME } from "../shared/brand";
import type { SessionUser } from "../shared/tasks";
import { api, ApiError } from "./api";

type OrgMe = {
  org: { id: string; name: string; description: string | null; inviteCode: string | null } | null;
  membership: { status: string; roleName: string | null } | null;
};

/** 初回ログイン後のオンボーディング。組織を作るか、招待コードで参加する。 */
export function OnboardingPage({
  user,
  onRefresh,
  onLogout,
}: {
  user: SessionUser;
  onRefresh: () => void;
  onLogout: () => void;
}) {
  const pending = user.membershipStatus === "pending";
  const [org, setOrg] = useState<OrgMe["org"]>(null);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await api<OrgMe>("/orgs/me");
      setOrg(data.org);
    } catch {
      // 参加前は組織が無いのが正常。表示だけ諦める。
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function submit(event: FormEvent, action: "create" | "join") {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (action === "create") {
        await api("/orgs", { method: "POST", body: JSON.stringify({ name: name.trim() }) });
      } else {
        await api("/orgs/join", {
          method: "POST",
          body: JSON.stringify({ inviteCode: code.trim() }),
        });
      }
      onRefresh();
    } catch (cause) {
      if (cause instanceof ApiError && cause.code === "invalid_code") {
        setError("招待コードが見つかりません。管理者に確認してください。");
      } else if (cause instanceof ApiError && cause.code === "already_member") {
        setError("すでに組織に参加しています。");
      } else {
        setError(action === "create" ? "組織を作成できませんでした。" : "参加できませんでした。");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Box sx={{ minHeight: "100dvh", display: "grid", placeItems: "center", p: 3 }}>
      <Box sx={{ width: "100%", maxWidth: 620 }}>
        <Box sx={{ textAlign: "center", mb: 4 }}>
          <Typography variant="h3" sx={{ fontSize: 30, color: "primary.main" }}>
            {PRODUCT_NAME}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
            {user.name} さん、ようこそ
          </Typography>
        </Box>

        {pending ? (
          <Paper variant="outlined" sx={{ p: 3 }}>
            <Typography variant="h5" gutterBottom>
              参加申請を承認待ちです
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.8 }}>
              {org ? `${org.name} の Admin が承認すると利用できます。` : "Admin が承認すると利用できます。"}
              承認後に「状態を再確認」を押してください。
            </Typography>
            <Stack direction="row" spacing={1} sx={{ mt: 3 }}>
              <Button variant="contained" onClick={onRefresh}>
                状態を再確認
              </Button>
              <Button onClick={onLogout} sx={{ color: "text.secondary" }}>
                ログアウト
              </Button>
            </Stack>
          </Paper>
        ) : (
          <Stack spacing={2}>
            {error && <Alert severity="error">{error}</Alert>}

            <Paper variant="outlined" sx={{ p: 3 }}>
              <Typography variant="h5" gutterBottom>
                組織を作る
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                あなたが Admin になります。あとからメンバーを招待できます。
              </Typography>
              <Stack
                component="form"
                direction={{ xs: "column", sm: "row" }}
                spacing={1.5}
                onSubmit={(event) => void submit(event, "create")}
              >
                <TextField
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="組織名"
                  size="small"
                  fullWidth
                  slotProps={{ htmlInput: { maxLength: 60, "aria-label": "組織名" } }}
                />
                <Button
                  type="submit"
                  variant="contained"
                  disabled={busy || name.trim().length === 0}
                  sx={{ height: 40, flexShrink: 0 }}
                >
                  作成
                </Button>
              </Stack>
            </Paper>

            <Paper variant="outlined" sx={{ p: 3 }}>
              <Typography variant="h5" gutterBottom>
                招待コードで参加
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                既存の組織の招待コードを入力してください。Admin の承認後に利用できます。
              </Typography>
              <Stack
                component="form"
                direction={{ xs: "column", sm: "row" }}
                spacing={1.5}
                onSubmit={(event) => void submit(event, "join")}
              >
                <TextField
                  value={code}
                  onChange={(event) => setCode(event.target.value.toUpperCase())}
                  placeholder="招待コード"
                  size="small"
                  fullWidth
                  slotProps={{
                    htmlInput: {
                      maxLength: 20,
                      "aria-label": "招待コード",
                      style: { letterSpacing: "0.15em", fontFamily: "monospace" },
                    },
                  }}
                />
                <Button
                  type="submit"
                  variant="outlined"
                  disabled={busy || code.trim().length === 0}
                  sx={{ height: 40, flexShrink: 0 }}
                >
                  参加
                </Button>
              </Stack>
            </Paper>

            <Button onClick={onLogout} sx={{ color: "text.secondary" }}>
              ログアウト
            </Button>
          </Stack>
        )}
      </Box>
    </Box>
  );
}
