import { Icon } from "../../ui/icon";
import { isThisMonth, isThisWeek, isToday, parseISO } from "date-fns";
import { useCallback, useEffect, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Screen } from "../../ui/screen";
import { errorMessage, isSessionExpiredError } from "../../lib/api";
import { dateKey, lastNDays, monthRange, weekRange } from "../../lib/date";
import { fetchExpenses } from "../../lib/expenses";
import { CATEGORIES, formatByCurrency, sumByCurrency, UZ_WEEKDAYS_SHORT } from "../../lib/format";
import {
  dailyCompletion,
  fetchHabitLogData,
  fetchHabits,
  formatMinutes,
  formatPace,
  habitStreak,
  isWeekly,
  metricTotals,
  rangeCompletion,
  streak as calcStreak,
  weeklyTargetOf,
} from "../../lib/habits";
import { Expense, Habit, HabitLogs, HabitMetrics } from "../../lib/types";
import { Card, EmptyState, GradientBox, IconName, Loader, ProgressBar, T } from "../../ui/components";
import { useTheme } from "../../ui/theme";
import { toast } from "../../ui/toast";

export default function StatsScreen() {
  const { colors } = useTheme();
  const [habits, setHabits] = useState<Habit[]>([]);
  const [logs, setLogs] = useState<HabitLogs>({});
  const [habitMetrics, setHabitMetrics] = useState<HabitMetrics>({});
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const [h, l, e] = await Promise.all([fetchHabits(), fetchHabitLogData(), fetchExpenses()]);
      setHabits(h);
      setLogs(l.logs);
      setHabitMetrics(l.metrics);
      setExpenses(e);
    } catch (error) {
      if (!isSessionExpiredError(error)) toast.error(errorMessage(error, "Statistikalarni yuklab bo'lmadi"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const metrics = useMemo(() => {
    const wr = weekRange();
    const mr = monthRange();
    return {
      streak: calcStreak(habits, logs),
      today: dailyCompletion(habits, logs),
      week: rangeCompletion(habits, logs, wr.from, wr.to),
      month: rangeCompletion(habits, logs, mr.from, mr.to),
    };
  }, [habits, logs]);

  const last14 = useMemo(
    () =>
      lastNDays(14).map((d) => ({
        label: UZ_WEEKDAYS_SHORT[(d.getDay() + 6) % 7][0],
        day: d.getDate(),
        pct: dailyCompletion(habits, logs, dateKey(d)),
      })),
    [habits, logs],
  );

  const activity = useMemo(() => {
    const tracked = habits.filter((h) => h.trackMetrics);
    if (tracked.length === 0) return null;
    const ids = tracked.map((h) => h.id);
    const all = metricTotals(habitMetrics, ids);
    const week = metricTotals(habitMetrics, ids, weekRange().from);
    const month = metricTotals(habitMetrics, ids, monthRange().from);
    // Distance per week over the last 8 weeks, oldest first.
    const weeks = Array.from({ length: 8 }, (_, i) => {
      const from = weekRange(new Date(Date.now() - (7 - i) * 7 * 86400000)).from;
      const to = weekRange(from).to;
      let km = 0;
      ids.forEach((id) =>
        Object.entries(habitMetrics[id] || {}).forEach(([d, m]) => {
          if (d >= dateKey(from) && d <= dateKey(to)) km += m.distanceKm ?? 0;
        }),
      );
      return { label: `${from.getDate()}`, km: Math.round(km * 10) / 10 };
    });
    let best: { km: number; date: string } | null = null;
    ids.forEach((id) =>
      Object.entries(habitMetrics[id] || {}).forEach(([d, m]) => {
        if ((m.distanceKm ?? 0) > (best?.km ?? 0)) best = { km: m.distanceKm!, date: d };
      }),
    );
    return { week, month, all, weeks, best: best as { km: number; date: string } | null };
  }, [habits, habitMetrics]);

  const perHabit = useMemo(
    () => habits.map((h) => ({ habit: h, streak: habitStreak(h, logs) })).sort((a, b) => b.streak - a.streak),
    [habits, logs],
  );

  const totals = useMemo(
    () => ({
      today: sumByCurrency(expenses.filter((e) => isToday(parseISO(e.date)))),
      week: sumByCurrency(expenses.filter((e) => isThisWeek(parseISO(e.date), { weekStartsOn: 1 }))),
      month: sumByCurrency(expenses.filter((e) => isThisMonth(parseISO(e.date)))),
      all: sumByCurrency(expenses),
    }),
    [expenses],
  );

  const byCategory = useMemo(() => {
    const sum = new Map<string, number>();
    const byCur = new Map<string, Expense[]>();
    expenses.forEach((e) => {
      sum.set(e.category, (sum.get(e.category) ?? 0) + e.amount);
      byCur.set(e.category, [...(byCur.get(e.category) ?? []), e]);
    });
    const max = Math.max(1, ...sum.values());
    return CATEGORIES.map((c) => ({
      ...c,
      value: sum.get(c.value) ?? 0,
      pct: ((sum.get(c.value) ?? 0) / max) * 100,
      text: formatByCurrency(sumByCurrency(byCur.get(c.value) ?? [])),
    }))
      .filter((c) => c.value > 0)
      .sort((a, b) => b.value - a.value);
  }, [expenses]);

  if (loading)
    return (
      <Screen account="/stats">
        <Loader />
      </Screen>
    );

  return (
    <Screen account="/stats" onRefresh={load}>
      <View style={{ gap: 10 }}>
        <T size={14} weight="600" muted>
          Odat jarayoni
        </T>
        <View style={styles.grid}>
          <BigStat label="Ketma-ketlik" value={`${metrics.streak} kun`} icon="flame" variant="warm" />
          <BigStat label="Bugun" value={`${metrics.today}%`} icon="sunny" variant="success" />
          <BigStat label="Bu hafta" value={`${metrics.week}%`} icon="calendar" variant="primary" />
          <BigStat label="Bu oy" value={`${metrics.month}%`} icon="calendar-number" variant="warm" />
        </View>

        <Card style={{ padding: 14 }}>
          <View style={styles.between}>
            <T size={14} weight="700">
              So'nggi 14 kun
            </T>
            <T size={11} muted>
              % bajarilish
            </T>
          </View>
          {habits.length === 0 ? (
            <T muted size={13} style={{ textAlign: "center", paddingVertical: 24 }}>
              Tendensiyani ko'rish uchun odatlar qo'shing.
            </T>
          ) : (
            <View style={styles.chart}>
              {last14.map((d, i) => (
                <View key={i} style={styles.barCol}>
                  <T size={8} muted>
                    {d.pct > 0 ? d.pct : ""}
                  </T>
                  <View style={[styles.barTrack, { backgroundColor: colors.secondary }]}>
                    <View style={{ height: `${d.pct}%`, backgroundColor: d.pct === 100 ? colors.success : colors.primary, borderRadius: 3 }} />
                  </View>
                  <T size={10} muted weight="600">
                    {d.label}
                  </T>
                  <T size={9} muted>
                    {d.day}
                  </T>
                </View>
              ))}
            </View>
          )}
        </Card>

        {perHabit.length > 0 && (
          <Card style={{ padding: 14, gap: 10 }}>
            <View style={styles.between}>
              <T size={14} weight="700">
                Har bir odat ketma-ketligi
              </T>
              <T size={11} muted>
                kun / hafta
              </T>
            </View>
            {perHabit.map(({ habit, streak }) => (
              <View key={habit.id} style={[styles.row, { gap: 10 }]}>
                <GradientBox variant="success" style={styles.smallIcon}>
                  <Icon name="flame" size={15} color="#fff" />
                </GradientBox>
                <View style={{ flex: 1 }}>
                  <T size={14} weight="500" numberOfLines={1}>
                    {habit.title}
                  </T>
                  <T size={11} muted>
                    {isWeekly(habit)
                      ? `Haftasiga ${weeklyTargetOf(habit)} marta · maqsad ${habit.targetDays} hafta`
                      : `Maqsad: ${habit.targetDays} kun`}
                  </T>
                </View>
                <T size={15} weight="800">
                  {streak}
                  <T size={11} muted>{isWeekly(habit) ? " hf" : " k"}</T>
                </T>
              </View>
            ))}
          </Card>
        )}
      </View>

      {activity && (
        <View style={{ gap: 10 }}>
          <T size={14} weight="600" muted>
            Faollik (masofa)
          </T>
          <View style={styles.grid}>
            <BigStat label="Bu hafta" value={`${fmtKm(activity.week.distanceKm)} km`} icon="route" variant="primary" />
            <BigStat label="Bu oy" value={`${fmtKm(activity.month.distanceKm)} km`} icon="footprints" variant="success" />
            <BigStat label="Jami vaqt" value={formatMinutes(activity.all.durationMin)} icon="timer" variant="warm" />
            <BigStat
              label="O'rtacha temp"
              value={formatPace({ distanceKm: activity.all.distanceKm, durationMin: activity.all.durationMin }) || "—"}
              icon="gauge"
              variant="primary"
            />
          </View>
          <Card style={{ padding: 14 }}>
            <View style={styles.between}>
              <T size={14} weight="700">
                Haftalik masofa
              </T>
              <T size={11} muted>
                {activity.best ? `Eng uzun: ${fmtKm(activity.best.km)} km` : "km"}
              </T>
            </View>
            {activity.all.sessions === 0 ? (
              <T muted size={13} style={{ textAlign: "center", paddingVertical: 24 }}>
                Odatni belgilaganda masofa va vaqtni yozing, shu yerda chiqadi.
              </T>
            ) : (
              <View style={styles.chart}>
                {activity.weeks.map((w, i) => {
                  const max = Math.max(1, ...activity.weeks.map((x) => x.km));
                  return (
                    <View key={i} style={styles.barCol}>
                      <T size={8} muted>
                        {w.km > 0 ? fmtKm(w.km) : ""}
                      </T>
                      <View style={[styles.barTrack, { backgroundColor: colors.secondary }]}>
                        <View
                          style={{
                            height: `${(w.km / max) * 100}%`,
                            backgroundColor: i === activity.weeks.length - 1 ? colors.primary : colors.success,
                            borderRadius: 3,
                          }}
                        />
                      </View>
                      <T size={9} muted>
                        {w.label}
                      </T>
                    </View>
                  );
                })}
              </View>
            )}
            <T size={11} muted style={{ marginTop: 8 }}>
              Bu oy {activity.month.sessions} marta · jami {activity.all.sessions} marta, {fmtKm(activity.all.distanceKm)} km
            </T>
          </Card>
        </View>
      )}

      <View style={{ gap: 10 }}>
        <T size={14} weight="600" muted>
          Xarajatlar
        </T>
        <View style={styles.grid}>
          <SpendStat label="Bugun" value={formatByCurrency(totals.today)} />
          <SpendStat label="Bu hafta" value={formatByCurrency(totals.week)} />
          <SpendStat label="Bu oy" value={formatByCurrency(totals.month)} />
          <SpendStat label="Jami" value={formatByCurrency(totals.all)} />
        </View>
        {byCategory.length === 0 ? (
          <EmptyState icon="wallet-outline" title="Xarajat ma'lumotlari yo'q" description="Diagrammalarni ko'rish uchun xarajatlaringizni kiriting." />
        ) : (
          <Card style={{ padding: 14, gap: 12 }}>
            <T size={14} weight="700">
              Kategoriyalar bo'yicha
            </T>
            {byCategory.map((c) => (
              <View key={c.value} style={{ gap: 5 }}>
                <View style={styles.between}>
                  <View style={[styles.row, { gap: 6 }]}>
                    <Icon name={c.icon} size={15} color={c.color} />
                    <T size={13} weight="500">
                      {c.label}
                    </T>
                  </View>
                  <T size={12} weight="700">
                    {c.text}
                  </T>
                </View>
                <ProgressBar value={c.pct} color={c.color} height={7} />
              </View>
            ))}
          </Card>
        )}
      </View>
    </Screen>
  );
}

const fmtKm = (km: number) => String(Math.round(km * 10) / 10).replace(".", ",");

function BigStat({ label, value, icon, variant }: { label: string; value: string; icon: IconName; variant: "primary" | "success" | "warm" }) {
  const { colors } = useTheme();
  return (
    <Card style={[styles.row, styles.cell, { gap: 10 }]}>
      <GradientBox variant={variant} style={styles.bigIcon}>
        <Icon name={icon} size={19} color={variant === "primary" ? colors.primaryFg : "#fff"} />
      </GradientBox>
      <View style={{ flex: 1 }}>
        <T size={16} weight="800" numberOfLines={1}>
          {value}
        </T>
        <T size={11} muted numberOfLines={1}>
          {label}
        </T>
      </View>
    </Card>
  );
}

function SpendStat({ label, value }: { label: string; value: string }) {
  const { colors } = useTheme();
  return (
    <Card style={[styles.row, styles.cell, { gap: 10 }]}>
      <View style={[styles.bigIcon, { backgroundColor: colors.primarySoft }]}>
        <Icon name="wallet-outline" size={17} color={colors.foreground} />
      </View>
      <View style={{ flex: 1 }}>
        <T size={13} weight="800" numberOfLines={1}>
          {value}
        </T>
        <T size={11} muted>
          {label}
        </T>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center" },
  between: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  cell: { width: "48%", flexGrow: 1, padding: 10 },
  bigIcon: { width: 38, height: 38, borderRadius: 6, alignItems: "center", justifyContent: "center" },
  smallIcon: { width: 30, height: 30, borderRadius: 5, alignItems: "center", justifyContent: "center" },
  chart: { flexDirection: "row", alignItems: "flex-end", gap: 4, marginTop: 12 },
  barCol: { flex: 1, alignItems: "center", gap: 3 },
  barTrack: { width: "100%", height: 110, borderRadius: 3, justifyContent: "flex-end", overflow: "hidden" },
});
