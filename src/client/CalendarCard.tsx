import RefreshIcon from "@mui/icons-material/Refresh";
import { Alert, Button, Card, Stack, Typography } from "@mui/material";
import { useCallback, useEffect, useState } from "react";
import { api } from "./api";
import { describeError } from "./errors";

type CalendarState = {
  available: boolean;
  connected: boolean;
  googleEmail: string | null;
  syncedAt: string | null;
};

type SyncResult = CalendarState & {
  inserted: number;
  updated: number;
  removed: number;
};

/** Google カレンダー連携。担当の期限付きタスクと出席/未定イベントを自分のカレンダーに同期する。 */
export function CalendarCard({ version = 0 }: { version?: number }) {
  const [state, setState] = useState<CalendarState>({
    available: true,
    connected: false,
    googleEmail: null,
    syncedAt: null,
  });
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setState(await api<CalendarState>("/calendar"));
    } catch {
      setError("設定を取得できませんでした");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, version]);

  // 連携コールバックから戻ってきたとき (?calendar=connected|error)
  useEffect(() => {
    const outcome = new URLSearchParams(window.location.search).get("calendar");
    if (outcome !== "connected" && outcome !== "error") return;
    if (outcome === "connected") setNotice("Google カレンダーと連携しました");
    else setError("Google との連携に失敗しました。もう一度お試しください");
    window.history.replaceState(null, "", "/home");
  }, []);

  async function syncNow() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await api<SyncResult>("/calendar/sync", { method: "POST" });
      setState({
        available: true,
        connected: result.connected,
        googleEmail: result.googleEmail,
        syncedAt: result.syncedAt,
      });
      setNotice(
        `同期しました (${result.inserted} 件追加 / ${result.updated} 件更新 / ${result.removed} 件削除)`,
      );
    } catch (err) {
      setError(describeError(err, "同期できませんでした"));
    } finally {
      setBusy(false);
    }
  }

  async function disconnect() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await api<CalendarState>("/calendar", { method: "DELETE" });
      setState(result);
      setNotice("連携を解除しました");
    } catch (err) {
      setError(describeError(err, "連携を解除できませんでした"));
    } finally {
      setBusy(false);
    }
  }

  const statusText = !state.available
    ? "Google ログインが設定されていないため利用できません。"
    : state.connected
      ? `連携中: ${state.googleEmail ?? "Google アカウント"}${
          state.syncedAt ? ` / 最終同期: ${new Date(state.syncedAt).toLocaleString("ja-JP")}` : ""
        }`
      : "未連携です。連携すると、担当の期限付きタスク (未完了) と出席/未定のイベントが自分の Google カレンダーに表示されます。";

  return (
    <Card sx={{ p: 2 }}>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {notice && <Alert severity="success" sx={{ mb: 2 }}>{notice}</Alert>}
      <Typography sx={{ fontSize: 16, fontWeight: 600 }}>Google カレンダー</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
        {statusText}
      </Typography>
      <Stack direction="row" sx={{ gap: 1, mt: 2, flexWrap: "wrap" }}>
        {state.available && !state.connected && (
          <Button variant="contained" disabled={busy} onClick={() => window.location.assign("/api/calendar/connect")}>
            Google と連携
          </Button>
        )}
        {state.connected && (
          <>
            <Button
              variant="outlined"
              startIcon={<RefreshIcon />}
              disabled={busy}
              onClick={() => void syncNow()}
            >
              今すぐ同期
            </Button>
            <Button color="error" disabled={busy} onClick={() => void disconnect()}>
              連携を解除
            </Button>
          </>
        )}
      </Stack>
      {state.connected && (
        <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>
          タスクやイベント・出欠の変更は自動で反映されます。連携を解除しても Google
          カレンダーに作成済みの予定は残ります。
        </Typography>
      )}
    </Card>
  );
}
