/** 分析画面: テンプレート集計カード + 条件ボトムシート + n数・除外の明示。 */

import DownloadOutlinedIcon from "@mui/icons-material/DownloadOutlined";
import FilterListOutlinedIcon from "@mui/icons-material/FilterListOutlined";
import {
  Box,
  Button,
  Card,
  Chip,
  Dialog,
  DialogContent,
  Divider,
  IconButton,
  Slider,
  Stack,
  Switch,
  Typography,
} from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import { useCallback, useMemo, useState, type ReactNode } from "react";
import type { Survey } from "../../shared/domain";
import {
  applyStudyFilters,
  composition,
  formatNumber,
  multiResponse,
  numericSummary,
  periodRange,
  scaleDistribution,
  textAnalysis,
  timeSeries,
  type StudyFilter,
} from "../../shared/analysis";
import { toNumber, type ColumnLabel } from "../../shared/labels";
import { describeError } from "../errors";
import { exportSvgToPng, HorizontalBars, VerticalBars } from "./charts";

type Draft = {
  category: Record<string, string[]>;
  range: Record<string, [number, number]>;
  periodDays: number | null;
  customFrom: string;
  customTo: string;
  excludeShort: boolean;
};

type ColumnStats = {
  labels: ColumnLabel[];
  categoryChoices: Record<string, string[]>;
  numberExtents: Record<string, { min: number; max: number }>;
  dateColumn: string | null;
  secondsColumn: string | null;
  period: { from: string; to: string } | null;
};

const SMALL_N = 30;

function collectStats(survey: Survey, columns: string[], rows: string[][], labels: ColumnLabel[]): ColumnStats {
  const labelOf = (name: string) => labels.find((label) => label.name === name);
  const categoryChoices: Record<string, string[]> = {};
  const numberExtents: Record<string, { min: number; max: number }> = {};
  let dateColumn: string | null = null;
  let period: { from: string; to: string } | null = null;
  let secondsColumn: string | null = null;

  columns.forEach((column, index) => {
    const label = labelOf(column);
    if (!label) return;
    if (label.role === "category") {
      const counted = new Map<string, number>();
      for (const row of rows) {
        const cell = (row[index] ?? "").trim();
        if (cell !== "") counted.set(cell, (counted.get(cell) ?? 0) + 1);
      }
      const choices = [...counted.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 30)
        .map(([value]) => value);
      if (choices.length > 1) categoryChoices[column] = choices;
    } else if (label.role === "amount" || label.role === "quantity") {
      let min = Number.POSITIVE_INFINITY;
      let max = Number.NEGATIVE_INFINITY;
      for (const row of rows) {
        const value = toNumber(row[index] ?? "");
        if (value === null) continue;
        min = Math.min(min, value);
        max = Math.max(max, value);
      }
      if (Number.isFinite(min) && Number.isFinite(max)) numberExtents[column] = { min, max };
      if (/秒|seconds?|所要|所要時間|回答時間/.test(column)) secondsColumn = secondsColumn ?? column;
    } else if (label.role === "date" && !dateColumn) {
      dateColumn = column;
      period = periodRange(rows, index);
    }
  });

  return { labels, categoryChoices, numberExtents, dateColumn, secondsColumn, period };
}

function draftFilters(draft: Draft, stats: ColumnStats): StudyFilter[] {
  const filters: StudyFilter[] = [];
  for (const [column, values] of Object.entries(draft.category)) {
    if (values.length > 0) filters.push({ kind: "category", column, values });
  }
  for (const [column, [min, max]] of Object.entries(draft.range)) {
    const extent = stats.numberExtents[column];
    if (extent && (min !== extent.min || max !== extent.max)) {
      filters.push({ kind: "range", column, min, max });
    }
  }
  if (stats.dateColumn && (draft.periodDays !== null || draft.customFrom || draft.customTo)) {
    filters.push({
      kind: "period",
      column: stats.dateColumn,
      days: draft.periodDays,
      from: draft.customFrom,
      to: draft.customTo,
    });
  }
  if (stats.secondsColumn && draft.excludeShort) {
    filters.push({ kind: "excludeShortSeconds", column: stats.secondsColumn, seconds: 10 });
  }
  return filters;
}

