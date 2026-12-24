import { Habit, HabitLogs, HabitMetric, HabitMetrics } from "./types";
import { dateKey, rangeDays, todayKey, weekRange } from "./date";
import { addDays, startOfWeek, subDays } from "date-fns";
import { apiPaginatedRequest, apiRequest } from "./api";

interface HabitLogRecord {
  habitId: string;
  date: string;
  completed: boolean;
  distanceKm?: number;
  durationMin?: number;
}

export type HabitPayload = Pick<Habit, "title" | "targetDays"> & {
  time?: string | null;
  frequency: "daily" | "weekly";
  weeklyTarget?: number;
  trackMetrics: boolean;
  reminder: boolean;
};

export const isWeekly = (h: Habit) => h.frequency === "weekly";
export const weeklyTargetOf = (h: Habit) => Math.max(1, h.weeklyTarget ?? 1);

export function toHabitLogs(records: HabitLogRecord[]): HabitLogs {
  return records.reduce<HabitLogs>((acc, log) => {
    if (!log.completed) return acc;
    acc[log.habitId] = {
      ...(acc[log.habitId] || {}),
      [log.date]: true,
    };
    return acc;
  }, {});
}

export async function fetchHabits() {
  return apiPaginatedRequest<Habit>("/habits");
}

export function toHabitMetrics(records: HabitLogRecord[]): HabitMetrics {
  return records.reduce<HabitMetrics>((acc, log) => {
    if (!log.completed || (log.distanceKm === undefined && log.durationMin === undefined)) return acc;
    acc[log.habitId] = {
      ...(acc[log.habitId] || {}),
      [log.date]: { distanceKm: log.distanceKm, durationMin: log.durationMin },
    };
    return acc;
  }, {});
}

export async function fetchHabitLogs() {
  const logs = await apiRequest<HabitLogRecord[]>("/habits/logs", { method: "GET" });
  return toHabitLogs(logs);
}

/** Ticks and the distance / time recorded with them. */
export async function fetchHabitLogData() {
  const records = await apiRequest<HabitLogRecord[]>("/habits/logs", { method: "GET" });
  return { logs: toHabitLogs(records), metrics: toHabitMetrics(records) };
}

export async function createHabit(data: HabitPayload) {
  return apiRequest<Habit>("/habits", {
    method: "POST",
    body: JSON.stringify({ ...data, time: data.time || undefined }),
  });
}

export async function updateHabit(id: string, data: HabitPayload) {
  return apiRequest<Habit>(`/habits/${id}`, {
    method: "PATCH",
    body: JSON.stringify({ ...data, time: data.time || null }),
  });
}

export async function deleteHabit(id: string) {
  await apiRequest<void>(`/habits/${id}`, { method: "DELETE" });
}

/** Persist the manual order: ids in display order (pinned habits first). */
export async function reorderHabits(ids: string[]) {
  await apiRequest<void>("/habits/order", {
    method: "PUT",
    body: JSON.stringify({ ids }),
  });
}

export async function setHabitPinned(id: string, pinned: boolean) {
  return apiRequest<Habit>(`/habits/${id}/pin`, {
    method: "PATCH",
    body: JSON.stringify({ pinned }),
  });
}

/** Tick a day; pass `metric` to store distance / time (null fields clear them). */
export async function setHabitLog(id: string, date: string, metric?: { distanceKm: number | null; durationMin: number | null }) {
  return apiRequest<HabitLogRecord>(`/habits/${id}/logs/${date}`, {
    method: "PUT",
    body: JSON.stringify({ completed: true, ...(metric ?? {}) }),
  });
}

export async function deleteHabitLog(id: string, date: string) {
  await apiRequest<void>(`/habits/${id}/logs/${date}`, { method: "DELETE" });
}

export function isCompleted(logs: HabitLogs, habitId: string, date: string) {
  return !!logs[habitId]?.[date];
}

const createdKey = (h: Habit) => dateKey(new Date(h.createdAt));
const mondayOf = (d: Date) => startOfWeek(d, { weekStartsOn: 1 });

/** Times a habit was done in the Monday-Sunday week that holds `date`. */
export function weekCount(habit: Habit, logs: HabitLogs, date: Date = new Date()) {
  const entries = logs[habit.id] || {};
  const monday = mondayOf(date);
  let n = 0;
  for (let i = 0; i < 7; i++) if (entries[dateKey(addDays(monday, i))]) n++;
  return n;
}

/**
 * Share of daily habits done on a date. A weekly habit has no duty on any one day,
 * so day figures leave it out.
 */
export function dailyCompletion(habits: Habit[], logs: HabitLogs, date = todayKey()) {
  const active = habits.filter((h) => !isWeekly(h) && createdKey(h) <= date);
  if (active.length === 0) return 0;
  const done = active.filter((h) => isCompleted(logs, h.id, date)).length;
  return Math.round((done / active.length) * 100);
}

/**
 * Completion over a span, averaged across habits: a daily habit by the days it was
 * done, a weekly one by how much of its weekly target it met in each week of the span.
 */
