import AddIcon from "@mui/icons-material/Add";
import DeleteOutlinedIcon from "@mui/icons-material/DeleteOutlined";
import {
  Alert,
  Box,
  Button,
  Card,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import type {
  Event as CalendarEvent,
  Message as ChatMessage,
  Minute,
} from "../shared/domain";
import { TEXT_LIMITS } from "../shared/limits";
import { api, cacheGet } from "./api";
import { DateTimeField } from "./DateTimeField";
import { ListSkeleton } from "./Loading";
import { formatDueWithWeekday } from "../shared/time";
import { Empty, PageHeader } from "./PageHeader";
import { boxedInput, PropertyGrid } from "./PropertyGrid";
import { usePermissions } from "./permissions";
import { Segmented } from "./Segmented";

type Tab = "messages" | "minutes";

const today = () => new Date().toISOString().slice(0, 10);
const formatDateTime = (value: string) => value.replace("T", " ");

export function LogsPage({ version, groupId }: { version: number; groupId?: string | null }) {
  const [tab, setTab] = useState<Tab>("messages");
  return (
    <Box>
      <PageHeader
        title="ログ"
        description="LINE の会話履歴と議事録をまとめて閲覧します"
        action={
          <Segmented
            value={tab}
            onChange={setTab}
            items={[
              { value: "messages", label: "会話ログ" },
              { value: "minutes", label: "議事録" },
            ]}
          />
        }
      />
      {tab === "messages" ? (
        <MessagesPanel version={version} groupId={groupId ?? null} />
      ) : (
        <MinutesPanel version={version} groupId={groupId ?? null} />
      )}
    </Box>
  );
}

function MessagesPanel({ version, groupId }: { version: number; groupId: string | null }) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [senders, setSenders] = useState<string[]>([]);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [sender, setSender] = useState("");
  const [q, setQ] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const fileInput = useRef<HTMLInputElement>(null);
  const { can } = usePermissions();

  const load = useCallback(async () => {
    const params = new URLSearchParams();
    if (groupId) params.set("groupId", groupId);
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    if (sender) params.set("sender", sender);
    if (q) params.set("q", q);
    try {
      const cachedMessages = cacheGet<{ messages: ChatMessage[] }>(`/logs/messages?${params}`);
      const cachedSenders = cacheGet<{ senders: string[] }>(`/logs/messages/senders?${params}`);
      if (cachedMessages && cachedSenders) {
        setMessages(cachedMessages.messages);
        setSenders(cachedSenders.senders);
        setLoading(false);
      }
      const [messageData, senderData] = await Promise.all([
        api<{ messages: ChatMessage[] }>(`/logs/messages?${params}`),
        api<{ senders: string[] }>(`/logs/messages/senders?${params}`),
      ]);
      setMessages(messageData.messages);
      setSenders(senderData.senders);
      setError(null);
    } catch {
      setError("会話ログを取得できませんでした");
    } finally {
      setLoading(false);
    }
  }, [from, to, sender, q, groupId]);

  useEffect(() => {
    void load();
  }, [load, version]);

  async function upload(file: File) {
    setNotice(null);
    setError(null);
    const form = new FormData();
    form.append("file", file);
    if (groupId) form.append("groupId", groupId);
    try {
      const result = await api<{ imported: number }>("/logs/messages/import", {
        method: "POST",
        body: form,
      });
      setNotice(`${result.imported} 件を取り込みました`);
      await load();
    } catch (err) {
      setError(
        err instanceof Error && err.message === "duplicate_file"
          ? "同じファイルは取り込み済みです"
          : "取り込めませんでした。LINE のトーク履歴 (.txt) を選択してください。",
      );
    }
  }

  return (
    <Box>
      <Stack direction="row" sx={{ mb: 2, flexWrap: "wrap", gap: 1 }}>
        <TextField
          label="開始日"
          type="date"
          size="small"
          value={from}
          onChange={(event) => setFrom(event.target.value)}
          slotProps={{ inputLabel: { shrink: true } }}
        />
        <TextField
          label="終了日"
          type="date"
          size="small"
          value={to}
          onChange={(event) => setTo(event.target.value)}
          slotProps={{ inputLabel: { shrink: true } }}
        />
        <TextField
          select
          label="送信者"
          size="small"
          slotProps={{ select: { displayEmpty: true } }}
          value={sender}
          onChange={(event) => setSender(event.target.value)}
          sx={{ minWidth: 140 }}
        >
          <MenuItem value="">すべて</MenuItem>
          {senders.map((name) => (
            <MenuItem key={name} value={name}>
              {name}
            </MenuItem>
          ))}
        </TextField>
        <TextField
          label="キーワード"
          size="small"
          value={q}
          onChange={(event) => setQ(event.target.value)}
        />
        <Box sx={{ flexGrow: 1 }} />
        {can("log.import") && (
          <>
            <input
              ref={fileInput}
              type="file"
              accept=".txt,text/plain"
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void upload(file);
                event.target.value = "";
              }}
            />
            <Button
              variant="contained"
              onClick={() => fileInput.current?.click()}
              sx={{ height: 38 }}
            >
              LINE履歴を取り込む
            </Button>
          </>
        )}
      </Stack>

      {notice && (
        <Alert severity="success" sx={{ mb: 2 }}>
          {notice}
        </Alert>
      )}
      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      <Stack spacing={1}>
        {loading && <ListSkeleton count={4} height={72} />}
        {!loading &&
          messages.map((message) => (
            <Card key={message.id} sx={{ p: 1.5 }}>
            <Stack direction="row" sx={{ alignItems: "baseline", flexWrap: "wrap", gap: 1 }}>
              <Typography sx={{ fontSize: 14, fontWeight: 600 }}>{message.senderName}</Typography>
              <Typography variant="caption" color="text.secondary">
                {formatDateTime(message.sentAt)}
              </Typography>
            </Stack>
            <Typography
              variant="body2"
              sx={{ mt: 0.5, whiteSpace: "pre-wrap", wordBreak: "break-word", lineHeight: 1.7 }}
            >
              {message.body}
            </Typography>
          </Card>
        ))}
        {!loading && messages.length === 0 && <Empty>会話ログはまだありません</Empty>}
      </Stack>
    </Box>
  );
}

