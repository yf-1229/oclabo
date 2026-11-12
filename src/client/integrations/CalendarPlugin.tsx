import CalendarMonthOutlinedIcon from "@mui/icons-material/CalendarMonthOutlined";
import RefreshIcon from "@mui/icons-material/Refresh";
import { Alert, Button, Stack } from "@mui/material";
import { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import { describeError } from "../errors";
import { PluginCard, type PluginStatus } from "./PluginCard";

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

/** 連携タブの Google カレンダープラグイン。担当の期限付きタスクと出席/未定イベントを自分のカレンダーに同期する。 */
export function CalendarPlugin({ version = 0 }: { version?: number }) {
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
    void load();
    window.history.replaceState(null, "", "/home");
  }, [load]);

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

  const status: PluginStatus = !state.available
    ? "unavailable"
    : state.connected
      ? "connected"
      : "unlinked";

  const summary = !state.available
    ? "Google ログインが設定されていないため利用できません。管理者が Google 認証を設定すると使えます。"
    : state.connected
      ? `連携中: ${state.googleEmail ?? "Google アカウント"}。担当の期限付きタスク (未完了) と出席/未定のイベントが自分の Google カレンダーに表示されます。`
      : "担当の期限付きタスク (未完了) と出席/未定のイベントを、自分の Google カレンダーに表示します。";

  return (
    <Stack spacing={1.5}>
      {error && <Alert severity="error">{error}</Alert>}
      {notice && <Alert severity="success">{notice}</Alert>}
      <PluginCard
        icon={<CalendarMonthOutlinedIcon />}
        name="Google カレンダー"
        status={status}
        summary={summary}
        caption={
          state.connected
            ? `${state.syncedAt ? `最終同期: ${new Date(state.syncedAt).toLocaleString("ja-JP")} / ` : ""}タスクやイベント・出欠の変更は自動で反映されます。連携を解除しても、Google カレンダーに作成済みの予定は残ります。`
            : undefined
        }
        actions={
          state.connected ? (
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
          ) : state.available ? (
            <Button
              variant="contained"
              disabled={busy}
              onClick={() => window.location.assign("/api/calendar/connect")}
            >
              Google と連携
            </Button>
          ) : undefined
        }
      />
    </Stack>
  );
}
