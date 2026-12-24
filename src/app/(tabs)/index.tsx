import { Icon } from "../../ui/icon";
import { addDays, isSameDay, subDays } from "date-fns";
import { ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, Switch, View } from "react-native";
import * as yup from "yup";
import { ApiError, errorMessage, isSessionExpiredError } from "../../lib/api";
import { dateKey, todayKey, weekRange } from "../../lib/date";
import { useCreateItemHandler } from "../../lib/events";
import { uzDate } from "../../lib/format";
import {
  createHabit,
  dailyCompletion,
  daysCompletedTowardGoal,
  deleteHabit as deleteHabitApi,
  deleteHabitLog,
  fetchHabitLogData,
  fetchHabits,
  formatMetric,
  formatPace,
  HabitPayload,
  habitStreak,
  isCompleted,
  isWeekly,
  reorderHabits,
  setHabitLog,
  setHabitPinned,
  streak as calcStreak,
  updateHabit,
  weekCompletion,
  weekCount,
  weeklyTargetOf,
} from "../../lib/habits";
import { requestReminderPermission, syncReminders } from "../../lib/reminders";
import { Habit, HabitLogs, HabitMetric, HabitMetrics } from "../../lib/types";
import { useFormValidation } from "../../lib/use-form-validation";
import { DragList } from "../../ui/drag-list";
import {
  Button,
  Card,
  CheckBox,
  Chip,
  confirmDelete,
  EmptyState,
  Field,
  GradientBox,
  IconButton,
  Input,
  Loader,
  NumberInput,
  ProgressBar,
  SectionHeader,
  Segmented,
  Sheet,
  T,
  TimeField,
  tap,
} from "../../ui/components";
import type { IconName } from "../../ui/icon";
import { Screen } from "../../ui/screen";
import { useTheme } from "../../ui/theme";
import { toast } from "../../ui/toast";

function showHabitError(error: unknown, fallback: string) {
  if (isSessionExpiredError(error)) return;
  if (error instanceof ApiError) {
    if (error.code === "PINNED_HABIT_LOCKED") return toast.error("Mahkamlangan odatni o'zgartirib bo'lmaydi");
    if (error.code === "FUTURE_DATE_NOT_ALLOWED") return toast.error("Kelajak sanasini belgilab bo'lmaydi");
  }
  toast.error(errorMessage(error, fallback));
}

const sortPinned = (a: Habit, b: Habit) => Number(!!b.pinned) - Number(!!a.pinned);

