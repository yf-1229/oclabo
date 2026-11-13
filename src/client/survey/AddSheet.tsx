/** 「追加」シート: アップロード / 分析済みから選択 / Tally から取り込み。 */

import CloudUploadOutlinedIcon from "@mui/icons-material/CloudUploadOutlined";
import TableChartOutlinedIcon from "@mui/icons-material/TableChartOutlined";
import {
  Alert,
  Box,
  Card,
  CircularProgress,
  Dialog,
  DialogContent,
  IconButton,
  Stack,
  Typography,
} from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import { useEffect, useRef, useState } from "react";
import type { Survey } from "../../shared/domain";
import { formatBytes, MAX_SURVEY_BYTES } from "../../shared/limits";
import { api } from "../api";
import { describeError } from "../errors";

type TallySnapshotSummary = {
  id: string;
  formId: string;
  fetchedAt: string;
};

/** 「追加」ボタンのボトムシート。3つの導線を持つ。 */
export function AddSurveySheet({
  open,
  groupId,
  surveys,
  uploading,
  onClose,
  onUpload,
  onSelect,
  onImported,
  onError,
}: {  open: boolean;
  groupId: string;
  surveys: Survey[];
  uploading: boolean;
  onClose: () => void;
  onUpload: (file: File) => void;
  onSelect: (survey: Survey) => void;
  onImported: () => Promise<void> | void;
  onError: (message: string | null) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [tallyEnabled, setTallyEnabled] = useState(false);
  const [tally, setTally] = useState<{
    configured: boolean;
    snapshot: TallySnapshotSummary | null;
  } | null>(null);
  const [importing, setImporting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTally(null);
    setTallyEnabled(false);
    // TALLY_ENABLED が無効のときは導線自体を出さない。
    api<{ ok: true; features: { tally: boolean } }>("/health")
      .then((health) => {
        if (!health.features.tally) return;
        setTallyEnabled(true);
        return api<{ configured: boolean; snapshot: TallySnapshotSummary | null }>("/tally").then(
          setTally,
        );
      })
      .catch(() => setTally({ configured: false, snapshot: null }));
  }, [open]);

  async function importTally() {
    const snapshot = tally?.snapshot;
    if (!snapshot) return;
    setImporting(true);
    try {
      await api("/surveys/from-tally", {
        method: "POST",
        body: JSON.stringify({ snapshotId: snapshot.id, groupId }),
      });
      onError(null);
      await onImported();
      onClose();
    } catch (caught) {
      onError(describeError(caught, "Tally の取り込みに失敗しました。"));
    } finally {
      setImporting(false);
    }
  }

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <input
        ref={input}
        type="file"
        accept=".csv,.tsv,text/csv,text/tab-separated-values"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          if (file.size > MAX_SURVEY_BYTES) {
            onError(`ファイルが大きすぎます (上限 ${formatBytes(MAX_SURVEY_BYTES)})。`);
            return;
          }
          onUpload(file);
          onClose();
        }}
      />
      <Stack direction="row" sx={{ alignItems: "center", px: 3, pt: 2.5, gap: 1 }}>
        <Typography sx={{ fontSize: 17, fontWeight: 700, flexGrow: 1 }}>アンケートを追加</Typography>
        <IconButton size="small" aria-label="閉じる" onClick={onClose} sx={{ color: "text.secondary" }}>
          <CloseIcon fontSize="small" />
        </IconButton>
      </Stack>
      <DialogContent sx={{ px: 3, pt: 1.5, pb: 2 }}>
        <Stack spacing={1.5}>
          <Card
            variant="outlined"
            sx={{ p: 2, cursor: "pointer", "&:hover": { bgcolor: "action.hover" } }}
            onClick={() => input.current?.click()}
          >
            <Stack direction="row" sx={{ alignItems: "center", gap: 1.5 }}>
              <CloudUploadOutlinedIcon color="primary" />
              <Box sx={{ flexGrow: 1 }}>
                <Typography sx={{ fontWeight: 700 }}>CSV / TSV をアップロード</Typography>
                <Typography variant="body2" color="text.secondary">
                  Shift-JIS にも対応します。上限 {formatBytes(MAX_SURVEY_BYTES)}
                </Typography>
              </Box>
              {uploading && <CircularProgress size={18} />}
            </Stack>
          </Card>

          {tallyEnabled && (
            <Card
              variant="outlined"
              sx={{ p: 2, cursor: "pointer", "&:hover": { bgcolor: "action.hover" } }}
              onClick={() => importTally()}
            >
              <Stack direction="row" sx={{ alignItems: "center", gap: 1.5 }}>
                <TableChartOutlinedIcon color={tally?.snapshot ? "primary" : "disabled"} />
                <Typography sx={{ fontWeight: 700, flexGrow: 1 }}>Tally の回答を取り込む</Typography>
                {importing && <CircularProgress size={18} />}
              </Stack>
              {tally && !tally.configured && (
                <Alert severity="info" sx={{ mt: 1.5 }}>
                  Tally が未設定です。左側の「連携」タブで自分のアカウントを連携してください。
                </Alert>
              )}
            </Card>
          )}

          <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
            分析済みのアンケートは、下の一覧からタップして再分析できます。
          </Typography>
          {surveys.length > 0 && (
            <Stack spacing={1} sx={{ maxHeight: 240, overflow: "auto" }}>
              {surveys.map((survey) => (
                <Card
                  key={survey.id}
                  variant="outlined"
                  sx={{ p: 1.5, cursor: "pointer", "&:hover": { bgcolor: "action.hover" } }}
                  onClick={() => {
                    onSelect(survey);
                    onClose();
                  }}
                >
                  <Typography sx={{ fontWeight: 700 }} noWrap>
                    {survey.title}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    {survey.rowCount}行・{survey.columns.length}列
                  </Typography>
                </Card>
              ))}
            </Stack>
          )}
        </Stack>
      </DialogContent>
    </Dialog>
  );
}