/** 分析画面。条件を変えると全カードが即時再計算される。 */
export function SurveyAnalyze({
  survey,
  columns,
  rows,
  labels,
  onEditLabels,
  onBack,
  onError,
}: {
  survey: Survey;
  columns: string[];
  rows: string[][];
  labels: ColumnLabel[];
  onEditLabels: () => void;
  onBack: () => void;
  onError: (message: string | null) => void;
}) {
  const stats = useMemo(
    () => collectStats(survey, columns, rows, labels),
    [survey, columns, rows, labels],
  );
  const [sheetOpen, setSheetOpen] = useState(false);
  const [draft, setDraft] = useState<Draft>({
    category: {},
    range: {},
    periodDays: null,
    customFrom: "",
    customTo: "",
    excludeShort: false,
  });

  const filters = useMemo(() => draftFilters(draft, stats), [draft, stats]);

  const boundTime = useMemo(() => {
    if (!stats.dateColumn) return null;
    const index = columns.indexOf(stats.dateColumn);
    const range = periodRange(rows, index);
    return range ? Date.parse(`${range.to}T00:00:00Z`) : null;
  }, [stats.dateColumn, columns, rows]);

  const filtered = useMemo(
    () => applyStudyFilters(rows, columns, filters, boundTime),
    [rows, columns, filters, boundTime],
  );

  const excludedByShort = useMemo(() => {
    if (!stats.secondsColumn || !draft.excludeShort) return 0;
    const kept = applyStudyFilters(
      rows,
      columns,
      [{ kind: "excludeShortSeconds", column: stats.secondsColumn, seconds: 10 }],
      null,
    );
    return rows.length - kept.length;
  }, [stats.secondsColumn, draft.excludeShort, rows, columns]);

  const saveChart = useCallback(
    async (chartId: string, column: string) => {
      const element = document.getElementById(chartId) as SVGSVGElement | null;
      if (!element) return;
      try {
        await exportSvgToPng(element, `${survey.title}-${column}.png`);
      } catch (caught) {
        onError(describeError(caught, "画像の保存に失敗しました。"));
      }
    },
    [survey.title, onError],
  );

  return (
    <Stack spacing={2} sx={{ pb: 8 }}>
      <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap", gap: 1 }}>
        <Button size="small" onClick={onBack}>← 一覧</Button>
        <Button size="small" onClick={onEditLabels}>ラベルを修正</Button>
      </Stack>

      <Card variant="outlined" sx={{ p: 2 }}>
        <Typography sx={{ fontWeight: 700, mb: 1 }}>全体サマリ</Typography>
        <Stack direction="row" spacing={2} sx={{ flexWrap: "wrap", gap: 2 }}>
          <Box>
            <Typography variant="body2" color="text.secondary">有効回答数 (除外後)</Typography>
            <Typography sx={{ fontWeight: 700, fontSize: 20 }}>{filtered.length.toLocaleString()}</Typography>
          </Box>
          <Box>
            <Typography variant="body2" color="text.secondary">全行数</Typography>
            <Typography sx={{ fontWeight: 700, fontSize: 20 }}>{rows.length.toLocaleString()}</Typography>
          </Box>
          {stats.period && (
            <Box>
              <Typography variant="body2" color="text.secondary">回収期間</Typography>
              <Typography sx={{ fontWeight: 700, fontSize: 20 }}>{stats.period.from}〜{stats.period.to}</Typography>
            </Box>
          )}
          {excludedByShort > 0 && (
            <Box>
              <Typography variant="body2" color="text.secondary">除外 (直回答)</Typography>
              <Typography sx={{ fontWeight: 700, fontSize: 20 }}>{excludedByShort.toLocaleString()} 件</Typography>
            </Box>
          )}
        </Stack>
        <Typography variant="body2" sx={{ mt: 1 }}>
          {rows.length.toLocaleString()} 件中 {filtered.length.toLocaleString()} 件が該当
          {filtered.length < SMALL_N && filtered.length > 0 && " — 母数が少ないため参考値"}
        </Typography>
      </Card>

      {columns.map((column, index) => {
        const label = stats.labels.find((item) => item.name === column);
        if (!label || label.role === "id") return null;
        const chartId = `chart-${survey.id}-${index}`;
        return (
          <AnalysisCard
            key={column}
            chartId={chartId}
            column={column}
            role={label.role}
            rows={filtered}
            index={index}
            smallN={filtered.length < SMALL_N}
            onSave={() => saveChart(chartId, column)}
          />
        );
      })}

      <FilterSheet
        open={sheetOpen}
        draft={draft}
        stats={stats}
        onClose={() => setSheetOpen(false)}
        onChange={setDraft}
      />

      <Box
        sx={{
          position: "fixed",
          bottom: 0,
          left: 0,
          right: 0,
          zIndex: (theme) => theme.zIndex.appBar,
          bgcolor: "background.paper",
          borderTop: 1,
          borderColor: "divider",
          px: 2,
          py: 1,
        }}
      >
        <Button
          fullWidth
          startIcon={<FilterListOutlinedIcon />}
          onClick={() => setSheetOpen(true)}
        >
          条件: {filters.length} 件{filters.length === 0 ? " (なし)" : " ✓"} — {filtered.length.toLocaleString()} 件が該当
        </Button>
      </Box>
    </Stack>
  );
}