export default function HabitsScreen() {
  const [habits, setHabits] = useState<Habit[]>([]);
  const [logs, setLogs] = useState<HabitLogs>({});
  const [metrics, setMetrics] = useState<HabitMetrics>({});
  const [metricFor, setMetricFor] = useState<{ habit: Habit; date: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(new Date());
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [editing, setEditing] = useState<Habit | null>(null);

  const load = useCallback(async () => {
    try {
      const [h, l] = await Promise.all([fetchHabits(), fetchHabitLogData()]);
      setHabits(h);
      setLogs(l.logs);
      setMetrics(l.metrics);
    } catch (error) {
      showHabitError(error, "Odatlarni yuklab bo'lmadi");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const openNew = () => {
    setEditing(null);
    setDialogOpen(true);
  };
  useCreateItemHandler(openNew);

  const sorted = useMemo(() => [...habits].sort(sortPinned), [habits]);
  const todayPct = useMemo(() => dailyCompletion(habits, logs, todayKey()), [habits, logs]);
  const weekPct = useMemo(() => weekCompletion(habits, logs), [habits, logs]);
  const streak = useMemo(() => calcStreak(habits, logs), [habits, logs]);

  // Re-plan reminders a moment after habits or ticks settle.
  useEffect(() => {
    if (loading) return;
    const t = setTimeout(() => void syncReminders(habits, logs), 600);
    return () => clearTimeout(t);
  }, [habits, logs, loading]);

  const reorder = async (next: Habit[]) => {
    const previous = habits;
    setHabits(next);
    try {
      await reorderHabits(next.map((h) => h.id));
    } catch (error) {
      setHabits(previous);
      showHabitError(error, "Tartibni saqlab bo'lmadi");
    }
  };

  const saveHabit = async (data: HabitPayload & { id?: string }) => {
    if (data.reminder && !(await requestReminderPermission())) {
      toast.error("Bildirishnomalarga ruxsat berilmagan. Sozlamalar → Discip / Expo Go → Bildirishnomalar");
    }
    try {
      if (data.id) {
        const updated = await updateHabit(data.id, data);
        setHabits((arr) => arr.map((h) => (h.id === updated.id ? updated : h)));
        toast.success("Odat yangilandi");
      } else {
        const created = await createHabit(data);
        setHabits((arr) => [created, ...arr]);
        toast.success("Odat yaratildi");
      }
    } catch (error) {
      showHabitError(error, data.id ? "Odatni yangilab bo'lmadi" : "Odatni yaratib bo'lmadi");
      throw error;
    }
  };

  const deleteHabit = async (h: Habit) => {
    const prevH = habits;
    const prevL = logs;
    setHabits((arr) => arr.filter((x) => x.id !== h.id));
    try {
      await deleteHabitApi(h.id);
      toast.success("Odat o'chirildi");
    } catch (error) {
      setHabits(prevH);
      setLogs(prevL);
      showHabitError(error, "Odatni o'chirib bo'lmadi");
    }
  };

  const togglePin = async (h: Habit) => {
    const previous = habits;
    setHabits((arr) => arr.map((x) => (x.id === h.id ? { ...x, pinned: !x.pinned } : x)));
    try {
      const updated = await setHabitPinned(h.id, !h.pinned);
      setHabits((arr) => arr.map((x) => (x.id === h.id ? updated : x)));
      toast.success(h.pinned ? "Mahkamlash bekor qilindi" : "Odat mahkamlandi");
    } catch (error) {
      setHabits(previous);
      showHabitError(error, "Odat mahkamlash holatini o'zgartirib bo'lmadi");
    }
  };

  const toggleAt = async (habit: Habit, key: string) => {
    if (key > todayKey()) return;
    const id = habit.id;
    const previous = logs;
    const checked = isCompleted(logs, id, key);
    // Ask for the distance and time right after ticking a run-like habit.
    if (!checked && habit.trackMetrics) setMetricFor({ habit, date: key });
    if (checked) {
      setMetrics((m) => {
        if (!m[id]?.[key]) return m;
        const day = { ...m[id] };
        delete day[key];
        return { ...m, [id]: day };
      });
    }
    setLogs((l) => {
      const day = { ...(l[id] || {}) };
      if (day[key]) delete day[key];
      else day[key] = true;
      return { ...l, [id]: day };
    });
    try {
      if (checked) await deleteHabitLog(id, key);
      else await setHabitLog(id, key);
    } catch (error) {
      setLogs(previous);
      showHabitError(error, "Odat holatini saqlab bo'lmadi");
    }
  };

  const saveMetric = async (habit: Habit, date: string, metric: HabitMetric) => {
    try {
      await setHabitLog(habit.id, date, {
        distanceKm: metric.distanceKm ?? null,
        durationMin: metric.durationMin ?? null,
      });
      setLogs((l) => ({ ...l, [habit.id]: { ...(l[habit.id] || {}), [date]: true } }));
      setMetrics((m) => {
        const day = { ...(m[habit.id] || {}) };
        if (metric.distanceKm || metric.durationMin) day[date] = metric;
        else delete day[date];
        return { ...m, [habit.id]: day };
      });
      toast.success("Natija saqlandi");
    } catch (error) {
      showHabitError(error, "Natijani saqlab bo'lmadi");
      throw error;
    }
  };

  const openEdit = (h: Habit) => {
    if (h.pinned) return void toast.error("Mahkamlangan odatni tahrirlab bo'lmaydi");
    setEditing(h);
    setDialogOpen(true);
  };

  const askDelete = (h: Habit) => {
    if (h.pinned) return void toast.error("Mahkamlangan odatni o'chirib bo'lmaydi");
    confirmDelete("Bu odatni o'chirishni xohlaysizmi?", `"${h.title}" va uning barcha kuzatuv tarixi butunlay o'chiriladi.`, () => void deleteHabit(h));
  };

  return (
    <Screen onRefresh={load} scrollEnabled={!dragging}>
      <DateStrip selected={selected} onSelect={setSelected} />

      <StatsRow streak={streak} todayPct={todayPct} weekPct={weekPct} />

      {loading ? (
        <Loader />
      ) : sorted.length === 0 ? (
        <EmptyState
          icon="leaf-outline"
          title="Odatlaringizni kuzatishni boshlang"
          description="Shakllantirmoqchi yoki tark etmoqchi bo'lgan odatlaringizni qo'shing, mas. «Energetik ichmaslik». Har kuni kichik qadamlar."
          action={<Button title="Odat qo'shish" icon="add" onPress={openNew} />}
        />
      ) : (
        <View style={{ gap: 8 }}>
          <SectionHeader title="Odatlar" icon="calendar-check" />
          <DragList
            items={sorted}
            keyOf={(h) => h.id}
            groupOf={(h) => !!h.pinned}
            onReorder={(next) => void reorder(next)}
            onDragging={setDragging}
            renderItem={(h, handle) => (
              <HabitCard
                habit={h}
                logs={logs}
                metric={metrics[h.id]?.[dateKey(selected)]}
                selected={selected}
                handle={handle}
                onToggle={() => toggleAt(h, dateKey(selected))}
                onMetric={() => setMetricFor({ habit: h, date: dateKey(selected) })}
                onPin={() => togglePin(h)}
                onEdit={() => openEdit(h)}
                onDelete={() => askDelete(h)}
              />
            )}
          />
        </View>
      )}

      <HabitSheet open={dialogOpen} onClose={() => setDialogOpen(false)} habit={editing} onSave={saveHabit} />
      <MetricSheet
        target={metricFor}
        initial={metricFor ? metrics[metricFor.habit.id]?.[metricFor.date] : undefined}
        onClose={() => setMetricFor(null)}
        onSave={saveMetric}
      />
    </Screen>
  );
}

function DateStrip({ selected, onSelect }: { selected: Date; onSelect: (d: Date) => void }) {
  const { colors } = useTheme();
  const today = new Date();
  const isToday = isSameDay(selected, today);
  return (
    <Card style={[styles.rowBetween, { paddingVertical: 8 }]}>
      <View style={[styles.row, { gap: 4 }]}>
        <IconButton icon="chevron-back" color={colors.foreground} onPress={() => (tap(), onSelect(subDays(selected, 1)))} />
        <T size={15} weight="700">
          {uzDate(selected)}
        </T>
        <IconButton icon="chevron-forward" color={colors.foreground} onPress={() => (tap(), onSelect(addDays(selected, 1)))} />
      </View>
      {!isToday && (
        <Pressable onPress={() => onSelect(today)} style={[styles.todayBtn, { backgroundColor: colors.primarySoft }]}>
          <T size={12} weight="600">
            Bugun
          </T>
        </Pressable>
      )}
    </Card>
  );
}

/** One week: habits down, days across; tap a cell to tick that day. */
function StatsRow({ streak, todayPct, weekPct }: { streak: number; todayPct: number; weekPct: number }) {
  const { colors } = useTheme();
  const items = [
    { label: "Ketma-ketlik", value: `${streak}`, icon: "flame" as const, variant: "warm" as const },
    { label: "Bugun", value: `${todayPct}%`, icon: "sunrise" as const, variant: "primary" as const },
    { label: "Bu hafta", value: `${weekPct}%`, icon: "calendar-range" as const, variant: "success" as const },
  ];
  return (
    <View style={[styles.row, { gap: 8 }]}>
      {items.map((it) => (
        <Card key={it.label} style={[styles.row, { flex: 1, gap: 8, padding: 10 }]}>
          <GradientBox variant={it.variant} style={styles.statIcon}>
            <Icon name={it.icon} size={16} color={it.variant === "primary" ? colors.primaryFg : "#fff"} />
          </GradientBox>
          <View style={{ flexShrink: 1 }}>
            <T size={15} weight="800">
              {it.value}
            </T>
            <T size={10} muted numberOfLines={1}>
              {it.label}
            </T>
          </View>
        </Card>
      ))}
    </View>
  );
}

function HabitCard({
  habit,
  logs,
  metric,
  selected,
  handle,
  onToggle,
  onMetric,
  onPin,
  onEdit,
  onDelete,
}: {
  habit: Habit;
  logs: HabitLogs;
  metric?: HabitMetric;
  selected: Date;
  handle: ReactNode;
  onToggle: () => void;
  onMetric: () => void;
  onPin: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const { colors } = useTheme();
  const key = dateKey(selected);
  const isFuture = key > todayKey();
  const checked = isCompleted(logs, habit.id, key);
  const weekly = isWeekly(habit);
  const completed = daysCompletedTowardGoal(habit, logs);
  const pct = Math.min(100, Math.round((completed / habit.targetDays) * 100));
  const run = habitStreak(habit, logs);
  const metricText = formatMetric(metric);

  return (
    <Card style={{ paddingHorizontal: 12, paddingVertical: 10 }}>
      <View style={[styles.row, { gap: 10 }]}>
        {handle}
        <CheckBox checked={checked} onPress={onToggle} disabled={isFuture} outline />
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={[styles.row, { gap: 8 }]}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <View style={[styles.row, { gap: 6 }]}>
                {habit.pinned && <Icon name="pin" size={12} color={colors.primary} fill={colors.primary} />}
                <T size={14} weight="600" numberOfLines={1} style={{ flexShrink: 1 }}>
                  {habit.title}
                </T>
              </View>
              <View style={[styles.row, { gap: 10, marginTop: 2, flexWrap: "wrap" }]}>
                {weekly && (
                  <Meta icon="repeat" text={`Haftasiga ${weeklyTargetOf(habit)} marta`} />
                )}
                {!!habit.time && <Meta icon={habit.reminder ? "bell" : "time-outline"} text={habit.time} />}
                {!habit.time && habit.reminder && <Meta icon="bell" text="Eslatma" />}
                <Meta icon="locate-outline" text={`${completed}/${habit.targetDays}${weekly ? " hafta" : ""}`} />
                {run > 1 && <Meta icon="flame" text={`${run} ${weekly ? "hafta" : "kun"}`} />}
                {pct >= 100 && (
                  <View style={[styles.row, { gap: 4 }]}>
                    <Icon name="trophy" size={10} color={colors.primary} />
                    <T size={11} weight="600" color={colors.primary}>
                      Maqsadga erishildi
                    </T>
                  </View>
                )}
              </View>
            </View>
            <View style={[styles.row, { gap: 6 }]}>
              <CardAction
                icon={habit.pinned ? "pin-off" : "pin"}
                color={habit.pinned ? colors.primary : colors.foreground}
                onPress={onPin}
                label={habit.pinned ? "Mahkamlanganini olib tashlash" : "Mahkamlash"}
              />
              <CardAction icon="pencil" color={colors.foreground} onPress={onEdit} disabled={habit.pinned} label="Tahrirlash" />
              <CardAction icon="trash-outline" color={colors.destructive} onPress={onDelete} disabled={habit.pinned} label="O'chirish" />
            </View>
          </View>

          {weekly && <WeekDots habit={habit} logs={logs} selected={selected} />}

          {habit.trackMetrics && checked && (
            <Pressable
              onPress={() => (tap(), onMetric())}
              style={({ pressed }) => [
                styles.metricRow,
                { backgroundColor: colors.primarySoft, opacity: pressed ? 0.7 : 1 },
              ]}
            >
              <Icon name="route" size={13} color={colors.activeInk} />
              <T size={12} weight="600" color={colors.activeInk} style={{ flex: 1 }} numberOfLines={1}>
                {metricText || "Masofa va vaqtni qo'shish"}
                {!!formatPace(metric) && <T size={12} muted>{`  ·  ${formatPace(metric)}`}</T>}
              </T>
              <Icon name={metricText ? "pencil" : "add"} size={13} color={colors.activeInk} />
            </Pressable>
          )}

          <View style={{ marginTop: 6 }}>
            <ProgressBar value={pct} height={4} />
          </View>
        </View>
      </View>
    </Card>
  );
}

function Meta({ icon, text }: { icon: IconName; text: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.row, { gap: 4 }]}>
      <Icon name={icon} size={10} color={colors.mutedFg} />
      <T size={11} muted>
        {text}
      </T>
    </View>
  );
}

/** A weekly habit's week at a glance: one dot per session aimed for, filled as they are done. */
function WeekDots({ habit, logs, selected }: { habit: Habit; logs: HabitLogs; selected: Date }) {
  const { colors } = useTheme();
  const target = weeklyTargetOf(habit);
  const done = weekCount(habit, logs, selected);
  const thisWeek = weekRange().from.getTime() === weekRange(selected).from.getTime();
  const met = done >= target;
  return (
    <View style={[styles.row, { gap: 8, marginTop: 8 }]}>
      <View style={[styles.row, { gap: 4 }]}>
        {Array.from({ length: Math.max(target, done) }, (_, i) => (
          <View
            key={i}
            style={[
              styles.weekDot,
              i < done
                ? { backgroundColor: met ? colors.success : colors.primary, borderColor: "transparent" }
                : { borderColor: colors.checkBorder, backgroundColor: colors.checkFill },
            ]}
          />
        ))}
      </View>
      <T size={11} weight="600" color={met ? colors.success : colors.mutedFg}>
        {thisWeek ? "Bu hafta" : "O'sha hafta"} {done}/{target}
        {met ? " · bajarildi" : ""}
      </T>
    </View>
  );
}

/** The ghost icon buttons on a card, sized for a fingertip. */
function CardAction({
  icon,
  color,
  onPress,
  disabled,
  label,
}: {
  icon: IconName;
  color: string;
  onPress: () => void;
  disabled?: boolean;
  label: string;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={() => (tap(), onPress())}
      disabled={disabled}
      hitSlop={4}
      accessibilityLabel={label}
      style={({ pressed }) => [
        { width: 38, height: 38, borderRadius: 6, alignItems: "center", justifyContent: "center", opacity: disabled ? 0.3 : 0.85 },
        pressed && { backgroundColor: colors.muted, opacity: 1 },
      ]}
    >
      <Icon name={icon} size={17} color={color} />
    </Pressable>
  );
}

const habitSchema = yup.object({
  title: yup.string().trim().required("Odat nomini kiriting").max(180, "Nom juda uzun"),
  targetDays: yup
    .number()
    .nullable()
    .typeError("Maqsadni kiriting")
    .required("Maqsadni kiriting")
    .integer("Butun son kiriting")
    .min(1, "Kamida 1")
    .max(3650, "Ko'pi bilan 3650"),
});

function HabitSheet({
  open,
  onClose,
  habit,
  onSave,
}: {
  open: boolean;
  onClose: () => void;
  habit: Habit | null;
  onSave: (data: HabitPayload & { id?: string }) => Promise<void>;
}) {
  const { colors } = useTheme();
  const [title, setTitle] = useState("");
  const [time, setTime] = useState<string | undefined>();
  const [frequency, setFrequency] = useState<"daily" | "weekly">("daily");
  const [weeklyTarget, setWeeklyTarget] = useState(3);
  const [targetDays, setTargetDays] = useState<number | null>(30);
  const [trackMetrics, setTrackMetrics] = useState(false);
  const [reminder, setReminder] = useState(false);
  const [saving, setSaving] = useState(false);
  const { errors, validate, reset } = useFormValidation(habitSchema, { title, targetDays });

  useEffect(() => {
    if (open) {
      setTitle(habit?.title ?? "");
      setTime(habit?.time || undefined);
      setFrequency(habit?.frequency ?? "daily");
      setWeeklyTarget(habit?.weeklyTarget ?? 3);
      setTargetDays(habit?.targetDays ?? 30);
      setTrackMetrics(!!habit?.trackMetrics);
      setReminder(!!habit?.reminder);
      setSaving(false);
      reset();
    }
  }, [open, habit, reset]);

  const weekly = frequency === "weekly";

  const changeFrequency = (f: "daily" | "weekly") => {
    if (f === frequency) return;
    setFrequency(f);
    // Keep the goal about the same length of time when switching units.
    if (targetDays !== null) setTargetDays(f === "weekly" ? Math.max(1, Math.round(targetDays / 7)) : targetDays * 7);
  };

  const submit = async () => {
    if (!validate() || targetDays === null) return;
    setSaving(true);
    try {
      await onSave({
        id: habit?.id,
        title: title.trim(),
        time,
        targetDays,
        frequency,
        weeklyTarget: weekly ? weeklyTarget : undefined,
        trackMetrics,
        reminder,
      });
      onClose();
    } catch {
      // toast shown by the screen; keep the sheet open
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet visible={open} title={habit ? "Odatni tahrirlash" : "Yangi odat"} onClose={onClose} onSubmit={submit} submitLabel={habit ? "Saqlash" : "Yaratish"} saving={saving}>
      <Field label="Nomi" required error={errors.title}>
        <Input value={title} onChangeText={setTitle} placeholder="mas. Yugurish" autoFocus={!habit} error={!!errors.title} returnKeyType="done" />
      </Field>

      <Field label="Qanchalik tez-tez">
        <Segmented
          value={frequency}
          onChange={changeFrequency}
          options={[
            { value: "daily", label: "Har kuni", icon: "calendar-check" },
            { value: "weekly", label: "Haftasiga", icon: "repeat" },
          ]}
        />
      </Field>

      {weekly && (
        <Field label="Haftasiga necha marta">
          <View style={[styles.row, { gap: 6 }]}>
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <View key={n} style={{ flex: 1 }}>
                <Chip label={`${n}×`} active={weeklyTarget === n} onPress={() => setWeeklyTarget(n)} />
              </View>
            ))}
          </View>
          <T size={12} muted style={{ marginTop: 6 }}>
            Haftaning istalgan kunlarida belgilaysiz. Qolgan kunlar ketma-ketlikni uzmaydi.
          </T>
        </Field>
      )}

      <Field label={weekly ? "Maqsad muddati (haftada)" : "Maqsad muddati"} required error={errors.targetDays}>
        <NumberInput value={targetDays} onChange={setTargetDays} suffix={weekly ? "hafta" : "kun"} error={!!errors.targetDays} />
      </Field>

      <Field label="Vaqt">
        <TimeField value={time} onChange={setTime} />
      </Field>

      <View style={[styles.toggleGroup, { borderColor: colors.controlBorder, backgroundColor: colors.card }]}>
        <ToggleRow
          icon="route"
          title="Masofa va vaqtni yozish"
          description="Belgilaganda km va daqiqani so'raydi (yugurish, velosiped)"
          value={trackMetrics}
          onChange={setTrackMetrics}
        />
        <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.controlBorder, marginLeft: 44 }} />
        <ToggleRow
          icon="bell"
          title="Eslatma"
          description={
            weekly
              ? `Haftalik maqsad xavf ostida qolsa, ${time || "09:00"} da eslatadi`
              : `Belgilanmagan kunlari ${time || "09:00"} da eslatadi`
          }
          value={reminder}
          onChange={setReminder}
        />
      </View>
    </Sheet>
  );
}