function MinutesPanel({ version, groupId }: { version: number; groupId: string | null }) {
  const [minutes, setMinutes] = useState<Minute[]>([]);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [q, setQ] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const { can } = usePermissions();

  const load = useCallback(async () => {
    const params = new URLSearchParams();
    if (groupId) params.set("groupId", groupId);
    if (q) params.set("q", q);
    try {
      const cachedMinutes = cacheGet<{ minutes: Minute[] }>(`/logs/minutes?${params}`);
      const cachedEvents = cacheGet<{ events: CalendarEvent[] }>(`/events?${params}`);
      if (cachedMinutes && cachedEvents) {
        setMinutes(cachedMinutes.minutes);
        setEvents(cachedEvents.events);
        setLoading(false);
      }
      const [minuteData, eventData] = await Promise.all([
        api<{ minutes: Minute[] }>(`/logs/minutes?${params}`),
        api<{ events: CalendarEvent[] }>(`/events?${params}`),
      ]);
      setMinutes(minuteData.minutes);
      setEvents(eventData.events);
      setError(null);
    } catch {
      setError("議事録を取得できませんでした");
    } finally {
      setLoading(false);
    }
  }, [q, groupId]);

  useEffect(() => {
    void load();
  }, [load, version]);

  async function remove(minute: Minute) {
    if (!confirm("この議事録を削除しますか?")) return;
    await api(`/logs/minutes/${minute.id}`, { method: "DELETE" });
    await load();
  }

  const eventNames = Object.fromEntries(events.map((event) => [event.id, event.title]));

  return (
    <Box>
      <Stack direction="row" spacing={1.5} sx={{ mb: 2, alignItems: "center" }}>
        <TextField
          label="キーワード"
          size="small"
          value={q}
          onChange={(event) => setQ(event.target.value)}
        />
        <Box sx={{ flexGrow: 1 }} />
        {can("log.edit") && (
          <Button
            variant="contained"
            startIcon={<AddIcon />}
            onClick={() => setOpen(true)}
            sx={{ height: 38 }}
          >
            議事録
          </Button>
        )}
      </Stack>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      <Stack spacing={1.5}>
        {loading && <ListSkeleton count={3} height={110} />}
        {!loading &&
          minutes.map((minute) => (
            <Card key={minute.id} sx={{ p: 2 }}>
            <Stack direction="row" spacing={1} sx={{ alignItems: "flex-start" }}>
              <Box sx={{ flexGrow: 1, minWidth: 0 }}>
                <Typography sx={{ fontSize: 16, fontWeight: 600 }}>{minute.title}</Typography>
                <Typography variant="caption" color="text.secondary">
                  {formatDueWithWeekday(minute.heldAt)}
                  {minute.eventId ? ` / ${eventNames[minute.eventId] ?? "イベント"}` : ""}
                </Typography>
                <Typography
                  variant="body2"
                  sx={{ mt: 1, whiteSpace: "pre-wrap", lineHeight: 1.7 }}
                >
                  {minute.bodyMarkdown}
                </Typography>
              </Box>
              {can("log.delete") && (
                <Button
                  size="small"
                  onClick={() => void remove(minute)}
                  sx={{ color: "text.secondary", minWidth: 0 }}
                >
                  <DeleteOutlinedIcon fontSize="small" />
                </Button>
              )}
            </Stack>
          </Card>
        ))}
        {!loading && minutes.length === 0 && <Empty>議事録はまだありません</Empty>}
      </Stack>

      <MinuteDialog
        open={open}
        events={events}
        groupId={groupId}
        onClose={() => setOpen(false)}
        onSaved={async () => {
          setOpen(false);
          await load();
        }}
      />
    </Box>
  );
}

