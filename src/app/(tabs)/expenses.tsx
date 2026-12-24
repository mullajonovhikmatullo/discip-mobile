import { Icon } from "../../ui/icon";
import { endOfMonth, format, getDaysInMonth, isThisMonth, isThisWeek, isToday, min as minDate, parseISO, startOfMonth, startOfWeek, subMonths } from "date-fns";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import * as yup from "yup";
import { ApiError, errorMessage, isSessionExpiredError } from "../../lib/api";
import { BudgetStatus, budgetProgress, categoryMonthSpent, crossingWarning, monthlyFromWeekly } from "../../lib/budget";
import { todayKey } from "../../lib/date";
import { useCreateItemHandler } from "../../lib/events";
import {
  createExpense,
  deleteExpense as deleteExpenseApi,
  deleteExpenseBudget,
  fetchCategoryBudgets,
  fetchExpenseBudget,
  fetchExpenseCount,
  fetchExpensesInRange,
  saveCategoryBudgets,
  saveExpenseBudget,
  updateExpense,
} from "../../lib/expenses";
import { CATEGORIES, categoryMeta, formatByCurrency, formatMoney, groupDigits, sumByCurrency, UZ_WEEKDAYS, uzDate } from "../../lib/format";
import { CategoryBudget, Expense, ExpenseBudget, ExpenseCategory } from "../../lib/types";
import { useFormValidation } from "../../lib/use-form-validation";
import { amountSchema, pastOrTodaySchema } from "../../lib/validation";
import { MonthCalendar } from "../../ui/calendar";
import { CategoryBudgetCard, CategoryBudgetSheet } from "../../ui/category-budgets";
import { MonthReportSheet } from "../../ui/month-report";
import { useLocalSearchParams, router } from "expo-router";
import {
  Button,
  Card,
  Chip,
  confirmDelete,
  CurrencyToggle,
  DateField,
  EmptyState,
  Field,
  GradientBox,
  IconButton,
  Input,
  Loader,
  Notice,
  NumberInput,
  ProgressBar,
  SectionHeader,
  Sheet,
  SmallLink,
  T,
} from "../../ui/components";
import { Screen } from "../../ui/screen";
import { useTheme } from "../../ui/theme";
import { toast } from "../../ui/toast";

function showExpenseError(error: unknown, fallback: string) {
  if (isSessionExpiredError(error)) return;
  if (error instanceof ApiError && error.code === "FUTURE_DATE_NOT_ALLOWED") {
    return toast.error("Kelajak sanasiga xarajat kiritib bo'lmaydi");
  }
  toast.error(errorMessage(error, fallback));
}

const ymd = (d: Date) => format(d, "yyyy-MM-dd");

