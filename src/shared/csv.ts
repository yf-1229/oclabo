/** アンケートCSVのパースとクエリビルダー集計。Worker (取り込み時の検証) とクライアント (分析) の両方から参照する純粋関数のみ。 */

export const MAX_CSV_COLUMNS = 200;

/** RFC 4180 風のパーサー。ダブルクォート (エスケープ含む) と CRLF/LF、任意の区切り文字に対応する。 */
export function parseCsv(text: string, separator = ","): string[][] {
  const rows: string[][] = [];
  let rowCells: string[] = [];
  let field = "";
  let inQuotes = false;
  let i = 0;

  const endRow = () => {
    // 完全な空行 (単一の空フィールド) は行として採らない。
    if (rowCells.length > 1 || rowCells[0] !== "") rows.push(rowCells);
    rowCells = [];
  };

  while (i < text.length) {
    const char = text[i];
    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i++;
        continue;
      }
      field += char;
      i++;
      continue;
    }
    if (char === '"') {
      inQuotes = true;
      i++;
      continue;
    }
    if (char === separator) {
      rowCells.push(field);
      field = "";
      i++;
      continue;
    }
    if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i++;
      rowCells.push(field);
      field = "";
      endRow();
      i++;
      continue;
    }
    field += char;
    i++;
  }
  rowCells.push(field);
  endRow();
  return rows;
}

export type ParsedSurvey = {
  columns: string[];
  rows: string[][];
};

/** バイト列を UTF-8 (不可なら Shift-JIS) でデコードし、区切り文字 (カンマかタブ) を判定する。 */
export function decodeSurveyBytes(bytes: ArrayBuffer): { text: string; separator: string } {
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    try {
      text = new TextDecoder("shift_jis", { fatal: true }).decode(bytes);
    } catch {
      text = new TextDecoder("utf-8").decode(bytes);
    }
  }
  const lineEnd = text.indexOf("\n");
  const firstLine = text.slice(0, lineEnd === -1 ? text.length : lineEnd);
  const tabs = (firstLine.match(/\t/g) ?? []).length;
  const commas = (firstLine.match(/,/g) ?? []).length;
  return { text, separator: tabs > commas ? "\t" : "," };
}

/** 1行目をヘッダーとして解釈する。空ヘッダーは "列N" に置き換え、重複する列名には接尾辞を付ける。 */
export function parseSurveyCsv(text: string, separator = ","): ParsedSurvey | null {
  const table = parseCsv(text, separator);
  if (table.length < 2) return null;
  const header = table[0]!;
  if (header.length === 0 || header.length > MAX_CSV_COLUMNS) return null;

  const columns: string[] = [];
  const seen = new Map<string, number>();
  header.forEach((raw, index) => {
    let name = raw!.trim();
    if (!name) name = `列${index + 1}`;
    const count = seen.get(name) ?? 0;
    seen.set(name, count + 1);
    if (count > 0) name = `${name} (${count + 1})`;
    columns.push(name);
  });

  const width = header.length;
  const rows = table.slice(1).filter((row) => row.some((cell) => cell.trim() !== ""));
  return { columns, rows: rows.map((row) => normalizeRow(row, width)) };
}

function normalizeRow(row: string[], width: number) {
  if (row.length === width) return row;
  if (row.length > width) return row.slice(0, width);
  return [...row, ...Array.from({ length: width - row.length }, () => "")];
}

export const FILTER_OPERATORS = [
  "eq",
  "neq",
  "contains",
  "notContains",
  "gt",
  "gte",
  "lt",
  "lte",
  "empty",
  "notEmpty",
] as const;
export type FilterOperator = (typeof FILTER_OPERATORS)[number];

export const FILTER_OPERATOR_LABELS: Record<FilterOperator, string> = {
  eq: "等しい",
  neq: "等しくない",
  contains: "含む",
  notContains: "含まない",
  gt: "より大きい",
  gte: "以上",
  lt: "より小さい",
  lte: "以下",
  empty: "空",
  notEmpty: "空でない",
};

export type FilterCondition = {
  column: string;
  operator: FilterOperator;
  value: string;
};

export type AggregateKind = "count" | "sum" | "avg" | "min" | "max" | "distinct";

export const AGGREGATE_LABELS: Record<AggregateKind, string> = {
  count: "件数",
  sum: "合計",
  avg: "平均",
  min: "最小",
  max: "最大",
  distinct: "ユニーク数",
};

