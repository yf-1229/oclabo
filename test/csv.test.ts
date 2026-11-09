import { describe, expect, test } from "vitest";
import {
  aggregate,
  decodeSurveyBytes,
  applyFilters,
  parseCsv,
  parseSurveyCsv,
  toCsvText,
  type FilterCondition,
} from "../src/shared/csv";

describe("parseCsv", () => {
  test("シンプルなCSV", () => {
    expect(parseCsv("a,b\nc,d")).toEqual([
      ["a", "b"],
      ["c", "d"],
    ]);
  });

  test("クォート・エスケープ・改行入りフィールド", () => {
    expect(parseCsv('"a,1","b""2","c\n3",d')).toEqual([["a,1", 'b"2', "c\n3", "d"]]);
  });

  test("CRLF と末尾の空行", () => {
    expect(parseCsv("a,b\r\nc,d\r\n\r\n")).toEqual([
      ["a", "b"],
      ["c", "d"],
    ]);
  });
});

describe("parseSurveyCsv", () => {
  test("列名の正規化と空行除去", () => {
    const parsed = parseSurveyCsv("A,,A\n1,2,3\n\n4,5,6\n");
    expect(parsed).toEqual({
      columns: ["A", "列2", "A (2)"],
      rows: [
        ["1", "2", "3"],
        ["4", "5", "6"],
      ],
    });
  });

  test("行数が少ないデータは不足列を空で埋める", () => {
    const parsed = parseSurveyCsv("A,B\n1");
    expect(parsed?.rows).toEqual([["1", ""]]);
  });

  test("ヘッダーだけのCSVはnull", () => {
    expect(parseSurveyCsv("a,b")).toBeNull();
    expect(parseSurveyCsv("")).toBeNull();
  });
});

describe("applyFilters", () => {
  const columns = ["名前", "点数", "備考"];
  const rows = [
    ["佐藤", "80", "良し"],
    ["田中", "65", ""],
    ["鈴木", "90", "優"],
  ];
  const filter = (condition: FilterCondition) => applyFilters(rows, columns, [condition]);

  test("数値比較は数値として扱う", () => {
    const result = filter({ column: "点数", operator: "gte", value: "80" });
    expect(result.map((row) => row[0])).toEqual(["佐藤", "鈴木"]);
  });

  test("文字列の等価", () => {
    expect(filter({ column: "名前", operator: "eq", value: "田中" })).toEqual([
      ["田中", "65", ""],
    ]);
  });

  test("contains / notContains / empty / notEmpty", () => {
    expect(filter({ column: "備考", operator: "empty", value: "" }).length).toBe(1);
    expect(filter({ column: "備考", operator: "notEmpty", value: "" }).length).toBe(2);
    expect(filter({ column: "名前", operator: "contains", value: "藤" }).length).toBe(1);
    expect(filter({ column: "名前", operator: "notContains", value: "藤" }).length).toBe(2);
  });

  test("複数条件はAND", () => {
    const result = applyFilters(rows, columns, [
      { column: "点数", operator: "gte", value: "60" },
      { column: "点数", operator: "lt", value: "90" },
    ]);
    expect(result.map((row) => row[0])).toEqual(["佐藤", "田中"]);
  });

  test("未知の列はフィルタしない", () => {
    expect(filter({ column: "無い列", operator: "eq", value: "x" }).length).toBe(3);
  });
});

describe("aggregate", () => {
  const columns = ["チーム", "回答者", "満足度"];
  const rows = [
    ["A", "佐藤", "5"],
    ["A", "田中", "3"],
    ["B", "鈴木", "4"],
    ["A", "木村", "未回答"],
  ];

  test("グループ化で件数と平均", () => {
    const result = aggregate(rows, columns, {
      groupBy: ["チーム"],
      metrics: [{ column: "満足度", kind: "avg" }],
    });
    expect(result.header).toEqual(["チーム", "件数", "満足度 (平均)"]);
    expect(result.rows).toEqual([
      ["A", "3", "4"],
      ["B", "1", "4"],
    ]);
  });

  test("複数列のグループ化と合計・ユニーク数", () => {
    const result = aggregate(rows, columns, {
      groupBy: ["チーム"],
      metrics: [
        { column: "満足度", kind: "sum" },
        { column: "回答者", kind: "distinct" },
      ],
    });
    expect(result.rows[0]).toEqual(["A", "3", "8", "3"]);
  });

  test("グループ化なしは全体1行", () => {
    const result = aggregate(rows, columns, {
      groupBy: [],
      metrics: [{ column: "満足度", kind: "max" }],
    });
    expect(result.rows).toEqual([["4", "5"]]);
  });
});

describe("toCsvText", () => {
  test("クォートが必要なフィールドをエスケープする", () => {
    expect(toCsvText(["a", "b"], [["x,y"], ['"q"']])).toBe('a,b\r\n"x,y"\r\n"""q"""');
  });
});

describe("TSV とデコード", () => {
  test("タブ区切り", () => {
    expect(parseCsv("a\tb\n1\t2", "\t")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });

  test("TSV をヘッダー付きで解釈", () => {
    const parsed = parseSurveyCsv("性別\t満足度\n男性\t4", "\t");
    expect(parsed!.columns).toEqual(["性別", "満足度"]);
  });

  test("decodeSurveyBytes: UTF-8 はそのまま", async () => {
    const bytes = new TextEncoder().encode("名前,回答\n太郎,はい");
    const decoded = decodeSurveyBytes(bytes.buffer);
    expect(decoded.separator).toBe(",");
    expect(decoded.text).toContain("太郎");
  });

  test("decodeSurveyBytes: Shift-JIS をフォールバック", () => {
    const shiftJis = Uint8Array.from([0x89, 0x9e, 0x93, 0x9a, 0x2c, 0x0a]); // 「応答,\n」
    const decoded = decodeSurveyBytes(shiftJis.buffer);
    expect(decoded.text.startsWith("応答")).toBe(true);
  });

  test("decodeSurveyBytes: タブ優先の判定", () => {
    const bytes = new TextEncoder().encode("名前\t\t回答\n太郎\t\tはい");
    expect(decodeSurveyBytes(bytes.buffer).separator).toBe("\t");
  });
});
