import { Alert, Box, Button, Divider, Paper, Stack, TextField, Typography } from "@mui/material";
import { useState, type FormEvent } from "react";
import { authClient } from "./auth-client";
import { navigate } from "./router";

function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" width={18} height={18} aria-hidden focusable="false">
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}

export function AuthPage({ onAuthenticated }: { onAuthenticated: () => void }) {
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (mode === "signin") {
        const result = await authClient.signIn.email({
          email,
          password,
          callbackURL: window.location.origin,
        });
        if (result.error) {
          setError(
            result.error.code === "EMAIL_NOT_VERIFIED"
              ? "メール未確認です。確認リンクを開いてから再度ログインしてください。"
              : "メールアドレスまたはパスワードが違います。",
          );
          return;
        }
        onAuthenticated();
      } else {
        const result = await authClient.signUp.email({
          email,
          password,
          name: email.split("@")[0] || email,
          callbackURL: window.location.origin,
        });
        if (result.error) {
          setError("登録できませんでした。パスワードは8文字以上にしてください。");
          return;
        }
        setNotice("確認メールを送信しました。メール内のリンクを開いてください。");
        setMode("signin");
      }
    } catch {
      setError("通信に失敗しました。時間をおいて再試行してください。");
    } finally {
      setBusy(false);
    }
  }

  async function signInGoogle() {
    setBusy(true);
    setError(null);
    const result = await authClient.signIn.social({
      provider: "google",
      callbackURL: window.location.origin,
    });
    setBusy(false);
    if (result.error) setError(result.error.message ?? "ログインに失敗しました");
  }

  return (
    <Box sx={{ minHeight: "100dvh", display: "grid", placeItems: "center", p: 3 }}>
      <Box sx={{ width: "100%", maxWidth: 400 }}>
        <Box sx={{ textAlign: "center", mb: 4 }}>
          <Typography variant="h3" sx={{ fontSize: 30, color: "primary.main" }}>
            oclabo
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            OSAKA共創LABO チームワークスペース
          </Typography>
        </Box>

        <Paper
          elevation={0}
          sx={{
            p: { xs: 3, sm: 4 },
            border: "1px solid",
            borderColor: "divider",
            borderTop: "3px solid",
            borderTopColor: "primary.main",
          }}
        >
          <Typography variant="h5" sx={{ mb: 2 }}>
            {mode === "signin" ? "ログイン" : "新規登録"}
          </Typography>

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

          <Box component="form" onSubmit={submit}>
            <Stack spacing={2}>
              <TextField
                label="メールアドレス"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                autoComplete="email"
                required
                fullWidth
              />
              <TextField
                label="パスワード"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete={mode === "signin" ? "current-password" : "new-password"}
                required
                fullWidth
                helperText={mode === "signup" ? "8文字以上" : undefined}
              />
              <Button type="submit" variant="contained" size="large" disabled={busy} sx={{ height: 44 }}>
                {mode === "signin" ? "ログイン" : "登録"}
              </Button>
            </Stack>
          </Box>

          <Typography variant="body2" color="text.secondary" sx={{ mt: 2, textAlign: "center" }}>
            {mode === "signin" ? "アカウントをお持ちでない方は" : "すでにアカウントをお持ちの方は"}
            <Button
              size="small"
              onClick={() => {
                setMode(mode === "signin" ? "signup" : "signin");
                setError(null);
                setNotice(null);
              }}
              sx={{ minWidth: 0, border: 0, borderBottom: "1px solid", borderColor: "divider", px: 0.5 }}
            >
              {mode === "signin" ? "新規登録" : "ログイン"}
            </Button>
          </Typography>

          <Divider sx={{ my: 2.5 }} />

          <Stack spacing={1.5}>
            <Button
              variant="outlined"
              size="large"
              disabled={busy}
              onClick={() => void signInGoogle()}
              startIcon={<GoogleMark />}
              sx={{
                height: 44,
                fontWeight: 600,
                bgcolor: "background.paper",
                color: "text.primary",
                borderColor: "divider",
                "&:hover": { bgcolor: "action.hover", borderColor: "text.disabled" },
              }}
              fullWidth
            >
              Google でログイン
            </Button>
          </Stack>

          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ display: "block", mt: 2.5, lineHeight: 1.6, textAlign: "center" }}
          >
            初回はオーナーの承認後に利用できます。
          </Typography>
        </Paper>

        <Box sx={{ textAlign: "center", mt: 2 }}>
          <Button size="small" onClick={() => navigate("/")} sx={{ color: "text.secondary" }}>
            概要ページへ
          </Button>
        </Box>
      </Box>
    </Box>
  );
}
