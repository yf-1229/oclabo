import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import OpenInNewIcon from "@mui/icons-material/OpenInNew";
import RssFeedOutlinedIcon from "@mui/icons-material/RssFeedOutlined";
import { Alert, Box, Button, IconButton, Stack, Typography } from "@mui/material";
import { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import { useConfirm } from "../confirm";
import { describeError } from "../errors";
import { PluginCard, type PluginStatus } from "./PluginCard";

type FeedState = { url: string };

/**
 * 連携タブの「Google カレンダーに表示」カード。
 * Google OAuth を使わず、ICS の URL をカレンダーに追加する方式 (検証・課金・人数上限なし)。
 */
export function CalendarFeedPlugin({ version = 0 }: { version?: number }) {
  const confirm = useConfirm();
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await api<FeedState>("/calendar/feed");
      setUrl(data.url);
    } catch {
      setError("フィード URL を取得できませんでした");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, version]);

  async function copy() {
    if (!url) return;
    await navigator.clipboard.writeText(url).catch(() => undefined);
    setNotice("URL をコピーしました");
  }

  function openWebcal() {
    if (!url) return;
    window.location.assign(url.replace(/^https?:\/\//, "webcal://"));
  }

  async function regenerate() {
    const accepted = await confirm({
      title: "フィード URL を再生成しますか?",
      message:
        "現在の URL は使えなくなります。Google カレンダーに追加済みの場合は、新しい URL で追加し直してください。",
      confirmLabel: "再生成",
      danger: true,
    });
    if (!accepted) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const data = await api<FeedState>("/calendar/feed", { method: "POST" });
      setUrl(data.url);
      setNotice("新しい URL を発行しました。古い URL は使えなくなりました");
    } catch (err) {
      setError(describeError(err, "URL を再生成できませんでした"));
    } finally {
      setBusy(false);
    }
  }

  const status: PluginStatus = url ? "connected" : "unlinked";

  return (
    <PluginCard
      icon={<RssFeedOutlinedIcon />}
      name="Google カレンダーに表示"
      status={status}
      summary="URL を Google カレンダーに追加すると、自分が担当の期限付きタスクと、出席または未定で回答したイベントが表示されます。Google アカウントの連携は不要です。"
      actions={
        <>
          <Button
            variant="contained"
            startIcon={<ContentCopyIcon />}
            disabled={busy || !url}
            onClick={() => void copy()}
          >
            URL をコピー
          </Button>
          <Button
            variant="outlined"
            startIcon={<OpenInNewIcon />}
            disabled={busy || !url}
            onClick={openWebcal}
          >
            カレンダーアプリで開く
          </Button>
          <Button color="error" disabled={busy || !url} onClick={() => void regenerate()}>
            再生成
          </Button>
        </>
      }
      caption="Google は外部カレンダーの URL を最大 24 時間間隔で読み直します。変更の反映は最大1日程度遅れます。"
    >
      <Stack spacing={1.5} sx={{ mt: 2 }}>
        {error && <Alert severity="error">{error}</Alert>}
        {notice && <Alert severity="success">{notice}</Alert>}
        <Box>
          <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>
            手順
          </Typography>
          <Stack component="ol" spacing={0.5} sx={{ m: 0, mt: 0.5, pl: 2.5 }}>
            <Typography component="li" variant="body2">
              Google カレンダーを開き、左の「他のカレンダー」の「+」から「URL で追加」を選ぶ
            </Typography>
            <Typography component="li" variant="body2">
              「URL をコピー」でコピーした URL を貼り付ける
            </Typography>
            <Typography component="li" variant="body2">
              「カレンダーを追加」を押す (完了)
            </Typography>
          </Stack>
        </Box>
        {url && (
          <Stack direction="row" sx={{ alignItems: "center", gap: 1 }}>
            <Typography
              component="code"
              variant="caption"
              sx={{ wordBreak: "break-all", color: "text.secondary" }}
            >
              {url}
            </Typography>
            <IconButton size="small" onClick={() => void copy()} aria-label="フィード URL をコピー">
              <ContentCopyIcon fontSize="small" />
            </IconButton>
          </Stack>
        )}
        <Typography variant="caption" color="text.secondary">
          URL を知っている人は誰でもこの予定を閲覧できます。漏れた場合は「再生成」で無効にしてください。
        </Typography>
      </Stack>
    </PluginCard>
  );
}