export function rangeCompletion(habits: Habit[], logs: HabitLogs, from: Date, to: Date) {
  const today = todayKey();
  const days = rangeDays(from, to).map(dateKey).filter((d) => d <= today);
  if (days.length === 0 || habits.length === 0) return 0;
  const scores: number[] = [];
  for (const h of habits) {
    const own = days.filter((d) => d >= createdKey(h));
    if (own.length === 0) continue;
    const entries = logs[h.id] || {};
    if (!isWeekly(h)) {
      scores.push(own.filter((d) => entries[d]).length / own.length);
      continue;
    }
    const weeks = new Map<string, number>();
    own.forEach((d) => {
      const wk = dateKey(mondayOf(new Date(`${d}T00:00:00`)));
      weeks.set(wk, (weeks.get(wk) ?? 0) + (entries[d] ? 1 : 0));
    });
    const target = weeklyTargetOf(h);
    const per = [...weeks.values()].map((n) => Math.min(1, n / target));
    scores.push(per.reduce((a, b) => a + b, 0) / per.length);
  }
  if (scores.length === 0) return 0;
  return Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 100);
}

/** This week's figure for the habits screen. */
export function weekCompletion(habits: Habit[], logs: HabitLogs) {
  const { from, to } = weekRange();
  return rangeCompletion(habits, logs, from, to);
}

/**
 * Run of a habit: days in a row for a daily habit; weeks in a row with the target met
 * for a weekly one. The current day / week may still be open without breaking it.
 */
export function habitStreak(habit: Habit, logs: HabitLogs) {
  const entries = logs[habit.id] || {};
  const created = createdKey(habit);
  let count = 0;
  if (isWeekly(habit)) {
    const target = weeklyTargetOf(habit);
    let monday = mondayOf(new Date());
    const thisMonday = dateKey(monday);
    while (count < 520) {
      const sunday = dateKey(addDays(monday, 6));
      if (sunday < created) break;
      if (weekCount(habit, logs, monday) >= target) {
        count++;
      } else if (!(count === 0 && dateKey(monday) === thisMonday)) {
        break;
      }
      monday = subDays(monday, 7);
    }
    return count;
  }
  let cursor = new Date();
  while (count <= 3650) {
    const key = dateKey(cursor);
    if (key < created) break;
    if (entries[key]) {
      count++;
    } else if (!(count === 0 && key === todayKey())) {
      break;
    }
    cursor = subDays(cursor, 1);
  }
  return count;
}

/** Days in a row with every daily habit done (weekly habits do not break it). */
export function streak(habits: Habit[], logs: HabitLogs) {
  if (!habits.some((h) => !isWeekly(h))) return 0;
  let count = 0;
  let cursor = new Date();
  while (count <= 3650) {
    const key = dateKey(cursor);
    if (dailyCompletion(habits, logs, key) === 100) {
      count++;
    } else if (!(count === 0 && key === todayKey())) {
      break;
    }
    cursor = subDays(cursor, 1);
  }
  return count;
}

/** Progress toward the goal: days done for a daily habit, weeks with the target met for a weekly one. */
export function daysCompletedTowardGoal(habit: Habit, logs: HabitLogs) {
  const entries = logs[habit.id] || {};
  if (!isWeekly(habit)) return Object.values(entries).filter(Boolean).length;
  const target = weeklyTargetOf(habit);
  const perWeek = new Map<string, number>();
  Object.keys(entries).forEach((d) => {
    if (!entries[d]) return;
    const wk = dateKey(mondayOf(new Date(`${d}T00:00:00`)));
    perWeek.set(wk, (perWeek.get(wk) ?? 0) + 1);
  });
  return [...perWeek.values()].filter((n) => n >= target).length;
}

/** Sum of distance / time / sessions recorded from `from` on (all time when left out). */
export function metricTotals(metrics: HabitMetrics, habitIds: string[], from?: Date) {
  const fromKey = from ? dateKey(from) : "";
  let distanceKm = 0;
  let durationMin = 0;
  let sessions = 0;
  for (const id of habitIds) {
    Object.entries(metrics[id] || {}).forEach(([d, m]: [string, HabitMetric]) => {
      if (d < fromKey) return;
      distanceKm += m.distanceKm ?? 0;
      durationMin += m.durationMin ?? 0;
      sessions++;
    });
  }
  return { distanceKm: Math.round(distanceKm * 10) / 10, durationMin, sessions };
}

/** "5,2 km · 32 daq" — or "" when nothing was recorded. */
export function formatMetric(m?: HabitMetric) {
  if (!m) return "";
  const parts: string[] = [];
  if (m.distanceKm) parts.push(`${String(Math.round(m.distanceKm * 100) / 100).replace(".", ",")} km`);
  if (m.durationMin) parts.push(formatMinutes(m.durationMin));
  return parts.join(" · ");
}

export function formatMinutes(min: number) {
  if (min < 60) return `${min} daq`;
  const h = Math.floor(min / 60);
  const r = min % 60;
  return r ? `${h} soat ${r} daq` : `${h} soat`;
}

/** Minutes per km as "5:24 /km". */
export function formatPace(m?: HabitMetric) {
  if (!m?.distanceKm || !m.durationMin) return "";
  const secs = Math.round((m.durationMin * 60) / m.distanceKm);
  return `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")} /km`;
}