function ToggleRow({
  icon,
  title,
  description,
  value,
  onChange,
}: {
  icon: IconName;
  title: string;
  description: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  const { colors } = useTheme();
  return (
    <Pressable onPress={() => (tap(), onChange(!value))} style={[styles.row, { gap: 12, paddingVertical: 12, paddingHorizontal: 12 }]}>
      <View style={[styles.toggleIcon, { backgroundColor: colors.primarySoft }]}>
        <Icon name={icon} size={16} color={colors.activeInk} />
      </View>
      <View style={{ flex: 1 }}>
        <T size={14} weight="600">
          {title}
        </T>
        <T size={12} muted>
          {description}
        </T>
      </View>
      <Switch value={value} onValueChange={(v) => (tap(), onChange(v))} trackColor={{ true: colors.primary }} />
    </Pressable>
  );
}

/** Distance and time for one ticked day; empty fields are allowed. */
function MetricSheet({
  target,
  initial,
  onClose,
  onSave,
}: {
  target: { habit: Habit; date: string } | null;
  initial?: HabitMetric;
  onClose: () => void;
  onSave: (habit: Habit, date: string, metric: HabitMetric) => Promise<void>;
}) {
  const { colors } = useTheme();
  const [distance, setDistance] = useState<number | null>(null);
  const [duration, setDuration] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | undefined>();

  useEffect(() => {
    if (target) {
      setDistance(initial?.distanceKm ?? null);
      setDuration(initial?.durationMin ?? null);
      setSaving(false);
      setError(undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);

  const submit = async () => {
    if (!target) return;
    if (distance !== null && distance > 1000) return setError("Masofa juda katta");
    if (duration !== null && duration > 1440) return setError("Vaqt bir kundan oshmasin");
    setSaving(true);
    try {
      await onSave(target.habit, target.date, {
        distanceKm: distance || undefined,
        durationMin: duration || undefined,
      });
      onClose();
    } catch {
      // toast shown by the screen
    } finally {
      setSaving(false);
    }
  };

  const pace = formatPace({ distanceKm: distance ?? undefined, durationMin: duration ?? undefined });
  const day = target ? uzDate(new Date(`${target.date}T00:00:00`)) : "";

  return (
    <Sheet
      visible={!!target}
      title={target?.habit.title ?? "Natija"}
      description={`${day} · natijani yozing yoki bo'sh qoldiring`}
      onClose={onClose}
      onSubmit={submit}
      submitLabel="Saqlash"
      saving={saving}
    >
      <View style={[styles.row, { gap: 10 }]}>
        <Field label="Masofa" style={{ flex: 1 }}>
          <NumberInput value={distance} onChange={setDistance} decimal suffix="km" placeholder="0.0" />
        </Field>
        <Field label="Vaqt" style={{ flex: 1 }}>
          <NumberInput value={duration} onChange={setDuration} suffix="daq" placeholder="0" />
        </Field>
      </View>
      {!!error && (
        <T size={12} color={colors.destructive} style={{ marginTop: -6, marginBottom: 10 }}>
          {error}
        </T>
      )}
      <Card style={[styles.row, { gap: 10, padding: 12 }]}>
        <View style={[styles.toggleIcon, { backgroundColor: colors.primarySoft }]}>
          <Icon name="gauge" size={16} color={colors.activeInk} />
        </View>
        <View style={{ flex: 1 }}>
          <T size={12} muted>
            O'rtacha temp
          </T>
          <T size={16} weight="700">
            {pace || "—"}
          </T>
        </View>
      </Card>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center" },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  todayBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 5 },
  statIcon: { width: 30, height: 30, borderRadius: 5, alignItems: "center", justifyContent: "center" },
  weekDot: { width: 10, height: 10, borderRadius: 2, borderWidth: 1.5 },
  metricRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 8, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 5 },
  toggleGroup: { borderWidth: 1, borderRadius: 8, overflow: "hidden" },
  toggleIcon: { width: 32, height: 32, borderRadius: 6, alignItems: "center", justifyContent: "center" },
});
