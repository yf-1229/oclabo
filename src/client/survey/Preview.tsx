/** アップロード直後の自動プレビュー: 列ラベルの確認と修正を集計の前に行う。 */

import WarningAmberOutlinedIcon from "@mui/icons-material/WarningAmberOutlined";
import {
  Box,
  Button,
  Card,
  Chip,
  MenuItem,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";
import { useMemo, useState } from "react";
import type { Survey } from "../../shared/domain";
import {
  COLUMN_ROLES,
  QUALITY_LABELS,
  ROLE_LABELS,
  type ColumnLabel,
  type ColumnRole,
  type QualityFlag,
} from "../../shared/labels";

const ROLE_COLORS: Record<ColumnRole, "primary" | "success" | "warning" | "default" | "info" | "secondary" | "error"> = {
  id: "default",
  date: "info",
  category: "secondary",
  amount: "success",
  quantity: "success",
  scale: "warning",
  multi: "primary",
  freetext: "default",
};

/** ラベル修正プレビュー。列カードをタップして役割を直せる。 */
export function SurveyPreview({
  survey,
  labels,
  rows,
  columns,
  saving,
  onLabelsChange,
  onAnalyze,
}: {
  survey: Survey;
  labels: ColumnLabel[];
  rows: string[][];
  columns: string[];
  saving: boolean;
  onLabelsChange: (labels: ColumnLabel[]) => void;
  onAnalyze: () => void;
}) {
  const [editing, setEditing] = useState<string | null>(null);

  const stats = useMemo(() => {
    const missing = labels.reduce(
      (acc, label, index) =>
        acc + (rows.some((row) => (row[index] ?? "").trim() === "") ? 1 : 0),
      0,
    );
    return {
      rows: rows.length,
      columns: columns.length,
      columnsWithMissing: missing,
    };
  }, [labels, rows, columns]);

  const previewRows = useMemo(() => rows.slice(0, 10), [rows]);

  const setRole = (name: string, role: ColumnRole) => {
    onLabelsChange(labels.map((label) => (label.name === name ? { ...label, role } : label)));
    setEditing(null);
  };

  const risky = labels.filter(
    (label) => label.role === "multi" || label.role === "scale" || label.quality.length > 0,
  ).length;

  return (
    <Stack spacing={2} sx={{ mb: 3 }}>
      <Stack direction="row" spacing={1} sx={{ overflowX: "auto", pb: 0.5 }}>
        <Card variant="outlined" sx={{ p: 1.5, minWidth: 110 }}>
          <Typography variant="body2" color="text.secondary">行数</Typography>
          <Typography sx={{ fontWeight: 700, fontSize: 20 }}>{stats.rows.toLocaleString()}</Typography>
        </Card>
        <Card variant="outlined" sx={{ p: 1.5, minWidth: 110 }}>
          <Typography variant="body2" color="text.secondary">列数</Typography>
          <Typography sx={{ fontWeight: 700, fontSize: 20 }}>{stats.columns}</Typography>
        </Card>
        <Card variant="outlined" sx={{ p: 1.5, minWidth: 110 }}>
          <Typography variant="body2" color="text.secondary">欠損ありの列</Typography>
          <Typography sx={{ fontWeight: 700, fontSize: 20 }}>{stats.columnsWithMissing}</Typography>
        </Card>
        <Card variant="outlined" sx={{ p: 1.5, minWidth: 130 }}>
          <Typography variant="body2" color="text.secondary">要確認ラベル</Typography>
          <Typography sx={{ fontWeight: 700, fontSize: 20 }}>{risky}</Typography>
        </Card>
      </Stack>

      <Box>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
          列カードをタップして役割を修正できます。集計はラベル確定後に行われます。
        </Typography>
        <Stack direction="row" spacing={1} sx={{ overflowX: "auto", pb: 0.5 }}>
          {labels.map((label, index) => (
            <Card
              key={label.name}
              variant="outlined"
              onClick={() => setEditing(editing === label.name ? null : label.name)}
              sx={{
                p: 1.5,
                minWidth: 180,
                cursor: "pointer",
                outline: editing === label.name ? "2px solid" : undefined,
                outlineColor: "primary.main",
              }}
            >
              <Stack spacing={0.5}>
                <Typography sx={{ fontWeight: 700, fontSize: 14, wordBreak: "break-all" }} noWrap>
                  {label.name}
                </Typography>
                <Stack direction="row" spacing={0.5} sx={{ flexWrap: "wrap", gap: 0.5 }}>
                  <Chip
                    label={ROLE_LABELS[label.role]}
                    color={ROLE_COLORS[label.role]}
                    size="small"
                  />
                  {label.quality.map((flag: QualityFlag) => (
                    <Chip
                      key={flag}
                      label={QUALITY_LABELS[flag]}
                      size="small"
                      variant="outlined"
                      color={flag === "formatMismatch" ? "error" : "warning"}
                      icon={<WarningAmberOutlinedIcon />}
                    />
                  ))}
                </Stack>
                <Typography variant="caption" color="text.secondary" noWrap>
                  例: {previewRows[0]?.[index] || "-"}
                </Typography>
              </Stack>
              {editing === label.name && (
                <TextField
                  select
                  fullWidth
                  size="small"
                  label="役割"
                  value={label.role}
                  onClick={(event) => event.stopPropagation()}
                  onChange={(event) => setRole(label.name, event.target.value as ColumnRole)}
                  sx={{ mt: 1 }}
                >
                  {COLUMN_ROLES.map((role) => (
                    <MenuItem key={role} value={role}>
                      {ROLE_LABELS[role]}
                    </MenuItem>
                  ))}
                </TextField>
              )}
            </Card>
          ))}
        </Stack>
      </Box>

      <Box sx={{ overflowX: "auto" }}>
        <Table size="small" stickyHeader sx={{ minWidth: Math.max(320, columns.length * 120) }}>
          <TableHead>
            <TableRow>
              {columns.map((column) => (
                <TableCell key={column} sx={{ whiteSpace: "nowrap", fontWeight: 700 }}>
                  {column}
                </TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {previewRows.map((row, rowIndex) => (
              <TableRow key={rowIndex}>
                {columns.map((_, columnIndex) => (
                  <TableCell key={columnIndex} sx={{ whiteSpace: "nowrap", maxWidth: 240 }}>
                    {row[columnIndex]}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Box>

      <Typography variant="caption" color="text.secondary">
        先頭10行を表示中 (全 {stats.rows.toLocaleString()} 行)。ラベルは列名と先頭200行のサンプルから推定しています。
      </Typography>

      <Box>
        <Button variant="contained" disabled={saving} onClick={onAnalyze}>
          {saving ? "保存中..." : `この内容で分析 (全${stats.rows.toLocaleString()}行)`}
        </Button>
      </Box>
    </Stack>
  );
}
