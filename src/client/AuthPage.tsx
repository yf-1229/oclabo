import { Alert, Box, Button, Divider, Paper, Stack, TextField, Typography } from "@mui/material";
import { useEffect, useState, type FormEvent } from "react";
import { PRODUCT_NAME } from "../shared/brand";
import { authClient } from "./auth-client";
import { LocaleSwitch, useLocale } from "./i18n";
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

/** メール OTP ログイン。初回のメールアドレスはその場でアカウントを作る (オーナー承認待ち)。 */
export function AuthPage({ onAuthenticated }: { onAuthenticated: () => void }) {
  const { t } = useLocale();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  // ?invite=<code> の紹介リンクと手入力の両方を受ける。
  const [invite, setInvite] = useState(() =>
    (new URLSearchParams(window.location.search).get("invite") ?? "").trim().toUpperCase(),
  );
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [resendIn, setResendIn] = useState(0);

  // アカウント作成は better-auth 側なので、招待コードは cookie で渡す。
  // 空なら消す (前のサインアップの値を持ち越さない)。
  function rememberInvite(value: string) {
    const normalized = value.trim().toUpperCase();
    const secure = window.location.protocol === "https:" ? "; Secure" : "";
    const maxAge = normalized ? "Max-Age=600" : "Max-Age=0";
    document.cookie = `oclabo_invite=${encodeURIComponent(normalized)}; Path=/; ${maxAge}; SameSite=Lax${secure}`;
  }

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = window.setInterval(() => setResendIn((seconds) => seconds - 1), 1000);
    return () => window.clearInterval(timer);
  }, [resendIn > 0]);

  async function sendCode(event?: FormEvent) {
    event?.preventDefault();
    if (!email.trim()) return;
    rememberInvite(invite);
    setBusy(true);
    setError(null);
    setNotice(null);
    const result = await authClient.emailOtp.sendVerificationOtp({
      email: email.trim(),
      type: "sign-in",
    });
    setBusy(false);
    if (result.error) {
      setError(t("auth.sendFailed"));
      return;
    }
    setCode("");
    setSent(true);
    setResendIn(60);
    setNotice(t("auth.sentNotice", { email: email.trim() }));
  }

  async function verify(event: FormEvent) {
    event.preventDefault();
    rememberInvite(invite);
    setBusy(true);
    setError(null);
    setNotice(null);
    const result = await authClient.signIn.emailOtp({
      email: email.trim(),
      otp: code.trim(),
    });
    setBusy(false);
    if (result.error) {
      if (result.error.code === "OTP_EXPIRED") {
        setError(t("auth.expired"));
      } else if (result.error.code === "TOO_MANY_ATTEMPTS") {
        setError(t("auth.tooMany"));
      } else {
        setError(t("auth.wrongCode"));
      }
      return;
    }
    rememberInvite("");
    onAuthenticated();
  }

  async function signInGoogle() {
    rememberInvite(invite);
    setBusy(true);
    setError(null);
    const result = await authClient.signIn.social({
      provider: "google",
      callbackURL: window.location.origin,
    });
    setBusy(false);
    if (result.error) setError(result.error.message ?? t("auth.loginFailed"));
  }

  return (
    <Box sx={{ minHeight: "100dvh", display: "grid", placeItems: "center", p: 3 }}>
      <Box sx={{ width: "100%", maxWidth: 400 }}>
        <Box sx={{ display: "flex", justifyContent: "flex-end", mb: 1 }}>
          <LocaleSwitch />
        </Box>
        <Box sx={{ textAlign: "center", mb: 4 }}>
          <Typography variant="h3" sx={{ fontSize: 30, color: "primary.main" }}>
            {PRODUCT_NAME}
          </Typography>
        </Box>

        <Paper
          elevation={0}
          sx={{
            p: { xs: 3, sm: 4 },
            border: "1px solid",
            borderRadius: 1,
            borderColor: "divider",
            borderTop: "3px solid",
            borderTopColor: "primary.main",
          }}
        >
          <Typography variant="h5" sx={{ mb: 2 }}>
            {sent ? t("auth.titleCode") : t("auth.titleLogin")}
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

          {sent ? (
            <Box component="form" onSubmit={verify}>
              <Stack spacing={2}>
                <TextField
                  label={t("auth.codeLabel")}
                  value={code}
                  onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  autoFocus
                  required
                  fullWidth
                  slotProps={{ htmlInput: { pattern: "[0-9]*", inputMode: "numeric" } }}
                  helperText={t("auth.codeSentTo", { email })}
                />
                <Button
                  type="submit"
                  variant="contained"
                  size="large"
                  disabled={busy || code.length !== 6}
                  sx={{ height: 44 }}
                >
                  {t("auth.login")}
                </Button>
                <Button
                  onClick={() => void sendCode()}
                  disabled={busy || resendIn > 0}
                  sx={{ color: "text.secondary" }}
                >
                  {resendIn > 0
                    ? t("auth.resendIn", { seconds: resendIn })
                    : t("auth.resend")}
                </Button>
                <Button
                  onClick={() => {
                    setSent(false);
                    setCode("");
                    setError(null);
                    setNotice(null);
                  }}
                  sx={{ color: "text.secondary" }}
                >
                  {t("auth.changeEmail")}
                </Button>
              </Stack>
            </Box>
          ) : (
            <Box component="form" onSubmit={sendCode}>
              <Stack spacing={2}>
                <TextField
                  label={t("auth.emailLabel")}
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  autoComplete="email"
                  autoFocus
                  required
                  fullWidth
                />
                <TextField
                  label={t("auth.inviteLabel")}
                  value={invite}
                  onChange={(event) => setInvite(event.target.value.toUpperCase())}
                  autoComplete="off"
                  fullWidth
                  helperText={t("auth.inviteHelp")}
                  slotProps={{
                    htmlInput: {
                      maxLength: 40,
                      style: { letterSpacing: "0.15em", fontFamily: "monospace" },
                    },
                  }}
                />
                <Button type="submit" variant="contained" size="large" disabled={busy} sx={{ height: 44 }}>
                  {t("auth.sendCode")}
                </Button>
              </Stack>
            </Box>
          )}

          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ display: "block", mt: 2, lineHeight: 1.6, textAlign: "center" }}
          >
            {sent ? t("auth.captionSent") : t("auth.captionStart")}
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
              {t("auth.google")}
            </Button>
          </Stack>
        </Paper>

        <Box sx={{ textAlign: "center", mt: 2 }}>
          <Button size="small" onClick={() => navigate("/")} sx={{ color: "text.secondary" }}>
            {t("auth.toOverview")}
          </Button>
        </Box>
      </Box>
    </Box>
  );
}
