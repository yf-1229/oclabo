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

/** Tally の回答エントリ一覧を取り出す。 */
function tallySubmissions(payload: unknown): Record<string, unknown>[] {
  if (!payload || typeof payload !== "object") return [];
  const record = payload as Record<string, unknown>;
  const list = Array.isArray(record.submissions)
    ? record.submissions
    : Array.isArray(record.data)
      ? record.data
      : [];
  return list.filter((entry): entry is Record<string, unknown> => !!entry && typeof entry === "object");
}

/** 自由回答 (テキスト入力) だけを抽出する。選択肢回答や回答 ID などは表示しない。 */
function freeTextAnswers(payload: unknown): Array<{ question: string; answer: string }> {
  const answers: Array<{ question: string; answer: string }> = [];
  for (const submission of tallySubmissions(payload)) {
    const responses = Array.isArray(submission.responses) ? (submission.responses as unknown[]) : [];
    for (const response of responses) {
      if (!response || typeof response !== "object") continue;
      const record = response as Record<string, unknown>;
      if (typeof record.value !== "string") continue;
      const answer = record.value.trim();
      if (!answer) continue;
      const question = record.question as Record<string, unknown> | undefined;
      const label =
        typeof question?.label === "string" && question.label
          ? question.label
          : typeof record.questionId === "string"
            ? record.questionId
            : "";
      answers.push({ question: label, answer });
    }
  }
  return answers;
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
            {tally.snapshot &&
              freeTextAnswers(tally.snapshot.payload).map((entry, index) => (
                <Box key={index} sx={{ mt: index === 0 ? 1.5 : 1 }}>
                  {entry.question && (
                    <Typography variant="caption" color="text.secondary">
                      {entry.question}
                    </Typography>
                  )}
                  <Typography
                    variant="body2"
                    sx={{ whiteSpace: "pre-wrap", wordBreak: "break-word" }}
                  >
                    {entry.answer}
                  </Typography>
                </Box>
              ))}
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