function numeric(value: string): number | null {
  const trimmed = value.trim().replace(/,/g, "");
  if (!trimmed || trimmed === "-") return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

export function applyFilter(rows: string[][], columns: string[], condition: FilterCondition): string[][] {
  const index = columns.indexOf(condition.column);
  if (index === -1) return rows;
  const target = numeric(condition.value);
  return rows.filter((row) => {
    const cell = row[index] ?? "";
    const cellNumber = numeric(cell);
    switch (condition.operator) {
      case "eq":
        return target !== null && cellNumber !== null ? cellNumber === target : cell.trim() === condition.value.trim();
      case "neq":
        return target !== null && cellNumber !== null
          ? cellNumber !== target
          : cell.trim() !== condition.value.trim();
      case "contains":
        return cell.includes(condition.value);
      case "notContains":
        return !cell.includes(condition.value);
      case "gt":
        return cellNumber !== null && target !== null && cellNumber > target;
      case "gte":
        return cellNumber !== null && target !== null && cellNumber >= target;
      case "lt":
        return cellNumber !== null && target !== null && cellNumber < target;
      case "lte":
        return cellNumber !== null && target !== null && cellNumber <= target;
      case "empty":
        return cell.trim() === "";
      case "notEmpty":
        return cell.trim() !== "";
    }
  });
}

export function applyFilters(
  rows: string[][],
  columns: string[],
  conditions: FilterCondition[],
): string[][] {
  return conditions.reduce((acc, condition) => applyFilter(acc, columns, condition), rows);
}

export type Aggregation = {
  /** グループ化する列 (複数可)。空なら全体を 1 グループとして集計する。 */
  groupBy: string[];
  /** 集計対象の数値列と集計方法。 */
  metrics: Array<{ column: string; kind: AggregateKind }>;
};

export type AggregationResult = {
  header: string[];
  rows: string[][];
};

/** クエリビルダーの定義に従って集計する。結果は件数降順。 */
export function aggregate(
  rows: string[][],
  columns: string[],
  aggregation: Aggregation,
): AggregationResult {
  const groupIndices = aggregation.groupBy
    .map((column) => columns.indexOf(column))
    .filter((index) => index !== -1);
  const metricEntries = aggregation.metrics
    .map((metric) => ({
      ...metric,
      index: columns.indexOf(metric.column),
    }))
    .filter((metric) => metric.index !== -1 && metric.kind !== "count");

  const header = [
    ...aggregation.groupBy,
    AGGREGATE_LABELS.count,
    ...metricEntries.map((metric) => `${metric.column} (${AGGREGATE_LABELS[metric.kind]})`),
  ];

  const groups = new Map<string, { keys: string[]; rows: string[][] }>();
  for (const row of rows) {
    const keys = groupIndices.map((index) => row[index] ?? "");
    const key = keys.join("\u0000");
    let group = groups.get(key);
    if (!group) {
      group = { keys, rows: [] };
      groups.set(key, group);
    }
    group.rows.push(row);
  }

  const result: string[][] = [];
  for (const group of groups.values()) {
    const values: string[] = [];
    for (const metric of metricEntries) {
      const numbers = group.rows
        .map((row) => numeric(row[metric.index] ?? ""))
        .filter((value): value is number => value !== null);
      let computed: number;
      switch (metric.kind) {
        case "sum":
          computed = numbers.reduce((acc, value) => acc + value, 0);
          break;
        case "avg":
          computed = numbers.length ? numbers.reduce((acc, value) => acc + value, 0) / numbers.length : 0;
          break;
        case "min":
          computed = numbers.length ? Math.min(...numbers) : 0;
          break;
        case "max":
          computed = numbers.length ? Math.max(...numbers) : 0;
          break;
        case "distinct":
          computed = new Set(group.rows.map((row) => (row[metric.index] ?? "").trim())).size;
          break;
        default:
          computed = 0;
      }
      values.push(formatNumber(computed));
    }
    result.push([...group.keys, String(group.rows.length), ...values]);
  }

  result.sort((a, b) => Number(b[aggregation.groupBy.length]) - Number(a[aggregation.groupBy.length]));
  return { header, rows: result };
}

function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return "";
  return Number.isInteger(value) ? String(value) : String(Math.round(value * 100) / 100);
}

export function toCsvText(header: string[], rows: string[][]): string {
  return [header, ...rows]
    .map((row) => row.map((cell) => (/[",\n\r]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell)).join(","))
    .join("\r\n");
}
