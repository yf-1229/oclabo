import { nowJst } from "./time";

export type MonthDay = {
  /** YYYY-MM-DD */
  date: string;
  day: number;
  /** 表示中の月に属するか (前後の月の日は false)。 */
  inMonth: boolean;
  /** 0=日曜 ... 6=土曜 */
  weekday: number;
};

/** 月初の曜日に合わせて 6 週 × 7 日のグリッドを作る。 */
export function monthGrid(year: number, month: number): MonthDay[][] {
  const first = new Date(Date.UTC(year, month - 1, 1));
  const start = new Date(first);
  start.setUTCDate(1 - first.getUTCDay());

  const weeks: MonthDay[][] = [];
  for (let week = 0; week < 6; week += 1) {
    const days: MonthDay[] = [];
    for (let day = 0; day < 7; day += 1) {
      const current = new Date(start);
      current.setUTCDate(start.getUTCDate() + week * 7 + day);
      const iso = current.toISOString().slice(0, 10);
      days.push({
        date: iso,
        day: current.getUTCDate(),
        inMonth: current.getUTCMonth() === month - 1,
        weekday: current.getUTCDay(),
      });
    }
    weeks.push(days);
  }
  return weeks;
}

export function monthRange(year: number, month: number): { from: string; to: string } {
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    from: `${year}-${String(month).padStart(2, "0")}-01`,
    to: `${year}-${String(month).padStart(2, "0")}-${String(last).padStart(2, "0")}`,
  };
}

export function shiftMonth(year: number, month: number, delta: number) {
  const date = new Date(Date.UTC(year, month - 1 + delta, 1));
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1 };
}

/** 現在の JST 月 (YYYY, M)。 */
export function currentMonth(now = nowJst()) {
  const [year = 0, month = 0] = now.slice(0, 7).split("-").map(Number);
  return { year, month };
}

export function monthLabel(year: number, month: number) {
  return `${year}年 ${month}月`;
}

export function formatTime(startsAt: string): string {
  const time = startsAt.slice(11, 16);
  return time || "";
}

/** カレンダー/タイムライン API が返す予定。 */
export type AgendaEvent = {
  id: string;
  title: string;
  startsAt: string;
  endsAt: string | null;
  location: string | null;
  groupId: string | null;
  /** 参加 (yes) の人数と自分の回答。 */
  attending: number;
  myStatus: "yes" | "no" | "maybe" | null;
};

export type AgendaTask = {
  id: string;
  title: string;
  dueDate: string;
  status: import("./tasks").TaskStatus;
  priority: import("./tasks").Priority;
  groupId: string | null;
};

export type AgendaResponse = {
  from: string;
  to: string;
  events: AgendaEvent[];
  tasks: AgendaTask[];
};
