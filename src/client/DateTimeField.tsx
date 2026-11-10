import { useState } from "react";
import AccessTimeIcon from "@mui/icons-material/AccessTimeOutlined";
import CalendarTodayIcon from "@mui/icons-material/CalendarToday";
import CloseIcon from "@mui/icons-material/Close";
import { Box, Chip, IconButton, Stack, TextField, Typography } from "@mui/material";
import {
  formatDueWithWeekday,
  quickDue,
} from "../shared/time";

const QUICK_OPTIONS = [
  ["today", "今日"],
  ["tomorrow", "明日"],
  ["weekend", "今週末"],
  ["nextweek", "来週"],
] as const;

/** 値から時刻部分を取り出す。時刻なし (23:59 は日付のみ扱い) は空。 */
function timePart(value: string): string {
  const time = value.length > 10 ? value.slice(11, 16) : "";
  return time === "23:59" ? "" : time;
}

/**
 * Todoist 風の日時指定。日付と時刻は完全に独立した入力で、それぞれ単独で設定・変更できる。
 * value は "" か JST の "YYYY-MM-DDTHH:mm"。時刻を空にすると 23:59 (日付のみ) 扱い。
 * 日付が未設定の間に入力した時刻は保持され、日付が決まった時点で反映される。
 */
export function DateTimeField({
  value,
  onChange,
  label,
  quick = false,
  clearable = false,
  required = false,
  boxed = false,
  dateOnly = false,
  minWidth = 210,
}: {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  quick?: boolean;
  clearable?: boolean;
  required?: boolean;
  boxed?: boolean;
  /** 値を日付のみ (YYYY-MM-DD) にする。時刻入力を隠し、クイック候補も日付を返す。 */
  dateOnly?: boolean;
  minWidth?: number;
}) {
  const date = value.slice(0, 10);
  const [time, setTime] = useState(() => timePart(value));
  // 自分が出した値と異なる = 外部から変更されたので時刻も取り直す
  const [emitted, setEmitted] = useState(value);
  if (value !== emitted) {
    setEmitted(value);
    setTime(timePart(value));
  }
  const inputSx = boxed
    ? {
        "& .MuiInputLabel-root": { display: "none" },
        "& .MuiOutlinedInput-root": {
          borderRadius: 0,
          minHeight: 34,
          "& .MuiOutlinedInput-notchedOutline": { borderColor: "divider" },
        },
      }
    : undefined;

  function emit(nextDate: string, nextTime: string) {
    if (!nextDate) {
      onChange("");
      return;
    }
    onChange(dateOnly ? nextDate : `${nextDate}T${nextTime || "23:59"}`);
  }

  function applyQuick(kind: (typeof QUICK_OPTIONS)[number][0]) {
    // クイック候補は日付だけ動かし、時刻は現在の選択 (なければ親の値) のままにする
    const next = quickDue(kind, value);
    if (dateOnly) {
      onChange(next.slice(0, 10));
      return;
    }
    emit(next.slice(0, 10), time);
  }

  function clear() {
    setTime("");
    onChange("");
  }

  return (
    <Box sx={{ minWidth }}>
      {quick && (
        <Stack direction="row" spacing={0.75} sx={{ flexWrap: "wrap", rowGap: 0.75, mb: 1 }}>
          {QUICK_OPTIONS.map(([kind, text]) => (
            <Chip
              key={kind}
              size="small"
              variant="outlined"
              label={text}
              onClick={() => applyQuick(kind)}
              sx={{ borderColor: "divider" }}
            />
          ))}
          {clearable && (
            <Chip
              size="small"
              variant="outlined"
              label="なし"
              onClick={clear}
              sx={{ borderColor: "divider" }}
            />
          )}
        </Stack>
      )}
      <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
        <TextField
          type="date"
          label={label}
          value={date}
          onChange={(event) => emit(event.target.value, time)}
          slotProps={{
            inputLabel: { shrink: true },
            htmlInput: { "aria-label": `${label ?? "日付"}の日付` },
            input: {
              startAdornment: (
                <CalendarTodayIcon sx={{ fontSize: 18, mr: 1, color: "text.secondary" }} />
              ),
            },
          }}
          required={required}
          sx={{ ...inputSx, flex: 1 }}
        />
        {!dateOnly && (
          <TextField
            type="time"
            value={time}
            onChange={(event) => {
              setTime(event.target.value);
              emit(date, event.target.value);
            }}
          slotProps={{
            htmlInput: { "aria-label": `${label ?? "日付"}の時刻` },
            input: {
              startAdornment: (
                <AccessTimeIcon sx={{ fontSize: 18, mr: 1, color: "text.secondary" }} />
              ),
            },
          }}
            sx={{ ...inputSx, width: 130 }}
          />
        )}
        {clearable && (
          <IconButton size="small" onClick={clear} aria-label={`${label ?? "日付"}を削除`}>
            <CloseIcon sx={{ fontSize: 18 }} />
          </IconButton>
        )}
      </Stack>
      {value ? (
        <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.5 }}>
          {formatDueWithWeekday(value)}
        </Typography>
      ) : !dateOnly && time ? (
        <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.5 }}>
          {time} (日付未設定)
        </Typography>
      ) : null}
    </Box>
  );
}
