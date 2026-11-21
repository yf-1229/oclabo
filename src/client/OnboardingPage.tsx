import {
  Alert,
  Box,
  Button,
  Card,
  Divider,
  Paper,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import HourglassEmptyOutlinedIcon from "@mui/icons-material/HourglassEmptyOutlined";
import BlockOutlinedIcon from "@mui/icons-material/BlockOutlined";
import { useEffect, useState, type FormEvent } from "react";
import { extractInviteCode, type MyOrg } from "../shared/orgs";
import type { SessionUser } from "../shared/tasks";
import { api, ApiError } from "./api";
import { describeError } from "./errors";
import { clearInvite, peekInvite } from "./invite";
import { DeleteAccountDialog } from "./PersonalSettingsPage";

/**
 * 初回ログイン後のオンボーディング。
 * 組織を作るか、招待コードで既存の組織に参加するかを選ぶ。
 * 参加は管理者の承認待ちになる。
 */
const noop = () => undefined;

/** 承認や停止解除を待つ間、`/api/me` を取り直して自動で切り替える。 */
function useRefreshWhileWaiting(onChanged: () => Promise<void> | void) {
  useEffect(() => {
    const timer = window.setInterval(() => void onChanged(), 15000);
    return () => window.clearInterval(timer);
  }, [onChanged]);
}

/** オンボーディング中でも完全に退会できるようにするための小さな導線。 */
function useAccountDeletion() {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove(email: string) {
    setBusy(true);
    setError(null);
    try {
      await api("/me", { method: "DELETE", body: JSON.stringify({ email }) });
      window.location.assign("/");
    } catch (caught) {
      setError(describeError(caught, "アカウントを削除できませんでした"));
      setBusy(false);
      setOpen(false);
    }
  }

  return { open, setOpen, busy, error, remove };
}

function DeleteAccountLink({ email }: { email: string }) {
  const { open, setOpen, busy, error, remove } = useAccountDeletion();
  return (
    <>
      {error && (
        <Alert severity="error" sx={{ mt: 1.5, textAlign: "left" }}>
          {error}
        </Alert>
      )}
      <Button onClick={() => setOpen(true)} sx={{ color: "text.secondary", fontSize: 13 }}>
        アカウントを削除
      </Button>
      <DeleteAccountDialog
        open={open}
        email={email}
        busy={busy}
        onClose={() => setOpen(false)}
        onDelete={() => void remove(email)}
      />
    </>
  );
}

export function OnboardingPage({
  user,
  org,
  initialInviteCode = null,
  onChanged,
  onLogout,
}: {
  user: SessionUser;
  org: MyOrg | null;
  /** 招待リンク (`/join/:code`) から来たときのコード。 */
  initialInviteCode?: string | null;
  onChanged: () => Promise<void> | void;
  onLogout: () => void;
}) {
  const waiting = org?.membership.status === "pending" || org?.membership.status === "suspended";
  useRefreshWhileWaiting(waiting ? onChanged : noop);

  if (org && org.membership.status === "pending") {
    return (
      <WaitingScreen
        title="承認待ちです"
        subtitle={`「${org.org.name}」への参加リクエストを送りました。`}
        tone="warning"
        icon={<HourglassEmptyOutlinedIcon sx={{ fontSize: 30 }} />}
        body="グループの管理者が承認すると利用できるようになります。承認されるとこの画面は自動で切り替わります (15 秒ほど待つか、下のボタンで再確認してください)。"
        onChanged={onChanged}
        onLogout={onLogout}
        cancelLabel="参加リクエストを取り消す"
        email={user.email}
      />
    );
  }

  if (org && org.membership.status === "suspended") {
    return (
      <WaitingScreen
        title="このグループの利用が停止されています"
        subtitle={org.org.name}
        tone="error"
        icon={<BlockOutlinedIcon sx={{ fontSize: 30 }} />}
        body="グループの管理者に利用の再開を依頼してください。承認されるとこの画面は自動で切り替わります。"
        onChanged={onChanged}
        onLogout={onLogout}
        cancelLabel="このグループから退出する"
        email={user.email}
      />
    );
  }

  return (
    <OnboardingChooser
      user={user}
      initialInviteCode={initialInviteCode}
      onChanged={onChanged}
      onLogout={onLogout}
    />
  );
}

/** 承認待ち・停止中の画面。状態の再確認と、所属の取り消しを出す。 */
function WaitingScreen({
  title,
  subtitle,
  body,
  tone,
  icon,
  onChanged,
  onLogout,
  cancelLabel,
  email,
}: {
  title: string;
  subtitle: string;
  body: string;
  tone: "warning" | "error";
  icon: React.ReactNode;
  onChanged: () => Promise<void> | void;
  onLogout: () => void;
  cancelLabel: string;
  email: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  async function cancel() {
    setBusy(true);
    setError(null);
    try {
      await api("/orgs/me/membership", { method: "DELETE" });
      setConfirming(false);
      await onChanged();
    } catch (caught) {
      const code = caught instanceof ApiError ? caught.code : "request_failed";
      setError(
        code === "last_admin"
          ? "グループの最後の管理者は退出できません。先に別の人を Admin にするか、グループ設定からグループを削除してください。"
          : "操作できませんでした。時間をおいて再試行してください。",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell title={title} subtitle={subtitle}>
      <Box
        sx={{
          width: 60,
          height: 60,
          border: "1px solid",
          borderColor: "divider",
          bgcolor: "background.paper",
          color: tone === "warning" ? "warning.main" : "error.main",
          display: "grid",
          placeItems: "center",
          mx: "auto",
          mb: 2.5,
        }}
      >
        {icon}
      </Box>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 3, lineHeight: 1.7 }}>
        {body}
      </Typography>
      {error && (
        <Alert severity="error" sx={{ mb: 2, textAlign: "left" }}>
          {error}
        </Alert>
      )}
      <Stack spacing={1.5}>
        <Button variant="contained" size="large" onClick={() => void onChanged()} sx={{ height: 44 }}>
          状態を再確認
        </Button>
        {confirming ? (
          <Stack direction="row" spacing={1}>
            <Button
              variant="outlined"
              color="error"
              onClick={() => void cancel()}
              disabled={busy}
              sx={{ flexGrow: 1 }}
            >
              実行する
            </Button>
            <Button onClick={() => setConfirming(false)} disabled={busy} sx={{ color: "text.secondary" }}>
              やめる
            </Button>
          </Stack>
        ) : (
          <Button onClick={() => setConfirming(true)} disabled={busy} sx={{ color: "text.secondary" }}>
            {cancelLabel}
          </Button>
        )}
        <Button onClick={onLogout} sx={{ color: "text.secondary" }}>
          ログアウト
        </Button>
        <DeleteAccountLink email={email} />
      </Stack>
    </Shell>
  );
}

function OnboardingChooser({
  user,
  initialInviteCode = null,
  onChanged,
  onLogout,
}: {
  user: SessionUser;
  initialInviteCode?: string | null;
  onChanged: () => Promise<void> | void;
  onLogout: () => void;
}) {
  // 招待リンク / ログイン前に入力されたコードを引き継ぐ。あれば参加の入力から始める。
  const [mode, setMode] = useState<"create" | "join">(() =>
    extractInviteCode(initialInviteCode ?? "") ?? peekInvite() ? "join" : "create",
  );
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [inviteCode, setInviteCode] = useState(
    () => extractInviteCode(initialInviteCode ?? "") ?? peekInvite() ?? "",
  );
  const [inviteInfo, setInviteInfo] = useState<{ orgName: string; autoApproved: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 入力されたコードの参加先を下見して、「◯◯に参加します」と出せるようにする。
  useEffect(() => {
    const code = extractInviteCode(inviteCode);
    if (!code) {
      setInviteInfo(null);
      return;
    }
    let alive = true;
    const timer = window.setTimeout(() => {
      api<{ orgName: string; autoApproved: boolean }>(`/orgs/invite/${encodeURIComponent(code)}`)
        .then((data) => {
          if (alive) setInviteInfo(data);
        })
        .catch(() => {
          if (alive) setInviteInfo(null);
        });
    }, 350);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [inviteCode]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === "create") {
        await api("/orgs", {
          method: "POST",
          body: JSON.stringify({ name: name.trim(), description: description.trim() || null }),
        });
        clearInvite();
      } else {
        await api("/orgs/join", {
          method: "POST",
          body: JSON.stringify({ inviteCode: inviteCode.trim() }),
        });
        clearInvite();
      }
      await onChanged();
    } catch (caught) {
      const code = caught instanceof ApiError ? caught.code : "request_failed";
      setError(
        code === "invalid_code"
          ? "招待コードが正しくありません。管理者に確認してください。"
          : code === "already_joined"
            ? "すでにグループに所属しています。画面を再読み込みしてください。"
            : mode === "create"
              ? "グループを作成できませんでした。時間をおいて再試行してください。"
              : "参加できませんでした。時間をおいて再試行してください。",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell
      title="ようこそ"
      subtitle={`${user.name} さん。小さなグループを作るか、招待リンクで参加してください。`}
      wide
    >
      <Stack direction="row" spacing={1} sx={{ mb: 2 }}>
        <Button
          variant={mode === "create" ? "contained" : "outlined"}
          onClick={() => {
            setMode("create");
            setError(null);
          }}
          sx={{ flexGrow: 1, height: 40 }}
        >
          グループを作る
        </Button>
        <Button
          variant={mode === "join" ? "contained" : "outlined"}
          onClick={() => {
            setMode("join");
            setError(null);
          }}
          sx={{ flexGrow: 1, height: 40 }}
        >
          招待コードで参加
        </Button>
      </Stack>

      {error && (
        <Alert severity="error" sx={{ mb: 2, textAlign: "left" }}>
          {error}
        </Alert>
      )}

      <Box component="form" onSubmit={submit} sx={{ textAlign: "left" }}>
        {mode === "create" ? (
          <Stack spacing={2}>
            <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.7 }}>
              最初の作成者が Admin になります。3 人くらいから始めて、あとから招待リンクで
              メンバーを増やせます。サークル・ゼミ・家族・町内会など、呼び方は自由です。
            </Typography>
            <TextField
              label="グループ名"
              placeholder="例: ○○ゼミ / 町内会 / 開発チーム"
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
              fullWidth
              autoFocus
              disabled={busy}
              slotProps={{ htmlInput: { maxLength: 60 } }}
            />
            <TextField
              label="説明 (任意)"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              fullWidth
              multiline
              minRows={2}
              disabled={busy}
              slotProps={{ htmlInput: { maxLength: 300 } }}
            />
          </Stack>
        ) : (
          <Stack spacing={2}>
            <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.7 }}>
              共有された招待リンクを開くか、10 桁のコードを入力してください。リンクをそのまま
              貼り付けても構いません。
            </Typography>
            {inviteInfo && (
              <Alert severity="info" sx={{ textAlign: "left" }}>
                「{inviteInfo.orgName}」に参加します。
                {inviteInfo.autoApproved
                  ? "このグループは承認なしで参加できるので、すぐに使い始められます。"
                  : "参加には管理者の承認が必要です。"}
              </Alert>
            )}
            <TextField
              label="招待コード"
              value={inviteCode}
              onChange={(event) => setInviteCode(event.target.value)}
              required
              fullWidth
              autoFocus
              disabled={busy}
              placeholder="例: K7M2PQRT9X (招待リンクでも可)"
              slotProps={{
                htmlInput: {
                  maxLength: 24,
                  style: { fontFamily: "monospace", letterSpacing: "0.12em", textTransform: "uppercase" },
                },
              }}
            />
          </Stack>
        )}

        <Button
          type="submit"
          variant="contained"
          size="large"
          fullWidth
          disabled={busy || (mode === "create" ? name.trim().length === 0 : inviteCode.trim().length === 0)}
          sx={{ mt: 3, height: 44 }}
        >
          {busy
            ? "送信中..."
            : mode === "create"
              ? "グループを作成"
              : inviteInfo?.autoApproved
                ? "参加する"
                : "参加をリクエスト"}
        </Button>
      </Box>

      <Divider sx={{ my: 2.5 }} />
      <Button onClick={onLogout} sx={{ color: "text.secondary" }}>
        ログアウト
      </Button>
      <DeleteAccountLink email={user.email} />
    </Shell>
  );
}

function Shell({
  title,
  subtitle,
  children,
  wide,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <Box sx={{ minHeight: "100dvh", display: "grid", placeItems: "center", p: 3, bgcolor: "background.default" }}>
      <Paper
        variant="outlined"
        sx={{
          width: "100%",
          maxWidth: wide ? 460 : 420,
          p: { xs: 3, sm: 4 },
          textAlign: "center",
          borderColor: "divider",
        }}
      >
        <Typography
          sx={{ fontSize: 20, fontWeight: 700, letterSpacing: "-0.03em", mb: 3 }}
        >
          oclabo
        </Typography>
        <Typography variant="h5" gutterBottom sx={{ fontWeight: 600 }}>
          {title}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2.5 }}>
          {subtitle}
        </Typography>
        {children}
      </Paper>
      <Card
        variant="outlined"
        sx={{ maxWidth: wide ? 460 : 420, width: "100%", mt: 2, p: 1.5, borderColor: "divider" }}
      >
        <Typography variant="caption" color="text.secondary">
          組織ごとにデータと権限が分かれます。困ったときは組織の管理者に連絡してください。
        </Typography>
      </Card>
    </Box>
  );
}
