import AddIcon from "@mui/icons-material/Add";
import DeleteOutlinedIcon from "@mui/icons-material/DeleteOutlined";
import DownloadIcon from "@mui/icons-material/Download";
import UploadFileOutlinedIcon from "@mui/icons-material/UploadFileOutlined";
import {
  Alert,
  Box,
  Button,
  Card,
  IconButton,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AGGREGATE_LABELS,
  aggregate,
  applyFilters,
  FILTER_OPERATORS,
  FILTER_OPERATOR_LABELS,
  parseSurveyCsv,
  toCsvText,
  type AggregateKind,
  type Aggregation,
  type FilterCondition,
  type FilterOperator,
} from "../shared/csv";
import type { Survey } from "../shared/domain";
import { formatBytes, MAX_SURVEY_BYTES } from "../shared/limits";
import { api } from "./api";
import { describeError } from "./errors";
import { Empty, PageHeader } from "./PageHeader";
import { usePermissions } from "./permissions";

const METRIC_KINDS: AggregateKind[] = ["sum", "avg", "min", "max", "distinct"];

export function SurveyPage({
  version,
  groupId,
  onChanged,
  focusId,
}: {
  version: number;
  groupId: string;
  onChanged: () => void;
  /** 指定すると初回読み込み時にこのアンケートを選択する (?survey= の宛先)。 */
  focusId?: string | null;
}) {
  const [surveys, setSurveys] = useState<Survey[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const focusedOnce = useRef(false);
  const { can } = usePermissions();
  const canImport = can("survey.import");
  const canDelete = can("survey.delete");
  const query = `?groupId=${encodeURIComponent(groupId)}`;

  const load = useCallback(async () => {
    try {
      const data = await api<{ surveys: Survey[] }>(`/surveys${query}`);
      setSurveys(data.surveys);
      setError(null);
      setSelectedId((current) => {
        const list = data.surveys;
        if (focusId && !focusedOnce.current && list.some((survey) => survey.id === focusId)) {
          focusedOnce.current = true;
          return focusId;
        }
        return current && list.some((survey) => survey.id === current) ? current : null;
      });
    } catch (caught) {
      setError(describeError(caught, "処理に失敗しました。"));
    }
  }, [query, focusId]);

  useEffect(() => {
    void load();
  }, [load, version]);

  async function upload(file: File) {
    setUploading(true);
    try {
      const form = new FormData();
      form.set("file", file);
      form.set("groupId", groupId);
      const data = await api<{ survey: Survey }>("/surveys", { method: "POST", body: form });
      await load();
      setSelectedId(data.survey.id);
      setError(null);
    } catch (caught) {
      setError(describeError(caught, "処理に失敗しました。"));
    } finally {
      setUploading(false);
    }
  }

  async function remove(survey: Survey) {
    if (!confirm(`「${survey.title}」を削除しますか?`)) return;
    try {
      await api(`/surveys/${survey.id}`, { method: "DELETE" });
      await load();
      onChanged();
    } catch (caught) {
      setError(describeError(caught, "処理に失敗しました。"));
    }
  }

  const selected = surveys.find((survey) => survey.id === selectedId) ?? null;

  return (
    <Box>
      <PageHeader
        title="アンケート分析"
        description="CSVをアップロードして、フィルタと集計で自由に分析できます。"
      />
      <input
        ref={input}
        type="file"
        accept=".csv,text/csv"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) {
            if (file.size > MAX_SURVEY_BYTES) {
              setError(`ファイルが大きすぎます (上限 ${formatBytes(MAX_SURVEY_BYTES)})。`);
            } else {
              void upload(file);
            }
          }
        }}
      />
      {canImport && (
        <Button
          startIcon={<UploadFileOutlinedIcon />}
          variant="outlined"
          disabled={uploading}
          onClick={() => input.current?.click()}
          sx={{ mb: 2 }}
        >
          {uploading ? "アップロード中..." : "CSVをアップロード"}
        </Button>
      )}
      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}
      {surveys.length === 0 ? (
        <Empty>まだアンケートがありません。</Empty>
      ) : (
        <Stack spacing={1} sx={{ mb: 3 }}>
          {surveys.map((survey) => (
            <Card
              key={survey.id}
              variant="outlined"
              sx={{
                p: 1.5,
                display: "flex",
                alignItems: "center",
                gap: 2,
                cursor: "pointer",
                bgcolor: survey.id === selectedId ? "action.selected" : undefined,
              }}
              onClick={() => setSelectedId(survey.id)}
            >
              <Box sx={{ flexGrow: 1, minWidth: 0 }}>
                <Typography sx={{ fontWeight: 700 }}>{survey.title}</Typography>
                <Typography variant="body2" color="text.secondary" noWrap>
                  {survey.rowCount}行・{survey.columns.length}列・{survey.fileName}
                </Typography>
              </Box>
              <IconButton
                aria-label="ダウンロード"
                onClick={async (event) => {
                  event.stopPropagation();
                  try {
                    const data = await api<{ csv: string }>(`/surveys/${survey.id}`);
                    const url = URL.createObjectURL(new Blob([data.csv], { type: "text/csv" }));
                    const anchor = document.createElement("a");
                    anchor.href = url;
                    anchor.download = survey.fileName || `${survey.title}.csv`;
                    anchor.click();
                    URL.revokeObjectURL(url);
                  } catch (caught) {
                    setError(describeError(caught, "処理に失敗しました。"));
                  }
                }}
              >
                <DownloadIcon fontSize="small" />
              </IconButton>
              {canDelete && (
                <IconButton aria-label="削除" onClick={(event) => {
                  event.stopPropagation();
                  void remove(survey);
                }}>
                  <DeleteOutlinedIcon fontSize="small" />
                </IconButton>
              )}
            </Card>
          ))}
        </Stack>
      )}
      {selected && (
        <SurveyAnalyzer
          key={selected.id}
          surveyId={selected.id}
          onError={setError}
        />
      )}
    </Box>
  );
}