type AnalysisBody = {
  chart: ReactNode;
  n: number;
  note: string;
  extra?: ReactNode;
};

function AnalysisCard({
  chartId,
  column,
  role,
  rows,
  index,
  smallN,
  onSave,
}: {
  chartId: string;
  column: string;
  role: ColumnLabel["role"];
  rows: string[][];
  index: number;
  smallN: boolean;
  onSave: () => void;
}) {
  const body = useMemo<AnalysisBody>(() => {
    // 役割ごとのテンプレ集計。
    if (role === "multi") {
      const { rows: items, answered } = multiResponse(rows, index);
      return {
        chart: (
          <HorizontalBars
            id={chartId}
            items={items.slice(0, 12).map((item) => ({ ...item, ratio: item.rate }))}
            percent
          />
        ),
        n: answered,
        note: "複数選択 — 回答率 (回答者数が分母)",
      };
    }
    if (role === "scale") {
      const result = scaleDistribution(rows, index);
      return {
        chart: <HorizontalBars id={chartId} items={result.rows} percent />,
        n: result.answered,
        note:
          result.average !== null
            ? `尺度 — 度数分布 (平均 ${formatNumber(result.average)})`
            : "尺度 — 度数分布",
      };
    }
    if (role === "freetext") {
      const result = textAnalysis(rows, index);
      return {
        chart: null,
        n: result.answered,
        note: `フリーテキスト — 平均 ${formatNumber(result.averageLength)} 文字 / 最長 ${result.maxLength} 文字`,
        extra: (
          <Stack direction="row" spacing={0.5} sx={{ flexWrap: "wrap", gap: 0.5 }}>
            {result.keywords.map((keyword) => (
              <Chip key={keyword.word} label={`${keyword.word} (${keyword.count})`} size="small" />
            ))}
          </Stack>
        ),
      };
    }
    if (role === "date") {
      const { points } = timeSeries(rows, index);
      return {
        chart: <VerticalBars id={chartId} items={points} rotateLabels />,
        n: points.reduce((acc, point) => acc + point.count, 0),
        note: "日付 — 時系列の回答数",
      };
    }
    if (role === "amount" || role === "quantity") {
      const { summary, bins } = numericSummary(rows, index);
      return {
        chart: <VerticalBars id={chartId} items={bins} rotateLabels />,
        n: summary.count,
        note: `${role === "amount" ? "金額" : "数量"} — 最小 ${formatNumber(summary.min)} / 中央値 ${formatNumber(summary.median)} / 平均 ${formatNumber(summary.average)} / 最大 ${formatNumber(summary.max)}`,
      };
    }
    const items = composition(rows, index);
    return {
      chart: <HorizontalBars id={chartId} items={items} percent />,
      n: rows.length,
      note: "カテゴリ — 構成比",
    };
  }, [role, rows, index, chartId]);

  return (
    <Card variant="outlined" sx={{ p: 2 }}>
      <Stack direction="row" sx={{ alignItems: "flex-start", gap: 1 }}>
        <Box sx={{ flexGrow: 1, minWidth: 0 }}>
          <Typography sx={{ fontWeight: 700 }} noWrap>{column}</Typography>
          <Typography variant="caption" color="text.secondary">{body.note}</Typography>
        </Box>
        <IconButton size="small" aria-label="画像を保存" onClick={onSave}>
          <DownloadOutlinedIcon fontSize="small" />
        </IconButton>
      </Stack>
      <Stack direction="row" spacing={1} sx={{ alignItems: "center", mt: 0.5, mb: 1 }}>
        <Chip label={`n=${body.n.toLocaleString()}`} size="small" variant="outlined" />
        {smallN && <Chip label="母数が少ないため参考値" size="small" color="warning" />}
      </Stack>
      {body.chart}
      {body.extra}
    </Card>
  );
}