export default function ExpensesScreen() {
  const { colors } = useTheme();
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [filterDate, setFilterDate] = useState(new Date());
  const [budget, setBudget] = useState<ExpenseBudget | null>(null);
  const [budgetOpen, setBudgetOpen] = useState(false);
  const [categoryBudgets, setCategoryBudgets] = useState<CategoryBudget[]>([]);
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [reportMonth, setReportMonth] = useState<Date | null>(null);
  const params = useLocalSearchParams<{ report?: string }>();
  const [count, setCount] = useState(0);
  const loadedMonths = useRef(new Set<string>());

  const merge = useCallback((incoming: Expense[]) => {
    setExpenses((held) => {
      const byId = new Map(held.map((e) => [e.id, e]));
      incoming.forEach((e) => byId.set(e.id, e));
      return Array.from(byId.values());
    });
  }, []);

  const loadMonth = useCallback(
    async (month: Date) => {
      const key = format(month, "yyyy-MM");
      const today = new Date();
      if (loadedMonths.current.has(key) || month > today) return;
      loadedMonths.current.add(key);
      try {
        merge(await fetchExpensesInRange(ymd(month), ymd(minDate([endOfMonth(month), today]))));
      } catch (error) {
        loadedMonths.current.delete(key);
        showExpenseError(error, "Xarajatlarni yuklab bo'lmadi");
      }
    },
    [merge],
  );

  const load = useCallback(async () => {
    try {
      const today = new Date();
      const periodStart = minDate([startOfMonth(today), startOfWeek(today, { weekStartsOn: 1 })]);
      const [list, total, b, cb] = await Promise.all([
        fetchExpensesInRange(ymd(periodStart), ymd(today)),
        fetchExpenseCount(),
        fetchExpenseBudget().catch(() => null),
        fetchCategoryBudgets().catch(() => [] as CategoryBudget[]),
      ]);
      setCategoryBudgets(cb);
      loadedMonths.current = new Set([format(today, "yyyy-MM")]);
      setExpenses(list);
      setCount(total);
      setBudget(b);
    } catch (error) {
      showExpenseError(error, "Xarajatlarni yuklab bo'lmadi");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const openNew = () => {
    setEditing(null);
    setOpen(true);
  };
  useCreateItemHandler(openNew);

  // A tapped "month report" reminder opens last month's report.
  useEffect(() => {
    if (params.report !== "last") return;
    setReportMonth(subMonths(new Date(), 1));
    router.setParams({ report: undefined });
  }, [params.report]);

  /** After a save: warn when the expense took its category past 80% or past its limit. */
  const budgetWarning = (before: Expense[], after: Expense[], e: Expense) => {
    const budget = categoryBudgets.find((b) => b.category === e.category && b.currency === (e.currency ?? " so'm"));
    if (!budget || !isThisMonth(parseISO(e.date))) return null;
    return crossingWarning(
      budget,
      categoryMonthSpent(before, e.category, budget.currency),
      categoryMonthSpent(after, e.category, budget.currency),
      categoryMeta(e.category).label,
      (n) => formatMoney(n, budget.currency),
    );
  };

  const dayItems = useMemo(() => {
    const key = ymd(filterDate);
    return expenses.filter((e) => e.date === key).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [expenses, filterDate]);

  const todayByCur = useMemo(() => sumByCurrency(expenses.filter((e) => isToday(parseISO(e.date)))), [expenses]);
  const weekByCur = useMemo(() => sumByCurrency(expenses.filter((e) => isThisWeek(parseISO(e.date), { weekStartsOn: 1 }))), [expenses]);
  const monthByCur = useMemo(() => sumByCurrency(expenses.filter((e) => isThisMonth(parseISO(e.date)))), [expenses]);
  const dayTotals = useMemo(() => {
    const map = new Map<string, number>();
    expenses.forEach((e) => map.set(e.date, (map.get(e.date) ?? 0) + (e.currency === "$" ? 0 : e.amount)));
    return map;
  }, [expenses]);

  // After a save the list jumps to the expense's day, so it is in view.
  const showDay = (key: string) => {
    const [y, m, d] = key.slice(0, 10).split("-").map(Number);
    setFilterDate(new Date(y, m - 1, d));
  };

  const save = async (data: Omit<Expense, "id" | "createdAt"> & { id?: string }) => {
    try {
      if (data.id) {
        const updated = await updateExpense(data.id, data);
        const next = expenses.map((e) => (e.id === updated.id ? updated : e));
        setExpenses(next);
        showDay(updated.date);
        const warning = budgetWarning(expenses, next, updated);
        if (warning) toast.warning(warning);
        else toast.success("Xarajat yangilandi");
      } else {
        const created = await createExpense(data);
        const next = [created, ...expenses];
        setExpenses(next);
        setCount((n) => n + 1);
        showDay(created.date);
        const warning = budgetWarning(expenses, next, created);
        if (warning) toast.warning(warning);
        else toast.success("Xarajat qo'shildi");
      }
    } catch (error) {
      showExpenseError(error, data.id ? "Xarajatni yangilab bo'lmadi" : "Xarajatni qo'shib bo'lmadi");
      throw error;
    }
  };

  const remove = async (id: string) => {
    const previous = expenses;
    setExpenses((arr) => arr.filter((e) => e.id !== id));
    try {
      await deleteExpenseApi(id);
      setCount((n) => Math.max(0, n - 1));
      toast.success("Xarajat o'chirildi");
    } catch (error) {
      setExpenses(previous);
      showExpenseError(error, "Xarajatni o'chirib bo'lmadi");
    }
  };

  const saveBudget = async (data: ExpenseBudget) => {
    try {
      setBudget(await saveExpenseBudget(data));
      toast.success("Haftalik limit saqlandi");
    } catch (error) {
      showExpenseError(error, "Limitni saqlab bo'lmadi");
      throw error;
    }
  };

  const removeBudget = async () => {
    try {
      await deleteExpenseBudget();
      setBudget(null);
      toast.success("Haftalik limit o'chirildi");
    } catch (error) {
      showExpenseError(error, "Limitni o'chirib bo'lmadi");
      throw error;
    }
  };

  const saveCategories = async (items: CategoryBudget[]) => {
    try {
      setCategoryBudgets(await saveCategoryBudgets(items));
      toast.success(items.length ? "Kategoriya limitlari saqlandi" : "Kategoriya limitlari olib tashlandi");
    } catch (error) {
      showExpenseError(error, "Limitlarni saqlab bo'lmadi");
      throw error;
    }
  };

  const isFilterToday = ymd(filterDate) === todayKey();

  return (
    <Screen onRefresh={load}>
      <GradientBox variant="primary" style={styles.summary}>
        <View style={{ flex: 1 }}>
          <T size={11} color={colors.primaryFg} style={{ opacity: 0.75, letterSpacing: 0.8 }}>
            BUGUN
          </T>
          <T size={22} weight="800" color={colors.primaryFg} numberOfLines={1}>
            {formatByCurrency(todayByCur)}
          </T>
        </View>
        <View style={{ gap: 4, alignItems: "flex-end" }}>
          <View style={styles.summaryPill}>
            <T size={11} color={colors.primaryFg} style={{ opacity: 0.8 }}>
              Hafta
            </T>
            <T size={12} weight="700" color={colors.primaryFg}>
              {formatByCurrency(weekByCur)}
            </T>
          </View>
          <View style={styles.summaryPill}>
            <T size={11} color={colors.primaryFg} style={{ opacity: 0.8 }}>
              Oy
            </T>
            <T size={12} weight="700" color={colors.primaryFg}>
              {formatByCurrency(monthByCur)}
            </T>
          </View>
        </View>
      </GradientBox>

      {!loading && <BudgetCard budget={budget} expenses={expenses} onEdit={() => setBudgetOpen(true)} />}
      {!loading && (
        <CategoryBudgetCard
          budgets={categoryBudgets}
          expenses={expenses}
          onEdit={() => setCategoryOpen(true)}
          // Early in a month the finished one is the more useful report.
          onReport={() => setReportMonth(new Date().getDate() <= 5 ? subMonths(new Date(), 1) : new Date())}
        />
      )}

      {loading ? (
        <Loader />
      ) : count === 0 ? (
        <EmptyState
          icon="wallet-outline"
          title="Xarajatlar yo'q"
          description="Birinchi xarajatingizni kiriting, shunda u shu yerda ko'rinadi."
          action={<Button title="Xarajat qo'shish" icon="add" onPress={openNew} />}
        />
      ) : (
        <>
          <View style={{ gap: 8 }}>
            <SectionHeader
              title="Taqvim"
              action={!isFilterToday ? <SmallLink title="Bugunga qaytish" onPress={() => setFilterDate(new Date())} /> : undefined}
            />
            <MonthCalendar
              selected={filterDate}
              onSelect={setFilterDate}
              onMonthChange={loadMonth}
              renderDay={(key, isSel) => {
                const sum = dayTotals.get(key);
                if (!sum) return null;
                const short = sum >= 1_000_000 ? `${(sum / 1_000_000).toFixed(1)}m` : sum >= 1000 ? `${Math.round(sum / 1000)}k` : String(sum);
                return (
                  <T size={9} weight="600" color={isSel ? colors.primaryFg : colors.mutedFg}>
                    {short}
                  </T>
                );
              }}
            />
          </View>

          <View style={{ gap: 8 }}>
            <SectionHeader
              title={`${UZ_WEEKDAYS[filterDate.getDay()]}, ${uzDate(filterDate, false)}`}
              action={
                dayItems.length > 0 ? (
                  <T size={12} weight="700" muted>
                    {formatByCurrency(sumByCurrency(dayItems))}
                  </T>
                ) : undefined
              }
            />
            {dayItems.length === 0 ? (
              <Notice>Bu kunda xarajatlar yo'q.</Notice>
            ) : (
              dayItems.map((e) => (
                <ExpenseItem
                  key={e.id}
                  expense={e}
                  onEdit={() => {
                    setEditing(e);
                    setOpen(true);
                  }}
                  onDelete={() => confirmDelete("Bu xarajatni o'chirishni xohlaysizmi?", `"${e.title}" o'chiriladi.`, () => remove(e.id))}
                />
              ))
            )}
          </View>
        </>
      )}

      <ExpenseSheet open={open} onClose={() => setOpen(false)} expense={editing} defaultDate={ymd(filterDate)} onSave={save} />
      <CategoryBudgetSheet open={categoryOpen} onClose={() => setCategoryOpen(false)} budgets={categoryBudgets} onSave={saveCategories} />
      <MonthReportSheet open={!!reportMonth} initialMonth={reportMonth ?? new Date()} budgets={categoryBudgets} onClose={() => setReportMonth(null)} />
      <BudgetSheet open={budgetOpen} onClose={() => setBudgetOpen(false)} budget={budget} onSave={saveBudget} onDelete={removeBudget} />
    </Screen>
  );
}

function ExpenseItem({ expense, onEdit, onDelete }: { expense: Expense; onEdit: () => void; onDelete: () => void }) {
  const { colors } = useTheme();
  const meta = categoryMeta(expense.category);
  return (
    <Card onPress={onEdit} style={[styles.row, { gap: 12 }]}>
      <View style={[styles.catIcon, { backgroundColor: meta.color + "22" }]}>
        <Icon name={meta.icon} size={19} color={meta.color} />
      </View>
      <View style={{ flex: 1 }}>
        <T size={15} weight="600" numberOfLines={1}>
          {expense.title}
        </T>
        <T size={12} muted>
          {meta.label}
        </T>
      </View>
      <T size={15} weight="800">
        {formatMoney(expense.amount, expense.currency)}
      </T>
      <IconButton icon="trash-outline" color={colors.destructive} onPress={onDelete} />
    </Card>
  );
}

const STATUS: Record<BudgetStatus, { icon: "happy-outline" | "sad-outline" | "remove-circle-outline"; key: "success" | "warning" | "destructive" }> = {
  ok: { icon: "happy-outline", key: "success" },
  ahead: { icon: "remove-circle-outline", key: "warning" },
  over: { icon: "sad-outline", key: "destructive" },
};
const statusFor = (spent: number, limit: number, planToDate: number): BudgetStatus =>
  spent > limit ? "over" : spent > planToDate ? "ahead" : "ok";

function BudgetCard({ budget, expenses, onEdit }: { budget: ExpenseBudget | null; expenses: Expense[]; onEdit: () => void }) {
  const { colors } = useTheme();
  const p = useMemo(() => (budget ? budgetProgress(budget, expenses) : null), [budget, expenses]);

  if (!budget || !p) {
    return (
      <Pressable onPress={onEdit} style={({ pressed }) => [styles.budgetEmpty, { borderColor: colors.border, opacity: pressed ? 0.6 : 1 }]}>
        <View style={[styles.catIcon, { backgroundColor: colors.primarySoft }]}>
          <Icon name="flag-outline" size={19} color={colors.foreground} />
        </View>
        <View style={{ flex: 1 }}>
          <T size={14} weight="700">
            Haftalik limit belgilang
          </T>
          <T size={12} muted>
            Haftasiga ko'pi bilan qancha sarflashni belgilang: kunlik va oylik limit avtomatik hisoblanadi.
          </T>
        </View>
      </Pressable>
    );
  }

  const { currency } = budget;
  const remainingWeek = p.weekly - p.weekSpent;
  const statusColor = colors[STATUS[p.status].key];
  const softColor = colors[`${STATUS[p.status].key}Soft` as const];
  const message =
    p.status === "over"
      ? `Haftalik limitdan ${formatMoney(-remainingWeek, currency)} oshib ketdingiz`
      : p.status === "ahead"
        ? `Shu kungacha mo'ljaldan ${formatMoney(p.weekSpent - p.weekPlanToDate, currency)} ortiq sarfladingiz`
        : "Limit doirasidasiz";
  const hint =
    p.status === "over"
      ? "Qolgan kunlarda xarajatni minimal qiling."
      : p.daysLeftInWeek > 0
        ? `Hafta oxirigacha ${formatMoney(remainingWeek, currency)} qoldi — kuniga ~${formatMoney(remainingWeek / p.daysLeftInWeek, currency)}`
        : `Hafta yakuniga ${formatMoney(remainingWeek, currency)} qoldi`;

  const rows: { label: string; spent: number; limit: number; status: BudgetStatus }[] = [
    { label: "Bugun", spent: p.todaySpent, limit: p.daily, status: statusFor(p.todaySpent, p.daily, p.daily) },
    { label: "Shu hafta", spent: p.weekSpent, limit: p.weekly, status: p.status },
    { label: "Shu oy", spent: p.monthSpent, limit: p.monthly, status: statusFor(p.monthSpent, p.monthly, p.monthPlanToDate) },
  ];

  return (
    <Card style={{ gap: 12, padding: 14 }}>
      <View style={styles.rowBetween}>
        <View style={[styles.row, { gap: 6 }]}>
          <Icon name="flag" size={17} color={colors.foreground} />
          <T size={14} weight="700">
            Xarajat limiti
          </T>
        </View>
        <SmallLink title="O'zgartirish" icon="pencil" onPress={onEdit} />
      </View>
      <View style={[styles.row, { gap: 8 }]}>
        {[
          { label: "Kunlik", value: p.daily },
          { label: "Haftalik", value: p.weekly },
          { label: "Oylik", value: p.monthly },
        ].map((g) => (
          <View key={g.label} style={[styles.limitBox, { backgroundColor: colors.secondary }]}>
            <T size={11} muted>
              {g.label}
            </T>
            <T size={14} weight="800" numberOfLines={1}>
              {currency === "$" ? "$" : ""}
              {groupDigits(Math.round(g.value))}
            </T>
            {currency !== "$" && (
              <T size={10} muted>
                {currency.trim()}
              </T>
            )}
          </View>
        ))}
      </View>
      {rows.map((r) => (
        <View key={r.label} style={{ gap: 5 }}>
          <View style={styles.rowBetween}>
            <T size={12} muted weight="500">
              {r.label}
            </T>
            <T size={12}>
              <T size={12} weight="700">
                {formatMoney(r.spent, currency)}
              </T>
              <T size={12} muted>
                {" "}
                / {formatMoney(r.limit, currency)}
              </T>
            </T>
          </View>
          <ProgressBar value={r.limit > 0 ? (r.spent / r.limit) * 100 : 0} color={colors[STATUS[r.status].key]} height={6} />
        </View>
      ))}
      <View style={[styles.row, styles.statusBox, { backgroundColor: softColor, borderColor: statusColor + "55" }]}>
        <Icon name={STATUS[p.status].icon} size={24} color={statusColor} />
        <View style={{ flex: 1 }}>
          <T size={13} weight="700" color={statusColor}>
            {message}
          </T>
          <T size={12} muted>
            {hint}
          </T>
        </View>
      </View>
    </Card>
  );
}

const QUICK_TITLES = ["Nonushta", "Tushlik", "Kechki ovqat"];

const expenseSchema = yup.object({
  title: yup.string().trim().required("Nimaga sarflaganingizni yozing").max(180, "Matn juda uzun"),
  amount: amountSchema,
  date: pastOrTodaySchema("Kelajak sanasiga xarajat kiritib bo'lmaydi"),
});

function ExpenseSheet({
  open,
  onClose,
  expense,
  defaultDate,
  onSave,
}: {
  open: boolean;
  onClose: () => void;
  expense: Expense | null;
  defaultDate: string;
  onSave: (data: Omit<Expense, "id" | "createdAt"> & { id?: string }) => Promise<void>;
}) {
  const { currency: defaultCurrency } = useTheme();
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState<number | null>(null);
  const [currency, setCurrency] = useState(defaultCurrency);
  const [category, setCategory] = useState<ExpenseCategory>("food");
  const [date, setDate] = useState(todayKey());
  const [saving, setSaving] = useState(false);
  const { errors, validate, reset } = useFormValidation(expenseSchema, { title, amount, date });

  useEffect(() => {
    if (open) {
      setTitle(expense?.title ?? "");
      setAmount(expense?.amount ?? null);
      setCurrency(expense?.currency ?? defaultCurrency);
      setCategory(expense?.category ?? "food");
      setDate(expense?.date ?? (defaultDate <= todayKey() ? defaultDate : todayKey()));
      setSaving(false);
      reset();
    }
  }, [open, expense, defaultDate, defaultCurrency, reset]);

  const isUsd = currency === "$";

  const submit = async () => {
    if (!validate() || amount === null) return;
    setSaving(true);
    try {
      await onSave({ id: expense?.id, title: title.trim(), amount, currency, category, date });
      onClose();
    } catch {
      // keep open
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      visible={open}
      title={expense ? "Xarajatni tahrirlash" : "Yangi xarajat"}
      onClose={onClose}
      onSubmit={submit}
      submitLabel={expense ? "Saqlash" : "Qo'shish"}
      saving={saving}
    >
      <Field label="Nimaga sarfladingiz?" required error={errors.title}>
        <Input value={title} onChangeText={setTitle} placeholder="mas. Tushlik, internet to'lovi" error={!!errors.title} />
        <View style={[styles.row, { gap: 8, marginTop: 8, flexWrap: "wrap" }]}>
          {QUICK_TITLES.map((t) => (
            <Chip
              key={t}
              label={t}
              active={title.trim() === t}
              onPress={() => {
                setTitle(t);
                setCategory("food");
              }}
            />
          ))}
        </View>
      </Field>
      <Field label="Miqdor" required error={errors.amount} right={<CurrencyToggle value={currency} onChange={setCurrency} />}>
        <NumberInput value={amount} onChange={setAmount} decimal={isUsd} suffix={isUsd ? "$" : "so'm"} error={!!errors.amount} />
      </Field>
      <Field label="Sana" required error={errors.date}>
        <DateField value={date} onChange={(v) => setDate(v ?? todayKey())} maximumDate={new Date()} />
      </Field>
      <Field label="Kategoriya" required>
        <View style={styles.catGrid}>
          {CATEGORIES.map((c) => (
            <View key={c.value} style={{ width: "25%", padding: 3 }}>
              <CategoryTile label={c.label} icon={c.icon} active={category === c.value} onPress={() => setCategory(c.value)} />
            </View>
          ))}
        </View>
      </Field>
    </Sheet>
  );
}

function CategoryTile({ label, icon, active, onPress }: { label: string; icon: (typeof CATEGORIES)[number]["icon"]; active: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={[
        styles.catTile,
        { borderColor: active ? colors.primary : colors.border, backgroundColor: active ? colors.primarySoft : colors.card },
      ]}
    >
      <Icon name={icon} size={20} color={active ? colors.foreground : colors.mutedFg} />
      <T size={10.5} numberOfLines={1} color={active ? colors.foreground : colors.mutedFg} weight="500">
        {label}
      </T>
    </Pressable>
  );
}

const budgetSchema = yup.object({ amount: amountSchema });

function BudgetSheet({
  open,
  onClose,
  budget,
  onSave,
  onDelete,
}: {
  open: boolean;
  onClose: () => void;
  budget: ExpenseBudget | null;
  onSave: (data: ExpenseBudget) => Promise<void>;
  onDelete: () => Promise<void>;
}) {
  const { colors, currency: defaultCurrency } = useTheme();
  const [amount, setAmount] = useState<number | null>(null);
  const [currency, setCurrency] = useState(defaultCurrency);
  const [saving, setSaving] = useState(false);
  const { errors, validate, reset } = useFormValidation(budgetSchema, { amount });

  useEffect(() => {
    if (open) {
      setAmount(budget?.weeklyAmount ?? null);
      setCurrency(budget?.currency ?? defaultCurrency);
      setSaving(false);
      reset();
    }
  }, [open, budget, defaultCurrency, reset]);

  const run = async (action: () => Promise<void>) => {
    setSaving(true);
    try {
      await action();
      onClose();
    } catch {
      // keep open
    } finally {
      setSaving(false);
    }
  };

  const valid = !!amount && amount > 0;

  return (
    <Sheet
      visible={open}
      title="Haftalik limit"
      onClose={onClose}
      saving={saving}
      onSubmit={() => {
        if (!validate() || amount === null) return;
        void run(() => onSave({ weeklyAmount: amount, currency }));
      }}
      footer={
        budget ? (
          <Button title="Limitni o'chirish" variant="outline" icon="trash-outline" onPress={() => run(onDelete)} disabled={saving} style={{ marginTop: 8 }} />
        ) : undefined
      }
    >
      <T muted size={13} style={{ marginBottom: 14 }}>
        Bir haftada ko'pi bilan qancha sarflamoqchisiz?
      </T>
      <Field label="Limit miqdori" required error={errors.amount} right={<CurrencyToggle value={currency} onChange={setCurrency} />}>
        <NumberInput value={amount} onChange={setAmount} suffix={currency === "$" ? "$" : "so'm"} error={!!errors.amount} />
      </Field>
      <View style={[styles.row, { gap: 8, marginBottom: 12 }]}>
        <View style={[styles.limitBox, { backgroundColor: colors.secondary }]}>
          <T size={11} muted>
            Kunlik
          </T>
          <T size={14} weight="800">
            {valid ? formatMoney(amount / 7, currency) : "—"}
          </T>
        </View>
        <View style={[styles.limitBox, { backgroundColor: colors.secondary }]}>
          <T size={11} muted>
            Oylik ({getDaysInMonth(new Date())} kun)
          </T>
          <T size={14} weight="800">
            {valid ? formatMoney(monthlyFromWeekly(amount), currency) : "—"}
          </T>
        </View>
      </View>
      <T muted size={12}>
        Faqat shu valyutadagi xarajatlar limitga hisoblanadi.
      </T>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center" },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  summary: { borderRadius: 8, padding: 16, flexDirection: "row", alignItems: "center", gap: 12 },
  summaryPill: { flexDirection: "row", gap: 6, backgroundColor: "rgba(255,255,255,0.15)", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 5 },
  catIcon: { width: 38, height: 38, borderRadius: 6, alignItems: "center", justifyContent: "center" },
  budgetEmpty: { flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1, borderStyle: "dashed", borderRadius: 8, padding: 14 },
  limitBox: { flex: 1, borderRadius: 6, padding: 8 },
  statusBox: { gap: 10, borderWidth: 1, borderRadius: 6, padding: 10 },
  catGrid: { flexDirection: "row", flexWrap: "wrap", margin: -3 },
  catTile: { alignItems: "center", gap: 4, borderWidth: 1, borderRadius: 6, paddingVertical: 10, paddingHorizontal: 4 },
});
