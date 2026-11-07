import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import CheckCircleOutlinedIcon from "@mui/icons-material/CheckCircleOutlined";
import CloudDoneOutlinedIcon from "@mui/icons-material/CloudDoneOutlined";
import CloudOffOutlinedIcon from "@mui/icons-material/CloudOffOutlined";
import DownloadIcon from "@mui/icons-material/Download";
import { Alert, Box, Chip, IconButton, MenuItem, Stack, TextField, Typography } from "@mui/material";
import { useCallback, useEffect, useRef, useState } from "react";
import type { AttachmentDetail } from "../shared/domain";
import { isSpreadsheetFile } from "../shared/files";
import { TASK_STATUSES, TASK_STATUS_LABELS, type TaskStatus } from "../shared/tasks";
import { api } from "./api";
import { MarkdownEditor } from "./MarkdownEditor";
import { SpreadsheetPreview } from "./SpreadsheetPreview";

/** Notion 風の罫線なし入力。 */
const plainInput = {
  "& .MuiInputLabel-root": { display: "none" },
  "& .MuiOutlinedInput-root": {
    bgcolor: "transparent",
    px: 0,
    "& .MuiOutlinedInput-notchedOutline": { border: "none !important" },
    "&.Mui-focused": { boxShadow: "inset 0 -1px 0 0 var(--mui-palette-primary-main)" },
  },
} as const;

export function FileDetailPage({
  fileId,
  onBack,
  onChanged,
  onDirtyChange,
}: {
  fileId: string;
  onBack: () => void;
  onChanged: () => void;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const [file, setFile] = useState<AttachmentDetail | null>(null);
  const [filename, setFilename] = useState("");
  const [status, setStatus] = useState<TaskStatus>("todo");
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const saved = useRef({ filename: "", status: "todo" as TaskStatus, body: "" });

  const load = useCallback(async () => {
    try {
      const data = await api<{ attachment: AttachmentDetail }>(`/files/${fileId}`);
      const next = data.attachment;
      setFile(next);
      setFilename(next.filename);
      setStatus(next.status);
      setBody(next.bodyMarkdown ?? "");
      saved.current = {
        filename: next.filename,
        status: next.status,
        body: next.bodyMarkdown ?? "",
      };
      setError(null);
      setSaveState("idle");
    } catch {
      setError("ファイルを取得できませんでした");
    }
  }, [fileId]);

  useEffect(() => {
    void load();
  }, [load]);

  const editable = file?.editable ?? false;
  const dirty =
    !!file &&
    (filename !== saved.current.filename ||
      status !== saved.current.status ||
      (editable && body !== saved.current.body));

  useEffect(() => {
    onDirtyChange?.(dirty);
    return () => onDirtyChange?.(false);
  }, [dirty, onDirtyChange]);

  // オートセーブ: 変更を 700ms デバウンスして保存する。
  useEffect(() => {
    if (!file) return;
    if (
      filename === saved.current.filename &&
      status === saved.current.status &&
      body === saved.current.body
    ) {
      return;
    }
    const snapshot = {
      filename,
      status,
      body: editable ? body : saved.current.body,
    };
    setSaveState("saving");
    const timer = setTimeout(() => {
      const payload: Record<string, unknown> = { filename, status };
      if (editable) payload.bodyMarkdown = body;
      void api(`/files/${file.id}`, { method: "PATCH", body: JSON.stringify(payload) })
        .then(() => {
          saved.current = snapshot;
          setSaveState("saved");
          onChanged();
        })
        .catch(() => setSaveState("error"));
    }, 700);
    return () => clearTimeout(timer);
  }, [file, filename, status, body, editable, onChanged]);

  if (!file) {
    return (
      <Box>
        {error ? (
          <Alert severity="error">{error}</Alert>
        ) : (
          <Typography color="text.secondary">読み込み中...</Typography>
        )}
      </Box>
    );
  }

  const spreadsheet = isSpreadsheetFile(file.filename, file.contentType);
  const image = file.contentType.startsWith("image/");
  const kind = file.url
    ? "共有リンク"
    : spreadsheet
      ? "スプレッドシート"
      : image
        ? "画像"
        : file.editable
          ? "Markdown"
          : "添付ファイル";

  return (
    <Box sx={{ maxWidth: 900 }}>
      <Stack direction="row" spacing={1} sx={{ alignItems: "center", mb: 1 }}>
        <IconButton aria-label="戻る" onClick={onBack} sx={{ color: "text.secondary" }}>
          <ArrowBackIcon />
        </IconButton>
        <Typography variant="caption" color="text.secondary">
          {kind}
        </Typography>
        <Chip
          size="small"
          icon={
            saveState === "error" ? (
              <CloudOffOutlinedIcon />
            ) : saveState === "saving" ? undefined : (
              <CloudDoneOutlinedIcon />
            )
          }
          label={
            saveState === "error"
              ? "保存できませんでした"
              : saveState === "saving"
                ? "保存中…"
                : saveState === "saved"
                  ? "保存しました"
                  : "オートセーブ"
          }
          color={saveState === "error" ? "error" : "default"}
          variant={saveState === "error" ? "filled" : "outlined"}
          sx={{ height: 22, fontSize: 11 }}
        />
        <Box sx={{ flexGrow: 1 }} />
        {!file.url && (
          <IconButton
            aria-label="ダウンロード"
            component="a"
            href={`/api/files/${file.id}/download`}
            sx={{ color: "text.secondary" }}
          >
            <DownloadIcon />
          </IconButton>
        )}
      </Stack>

      {error && (
        <Alert severity="error" sx={{ mb: 1.5 }}>
          {error}
        </Alert>
      )}

      <Stack spacing={1}>
        <TextField
          value={filename}
          onChange={(event) => setFilename(event.target.value)}
          placeholder="タイトル"
          fullWidth
          slotProps={{ htmlInput: { "aria-label": "タイトル" } }}
          sx={{
            ...plainInput,
            "& input": { fontSize: 28, fontWeight: 700, letterSpacing: "-0.02em" },
          }}
        />

        <Stack direction="row" sx={{ alignItems: "center", flexWrap: "wrap", gap: 1 }}>
          <TextField
            select
            value={status}
            onChange={(event) => setStatus(event.target.value as TaskStatus)}
            sx={{ ...plainInput, minWidth: 150 }}
            slotProps={{
              select: {
                renderValue: (value) => TASK_STATUS_LABELS[value as TaskStatus],
                inputProps: { "aria-label": "ステータス" },
              },
              input: {
                startAdornment: (
                  <CheckCircleOutlinedIcon sx={{ fontSize: 18, mr: 1, color: "text.secondary" }} />
                ),
              },
            }}
          >
            {TASK_STATUSES.map((value) => (
              <MenuItem key={value} value={value}>
                {TASK_STATUS_LABELS[value]}
              </MenuItem>
            ))}
          </TextField>
        </Stack>

        <Box sx={{ mt: 1 }}>
          {file.editable ? (
            <MarkdownEditor value={body} onChange={setBody} placeholder="書く…" />
          ) : spreadsheet ? (
            <SpreadsheetPreview attachment={file} />
          ) : image ? (
            <Box
              component="img"
              src={`/api/files/${file.id}/download`}
              alt={file.filename}
              sx={{
                maxWidth: "100%",
                maxHeight: 480,
                border: "1px solid",
                borderColor: "divider",
                display: "block",
              }}
            />
          ) : (
            <Alert severity="info">
              この形式はアプリ内で編集できません。ダウンロードして開いてください。
            </Alert>
          )}
        </Box>
      </Stack>
    </Box>
  );
}