function FilterSheet({
  open,
  draft,
  stats,
  onClose,
  onChange,
}: {
  open: boolean;
  draft: Draft;
  stats: ColumnStats;
  onClose: () => void;
  onChange: (draft: Draft) => void;
}) {
  const toggleCategory = (column: string, value: string) => {
    const current = draft.category[column] ?? [];
    const next = current.includes(value)
      ? current.filter((item) => item !== value)
      : [...current, value];
    onChange({ ...draft, category: { ...draft.category, [column]: next } });
  };

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <Stack direction="row" sx={{ alignItems: "center", px: 3, pt: 2.5, gap: 1 }}>
        <Typography sx={{ fontSize: 17, fontWeight: 700, flexGrow: 1 }}>条件を変更</Typography>
        <IconButton size="small" aria-label="閉じる" onClick={onClose} sx={{ color: "text.secondary" }}>
          <CloseIcon fontSize="small" />
        </IconButton>
      </Stack>
      <DialogContent sx={{ px: 3, pt: 1.5, pb: 2 }}>
        <Stack spacing={2}>
          {stats.secondsColumn && (
            <Box>
              <Stack direction="row" sx={{ alignItems: "center" }}>
                <Typography sx={{ fontWeight: 700, flexGrow: 1 }}>直回答を除外 (10秒未満)</Typography>
                <Switch
                  checked={draft.excludeShort}
                  onChange={(event) => onChange({ ...draft, excludeShort: event.target.checked })}
                />
              </Stack>
              <Typography variant="caption" color="text.secondary">
                対象列: {stats.secondsColumn}
              </Typography>
            </Box>
          )}

          {stats.dateColumn && (
            <Box>
              <Typography sx={{ fontWeight: 700, mb: 1 }}>期間 ({stats.dateColumn})</Typography>
              <Stack direction="row" spacing={1}>
                {[7, 30].map((days) => (
                  <Chip
                    key={days}
                    label={`過去${days}日`}
                    color={draft.periodDays === days ? "primary" : "default"}
                    onClick={() => onChange({ ...draft, periodDays: draft.periodDays === days ? null : days, customFrom: "", customTo: "" })}
                  />
                ))}
                <Chip
                  label="全期間"
                  color={draft.periodDays === null && !draft.customFrom && !draft.customTo ? "primary" : "default"}
                  onClick={() => onChange({ ...draft, periodDays: null, customFrom: "", customTo: "" })}
                />
              </Stack>
            </Box>
          )}

          {Object.entries(stats.categoryChoices).map(([column, values]) => {
            const selected = draft.category[column] ?? [];
            return (
              <Box key={column}>
                <Typography sx={{ fontWeight: 700, mb: 1 }}>{column}</Typography>
                <Stack direction="row" spacing={0.75} sx={{ flexWrap: "wrap", gap: 0.75 }}>
                  {values.map((value) => (
                    <Chip
                      key={value}
                      label={value}
                      color={selected.includes(value) ? "primary" : "default"}
                      variant={selected.includes(value) ? "filled" : "outlined"}
                      onClick={() => toggleCategory(column, value)}
                    />
                  ))}
                </Stack>
              </Box>
            );
          })}

          {Object.entries(stats.numberExtents).map(([column, extent]) => {
            const value = draft.range[column] ?? [extent.min, extent.max];
            return (
              <Box key={column}>
                <Typography sx={{ fontWeight: 700, mb: 1 }}>
                  {column} ({formatNumber(value[0])}〜{formatNumber(value[1])})
                </Typography>
                <Slider
                  min={extent.min}
                  max={extent.max}
                  value={value}
                  valueLabelDisplay="auto"
                  onChange={(_, next) =>
                    onChange({ ...draft, range: { ...draft.range, [column]: next as [number, number] } })
                  }
                  marks={
                    extent.max - extent.min > 4
                      ? undefined
                      : Array.from({ length: extent.max - extent.min + 1 }, (_, i) => ({
                          value: extent.min + i,
                          label: String(extent.min + i),
                        }))
                  }
                />
              </Box>
            );
          })}

          <Divider />
          <Button variant="contained" onClick={onClose}>条件を適用</Button>
        </Stack>
      </DialogContent>
    </Dialog>
  );
}
