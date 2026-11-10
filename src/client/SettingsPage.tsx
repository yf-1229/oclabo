import DownloadIcon from "@mui/icons-material/Download";
import RefreshIcon from "@mui/icons-material/Refresh";
import {
  Alert,
  Box,
  Button,
  Card,
  Checkbox,
  FormControlLabel,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useCallback, useEffect, useState } from "react";
import {
  EXPORT_LABELS,
  EXPORT_TYPES,
  type ExportType,
  type TallySnapshot,
} from "../shared/domain";
import type { AppRole } from "../shared/tasks";
import { api } from "./api";
import { PageHeader } from "./PageHeader";
import { GroupPermissionsPanel, PermissionsMatrix } from "./PermissionsSettings";
import { usePermissions } from "./permissions";

type TallyState = {
  configured: boolean;
  formId: string | null;
  snapshot: TallySnapshot | null;
};

function submissionCount(payload: unknown): number {
  if (!payload || typeof payload !== "object") return 0;
  const record = payload as Record<string, unknown>;
  if (Array.isArray(record.submissions)) return record.submissions.length;
  if (Array.isArray(record.data)) return record.data.length;
  if (Array.isArray(record.questions)) return record.questions.length;
  return 0;
}

export function SettingsPage({
  version,
  role,
  showExport = true,
  showTally = true,
  showGlobalPermissions = false,
  groupId,
}: {
  version: number;
  role: AppRole;
  showExport?: boolean;
  showTally?: boolean;
  showGlobalPermissions?: boolean;
  groupId?: string | null;
}) {
  const { can, canManageGroup } = usePermissions();
  const [tally, setTally] = useState<TallyState>({ configured: false, formId: null, snapshot: null });
  const [apiKey, setApiKey] = useState("");
  const [formId, setFormId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [types, setTypes] = useState<ExportType[]>([...EXPORT_TYPES]);

  const load = useCallback(async () => {
    try {
      const state = await api<TallyState>("/tally");
      setTally(state);
      setFormId(state.formId ?? "");
      setApiKey("");
    } catch {
      setError("設定を取得できませんでした");
    }
  }, []);

  useEffect(() => {
    if (showTally) void load();
  }, [load, version, showTally]);

  async function saveTallySettings() {
    setBusy(true);
    setError(null);
    try {
      const state = await api<{ configured: boolean; formId: string }>("/tally/settings", {
        method: "POST",
        body: JSON.stringify({
          apiKey: apiKey || undefined,
          formId,
        }),
      });
      setTally((current) => ({ ...current, configured: state.configured, formId: state.formId }));
      setFormId(state.formId);
      setApiKey("");
    } catch {
      setError("Tally の設定を保存できませんでした。API キーとフォーム ID を確認してください。");
    } finally {
      setBusy(false);
    }
  }

  async function disconnectTally() {
    setBusy(true);
    setError(null);
    try {
      const state = await api<TallyState>("/tally/settings", { method: "DELETE" });
      setTally(state);
      setFormId("");
      setApiKey("");
    } catch {
      setError("Tally の連携を解除できませんでした");
    } finally {
      setBusy(false);
    }
  }

  async function refreshTally() {
    setBusy(true);
    setError(null);
    try {
      const result = await api<{ formId: string; snapshot: TallySnapshot }>("/tally/refresh", {
        method: "POST",
      });
      setTally((current) => ({
        configured: true,
        formId: result.formId,
        snapshot: result.snapshot,
      }));
    } catch {
      setError("Tally から取得できませんでした。API キーとフォーム ID を確認してください。");
    } finally {
      setBusy(false);
    }
  }

  async function exportMarkdown() {
    setError(null);
    try {
      const res = await fetch("/api/export", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ types, groupId: groupId ?? null }),
      });
      if (!res.ok) throw new Error("export failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `oclabo-${new Date().toISOString().slice(0, 10)}.md`;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch {
      setError("エクスポートできませんでした");
    }
  }

  return (
    <Box>
      <PageHeader
        title="設定"
        description={showExport ? "外部連携とデータのエクスポート" : "外部連携"}
      />

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      <Stack spacing={2} sx={{ maxWidth: 720 }}>
        {showTally && (
          <Card sx={{ p: 2 }}>
            <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between" }}>
              <Box>
                <Typography sx={{ fontSize: 16, fontWeight: 600 }}>Tally</Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                  {tally.configured
                    ? tally.snapshot
                      ? `最終取得: ${new Date(tally.snapshot.fetchedAt).toLocaleString("ja-JP")} / ${submissionCount(tally.snapshot.payload)} 件`
                      : "未取得です"
                    : "未設定です。自分のアカウントで API キーとフォーム ID を設定してください。"}
                </Typography>
              </Box>
              <Button
                startIcon={<RefreshIcon />}
                onClick={() => void refreshTally()}
                disabled={busy || !tally.configured}
              >
                更新
              </Button>
            </Stack>
            <Stack direction={{ xs: "column", sm: "row" }} sx={{ gap: 1.5, mt: 2 }}>
              <TextField
                size="small"
                type="password"
                label="API キー"
                placeholder={tally.configured ? "設定済み (変更する場合のみ入力)" : ""}
                value={apiKey}
                onChange={(event) => setApiKey(event.target.value)}
                autoComplete="off"
                sx={{ flexGrow: 1 }}
              />
              <TextField
                size="small"
                label="フォーム ID"
                value={formId}
                onChange={(event) => setFormId(event.target.value)}
                sx={{ flexGrow: 1 }}
              />
            </Stack>
            <Stack direction="row" sx={{ mt: 1.5, gap: 1 }}>
              <Button
                variant="contained"
                onClick={() => void saveTallySettings()}
                disabled={busy || !formId.trim() || (!apiKey.trim() && !tally.configured)}
              >
                保存
              </Button>
              <Button
                color="error"
                onClick={() => void disconnectTally()}
                disabled={busy || !tally.configured}
              >
                連携を解除
              </Button>
            </Stack>
            {tally.snapshot && (
              <Typography
                component="pre"
                variant="caption"
                sx={{
                  mt: 1.5,
                  p: 1.5,
                  bgcolor: "action.hover",
                  border: "1px solid",
                  borderColor: "divider",
                  maxHeight: 240,
                  overflow: "auto",
                  whiteSpace: "pre-wrap",
                  wordBreak: "break-all",
                }}
              >
                {JSON.stringify(tally.snapshot.payload, null, 2)}
              </Typography>
            )}
          </Card>
        )}

        {showExport && can("export.run") && (
          <Card sx={{ p: 2 }}>
            <Typography sx={{ fontSize: 16, fontWeight: 600 }}>Markdown エクスポート</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, mb: 1.5 }}>
              対象を選んで時系列の markdown を出力します
            </Typography>
            <Stack direction="row" sx={{ flexWrap: "wrap", gap: 0.5, mb: 2 }}>
              {EXPORT_TYPES.map((type) => (
                <FormControlLabel
                  key={type}
                  sx={{ ml: 0 }}
                  control={
                    <Checkbox
                      size="small"
                      checked={types.includes(type)}
                      onChange={(event) =>
                        setTypes((current) =>
                          event.target.checked
                            ? [...current, type]
                            : current.filter((value) => value !== type),
                        )
                      }
                    />
                  }
                  label={<Typography variant="body2">{EXPORT_LABELS[type]}</Typography>}
                />
              ))}
            </Stack>
            <Button
              variant="contained"
              startIcon={<DownloadIcon />}
              onClick={() => void exportMarkdown()}
              disabled={types.length === 0}
            >
              エクスポート
            </Button>
          </Card>
        )}

        {showGlobalPermissions && (
          <Card sx={{ p: 2 }}>
            <Typography sx={{ fontSize: 16, fontWeight: 600, mb: 1.5 }}>ロール別の権限</Typography>
            <PermissionsMatrix />
          </Card>
        )}

        {groupId && (canManageGroup || role === "owner") && (
          <Card sx={{ p: 2 }}>
            <Typography sx={{ fontSize: 16, fontWeight: 600, mb: 1.5 }}>メンバーの権限</Typography>
            <GroupPermissionsPanel groupId={groupId} />
          </Card>
        )}
      </Stack>
    </Box>
  );
}
