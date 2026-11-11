import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import {
  Alert,
  Box,
  Button,
  Card,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useCallback, useEffect, useState } from "react";
import { api } from "./api";
import { describeError } from "./errors";

type ApiToken = {
  id: string;
  name: string;
  createdAt: string;
  lastUsedAt: string | null;
};

function formatDateTime(value: string | null) {
  if (!value) return "未使用";
  return new Date(value).toLocaleString("ja-JP");
}

/** 外部 LLM (ChatGPT など) からアプリを操作するための API トークンを管理する。 */
export function ApiTokensCard({ version = 0 }: { version?: number }) {
  const [tokens, setTokens] = useState<ApiToken[]>([]);
  const [name, setName] = useState("");
  const [secret, setSecret] = useState<string | null>(null);
  const [renamed, setRenamed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await api<{ tokens: ApiToken[] }>("/me/api-tokens");
      setTokens(data.tokens);
    } catch {
      setError("API トークンを取得できませんでした");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, version]);

  async function createToken() {
    setBusy(true);
    setError(null);
    try {
      const data = await api<{ token: ApiToken; secret: string }>("/me/api-tokens", {
        method: "POST",
        body: JSON.stringify({ name: name.trim() }),
      });
      setTokens((current) => [data.token, ...current]);
      setRenamed(data.token.name);
      setSecret(data.secret);
      setName("");
    } catch (err) {
      setError(describeError(err, "API トークンを発行できませんでした"));
    } finally {
      setBusy(false);
    }
  }

  async function revokeToken(id: string) {
    setBusy(true);
    setError(null);
    try {
      await api(`/me/api-tokens/${id}`, { method: "DELETE" });
      setTokens((current) => current.filter((token) => token.id !== id));
    } catch (err) {
      setError(describeError(err, "API トークンを失効できませんでした"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card sx={{ p: 2 }}>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      <Typography sx={{ fontSize: 16, fontWeight: 600 }}>外部 LLM 操作 API</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
        ChatGPT などの LLM からタスク・イベント・出欠を操作するための API トークンです。
        スキーマ (OpenAPI) は <Typography component="code" variant="body2">/api/ext/openapi.json</Typography> にあります。
      </Typography>

      <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ mt: 2 }}>
        <TextField
          label="トークン名 (例: ChatGPT)"
          value={name}
          onChange={(event) => setName(event.target.value)}
          slotProps={{ htmlInput: { maxLength: 50 } }}
          fullWidth
          size="small"
          sx={{ maxWidth: 360 }}
        />
        <Button
          variant="contained"
          disabled={busy || name.trim().length === 0}
          onClick={() => void createToken()}
          sx={{ height: 40 }}
        >
          発行
        </Button>
      </Stack>

      {tokens.length > 0 && (
        <Stack spacing={1} sx={{ mt: 2 }}>
          {tokens.map((token) => (
            <Stack
              key={token.id}
              direction="row"
              sx={{ alignItems: "center", justifyContent: "space-between", gap: 1 }}
            >
              <Box sx={{ minWidth: 0 }}>
                <Typography variant="body2" sx={{ fontWeight: 600 }}>
                  {token.name}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  発行: {new Date(token.createdAt).toLocaleDateString("ja-JP")} / 最終利用:{" "}
                  {formatDateTime(token.lastUsedAt)}
                </Typography>
              </Box>
              <Button
                size="small"
                color="error"
                disabled={busy}
                onClick={() => void revokeToken(token.id)}
              >
                失効
              </Button>
            </Stack>
          ))}
        </Stack>
      )}

      <SecretDialog
        secret={secret}
        name={renamed}
        onClose={() => {
          setSecret(null);
          setRenamed(null);
        }}
      />
    </Card>
  );
}

function SecretDialog({
  secret,
  name,
  onClose,
}: {
  secret: string | null;
  name: string | null;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setCopied(false);
  }, [secret]);

  async function copy() {
    if (!secret) return;
    await navigator.clipboard.writeText(secret).catch(() => undefined);
    setCopied(true);
  }

  return (
    <Dialog open={secret !== null} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>API トークンを発行しました</DialogTitle>
      <DialogContent>
        <Stack spacing={2}>
          <Alert severity="warning">
            トークンはこの画面で一度しか表示されません。ChatGPT の GPTs Actions
            認証 (API Key) に貼り付けて保存してください。紛失した場合は失効して再発行してください。
          </Alert>
          {name && <Chip label={name} size="small" sx={{ alignSelf: "flex-start" }} />}
          <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
            <Typography
              component="code"
              variant="body2"
              sx={{
                wordBreak: "break-all",
                p: 1,
                borderRadius: 1,
                bgcolor: "action.hover",
                flexGrow: 1,
              }}
            >
              {secret}
            </Typography>
            <IconButton onClick={() => void copy()} aria-label="コピー">
              <ContentCopyIcon />
            </IconButton>
          </Stack>
          {copied && <Typography variant="caption" color="text.secondary">コピーしました</Typography>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button variant="contained" onClick={onClose}>
          閉じる
        </Button>
      </DialogActions>
    </Dialog>
  );
}