type AnalyzerState = {
  survey: Survey;
  csv: string;
};

function SurveyAnalyzer({
  surveyId,
  onError,
}: {
  surveyId: string;
  onError: (message: string | null) => void;
}) {
  const [state, setState] = useState<AnalyzerState | null>(null);
  const [filters, setFilters] = useState<FilterCondition[]>([]);
  const [groupColumns, setGroupColumns] = useState<string[]>([]);
  const [metrics, setMetrics] = useState<Array<{ column: string; kind: AggregateKind }>>([]);
  const [view, setView] = useState<"rows" | "aggregate">("rows");

  useEffect(() => {
    setState(null);
    api<AnalyzerState>(`/surveys/${surveyId}`)
      .then((data) => {
        setState(data);
        onError(null);
      })
      .catch((caught) => {
        onError(describeError(caught, "アンケートを読み込めませんでした。"));
      });
  }, [surveyId, onError]);

  const parsed = useMemo(() => (state ? parseSurveyCsv(state.csv) : null), [state]);

  const filtered = useMemo(() => {
    if (!parsed) return [];
    return applyFilters(parsed.rows, parsed.columns, filters);
  }, [parsed, filters]);

  const result = useMemo(() => {
    if (!parsed) return null;
    return aggregate(filtered, parsed.columns, { groupBy: groupColumns, metrics });
  }, [parsed, filtered, groupColumns, metrics]);

  if (!parsed || !state) return null;
  const { columns } = parsed;

  const grouped = new Set(groupColumns);
  const metricColumns = new Set(metrics.map((metric) => `${metric.column}:${metric.kind}`));

  const updateFilter = (index: number, patch: Partial<FilterCondition>) =>
    setFilters((current) => current.map((condition, i) => (i === index ? { ...condition, ...patch } : condition)));

  const toggleGroup = (column: string) =>
    setGroupColumns((current) =>
      current.includes(column) ? current.filter((value) => value !== column) : [...current, column],
    );

  const downloadResult = () => {
    if (!parsed || !result) return;
    const body = view === "aggregate" ? result.rows : filtered;
    const header = view === "aggregate" ? result.header : columns;
    const url = URL.createObjectURL(new Blob([toCsvText(header, body)], { type: "text/csv" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${state.survey.title}${
      view === "aggregate" ? "_集計" : "_抽出"
    }.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Card variant="outlined" sx={{ p: 2 }}>
      <Stack direction="row" sx={{ alignItems: "center", mb: 2 }}>
        <Typography sx={{ fontWeight: 700, mr: 1 }}>{state.survey.title}</Typography>
        <Typography variant="body2" color="text.secondary">
          {filtered.length} / {state.survey.rowCount} 行
        </Typography>
        <Box sx={{ flexGrow: 1 }} />
        <Button startIcon={<DownloadIcon />} size="small" onClick={downloadResult}>
          CSV出力
        </Button>
      </Stack>

      <Stack direction="row" spacing={1} sx={{ mb: 2 }}>
        <Button
          size="small"
          variant={view === "rows" ? "contained" : "text"}
          onClick={() => setView("rows")}
        >
          行を表示
        </Button>
        <Button
          size="small"
          variant={view === "aggregate" ? "contained" : "text"}
          onClick={() => setView("aggregate")}
        >
          集計
        </Button>
      </Stack>

      <Stack spacing={1} sx={{ mb: 2 }}>
        {filters.map((condition, index) => (
          <Stack key={index} direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ alignItems: { sm: "center" } }}>
            <TextField
              select
              label="列"
              value={condition.column}
              onChange={(event) => updateFilter(index, { column: event.target.value })}
              sx={{ minWidth: 160 }}
              size="small"
            >
              {columns.map((column) => (
                <MenuItem key={column} value={column}>
                  {column}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              select
              label="条件"
              value={condition.operator}
              onChange={(event) =>
                updateFilter(index, { operator: event.target.value as FilterOperator })
              }
              sx={{ minWidth: 130 }}
              size="small"
            >
              {FILTER_OPERATORS.map((operator) => (
                <MenuItem key={operator} value={operator}>
                  {FILTER_OPERATOR_LABELS[operator]}
                </MenuItem>
              ))}
            </TextField>
            {condition.operator !== "empty" && condition.operator !== "notEmpty" && (
              <TextField
                label="値"
                value={condition.value}
                onChange={(event) => updateFilter(index, { value: event.target.value })}
                sx={{ minWidth: 180 }}
                size="small"
              />
            )}
            <IconButton
              aria-label="条件を削除"
              onClick={() => setFilters((current) => current.filter((_, i) => i !== index))}
            >
              <DeleteOutlinedIcon fontSize="small" />
            </IconButton>
          </Stack>
        ))}
        <Box>
          <Button
            startIcon={<AddIcon />}
            size="small"
            onClick={() =>
              setFilters((current) => [
                ...current,
                { column: columns[0] ?? "", operator: "eq", value: "" },
              ])
            }
          >
            条件を追加
          </Button>
        </Box>
      </Stack>

      <Stack direction={{ xs: "column", sm: "row" }} spacing={2} sx={{ mb: 2 }}>
        <Stack spacing={0.5} sx={{ minWidth: 220 }}>
          <Typography variant="body2" sx={{ fontWeight: 700 }}>
            グループ化
          </Typography>
          <Box sx={{ maxHeight: 200, overflowY: "auto" }}>
            {columns.map((column) => (
              <Typography
                key={column}
                component="button"
                type="button"
                onClick={() => toggleGroup(column)}
                sx={{
                  all: "unset",
                  cursor: "pointer",
                  display: "block",
                  px: 1,
                  py: 0.25,
                  borderRadius: 1,
                  bgcolor: grouped.has(column) ? "action.selected" : undefined,
                  "&:hover": { bgcolor: "action.hover" },
                }}
              >
                {column}
              </Typography>
            ))}
          </Box>
        </Stack>
        <Stack spacing={0.5} sx={{ minWidth: 260 }}>
          <Typography variant="body2" sx={{ fontWeight: 700 }}>
            集計する列
          </Typography>
          <Box sx={{ maxHeight: 200, overflowY: "auto" }}>
            {columns.map((column) =>
              METRIC_KINDS.map((kind) => (
                <Typography
                  key={`${column}:${kind}`}
                  component="button"
                  type="button"
                  onClick={() =>
                    setMetrics((current) => {
                      const entry = `${column}:${kind}`;
                      const next = current.filter(
                        (metric) => `${metric.column}:${metric.kind}` !== entry,
                      );
                      return next.length === current.length
                        ? [...current, { column, kind }]
                        : next;
                    })
                  }
                  sx={{
                    all: "unset",
                    cursor: "pointer",
                    display: "block",
                    px: 1,
                    py: 0.25,
                    borderRadius: 1,
                    bgcolor: metricColumns.has(`${column}:${kind}`) ? "action.selected" : undefined,
                    "&:hover": { bgcolor: "action.hover" },
                  }}
                >
                  {AGGREGATE_LABELS[kind]}: {column}
                </Typography>
              )),
            )}
          </Box>
        </Stack>
      </Stack>

      {view === "aggregate" && !groupColumns.length && !metrics.length && (
        <Alert severity="info">
          グループ化する列または集計する列を選ぶと、ここに集計結果が表示されます。
        </Alert>
      )}
      {view === "aggregate" && result && (
        <ResultTable header={result.header} rows={result.rows} />
      )}
      {view === "rows" && filtered.length > 0 && (
        <ResultTable header={columns} rows={filtered.slice(0, 200)} />
      )}
      {view === "rows" && filtered.length === 0 && <Empty>条件に一致する行がありません。</Empty>}
      {view === "rows" && filtered.length > 200 && (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
          先頭200行を表示中 (全{filtered.length}行)。CSV出力から全件をダウンロードできます。
        </Typography>
      )}
    </Card>
  );
}

function ResultTable({ header, rows }: { header: string[]; rows: string[][] }) {
  return (
    <Box sx={{ overflowX: "auto" }}>
      <Box component="table" sx={{ borderCollapse: "collapse", width: "100%", fontSize: 13 }}>
        <Box component="thead">
          <Box component="tr">
            {header.map((column) => (
              <Box
                component="th"
                key={column}
                sx={{
                  textAlign: "left",
                  fontWeight: 700,
                  px: 1,
                  py: 0.75,
                  borderBottom: "2px solid",
                  borderColor: "divider",
                  whiteSpace: "nowrap",
                }}
              >
                {column}
              </Box>
            ))}
          </Box>
        </Box>
        <Box component="tbody">
          {rows.map((row, index) => (
            <Box component="tr" key={index}>
              {row.map((cell, cellIndex) => (
                <Box
                  component="td"
                  key={cellIndex}
                  sx={{ px: 1, py: 0.6, borderBottom: "1px solid", borderColor: "divider" }}
                >
                  {cell}
                </Box>
              ))}
            </Box>
          ))}
        </Box>
      </Box>
    </Box>
  );
}