function MinuteDialog({
  open,
  events,
  groupId,
  onClose,
  onSaved,
}: {
  open: boolean;
  events: CalendarEvent[];
  groupId: string | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [title, setTitle] = useState("");
  const [heldAt, setHeldAt] = useState(today());
  const [eventId, setEventId] = useState("");
  const [body, setBody] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setTitle("");
      setHeldAt(today());
      setEventId("");
      setBody("");
      setFile(null);
      setError(null);
    }
  }, [open]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (file) {
        const form = new FormData();
        form.append("file", file);
        form.append("title", title || file.name);
        form.append("heldAt", heldAt);
        if (eventId) form.append("eventId", eventId);
        if (groupId) form.append("groupId", groupId);
        await api("/logs/minutes", { method: "POST", body: form });
      } else {
        await api("/logs/minutes", {
          method: "POST",
          body: JSON.stringify({
            title,
            heldAt,
            eventId: eventId || null,
            bodyMarkdown: body,
            groupId,
          }),
        });
      }
      await onSaved();
    } catch {
      setError("保存できませんでした。本文かファイルを確認してください。");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle sx={{ fontWeight: 600 }}>議事録を追加</DialogTitle>
      <Box component="form" onSubmit={submit}>
        <DialogContent>
          <Stack spacing={2}>
            {error && <Alert severity="error">{error}</Alert>}
            <TextField
              label="タイトル"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              required={!file}
              autoFocus
              fullWidth
            />
            <PropertyGrid
              cells={[
                {
                  content: (
                    <DateTimeField label="開催日" value={heldAt} onChange={setHeldAt} dateOnly quick required />
                  ),
                },
                {
                  content: (
                    <TextField
                      select
                      slotProps={{
                        select: { displayEmpty: true },
                        htmlInput: { "aria-label": "イベント" },
                      }}
                      value={eventId}
                      onChange={(event) => setEventId(event.target.value)}
                      sx={boxedInput}
                      fullWidth
                    >
                      <MenuItem value="">イベントなし</MenuItem>
                      {events.map((event) => (
                        <MenuItem key={event.id} value={event.id}>
                          {event.title}
                        </MenuItem>
                      ))}
                    </TextField>
                  ),
                },
              ]}
            />
            <TextField
              label="本文 (markdown)"
              value={body}
              onChange={(event) => setBody(event.target.value)}
              multiline
              minRows={8}
              fullWidth
              disabled={!!file}
              slotProps={{ htmlInput: { maxLength: TEXT_LIMITS.minuteBody } }}
              helperText={`${body.length.toLocaleString()} / ${TEXT_LIMITS.minuteBody.toLocaleString()}`}
            />
            <Button component="label" variant="outlined" size="small" sx={{ alignSelf: "flex-start" }}>
              {file ? file.name : ".md / .txt を選択"}
              <input
                type="file"
                hidden
                accept=".md,.markdown,.txt"
                onChange={(event) => setFile(event.target.files?.[0] ?? null)}
              />
            </Button>
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={onClose} sx={{ color: "text.secondary" }}>
            キャンセル
          </Button>
          <Button
            type="submit"
            variant="contained"
            disabled={busy || (!file && (!title.trim() || !body.trim()))}
          >
            保存
          </Button>
        </DialogActions>
      </Box>
    </Dialog>
  );
}
