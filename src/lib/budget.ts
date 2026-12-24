import { endOfMonth, endOfWeek, getDate, getDaysInMonth, startOfMonth, startOfWeek } from "date-fns";
import { dateKey } from "./date";
import { CategoryBudget, Expense, ExpenseBudget, ExpenseCategory } from "./types";

export type BudgetStatus = "ok" | "ahead" | "over";

export interface BudgetProgress {
  daily: number;
  weekly: number;
  monthly: number;
  todaySpent: number;
  weekSpent: number;
  monthSpent: number;
  /** How much the plan allows to have been spent this week up to and including today. */
  weekPlanToDate: number;
  monthPlanToDate: number;
  daysLeftInWeek: number; // after today
  status: BudgetStatus;
}

export function formatMoney(amount: number, currency: string) {
  return currency === "$"
    ? `$${Math.round(amount).toLocaleString()}`
    : `${Math.round(amount).toLocaleString()}${currency}`;
}

/** Monthly goal derived from the weekly one: weekly / 7 × days in the month. */
export function monthlyFromWeekly(weekly: number, d = new Date()) {
  return (weekly / 7) * getDaysInMonth(d);
}

export function budgetProgress(budget: ExpenseBudget, expenses: Expense[], now = new Date()): BudgetProgress {
  const weekly = budget.weeklyAmount;
  const daily = weekly / 7;
  const monthly = monthlyFromWeekly(weekly, now);

  const today = dateKey(now);
  const weekFrom = dateKey(startOfWeek(now, { weekStartsOn: 1 }));
  const weekTo = dateKey(endOfWeek(now, { weekStartsOn: 1 }));
  const monthFrom = dateKey(startOfMonth(now));

  let todaySpent = 0;
  let weekSpent = 0;
  let monthSpent = 0;
  expenses.forEach((e) => {
    if ((e.currency ?? " so'm") !== budget.currency) return;
    if (e.date === today) todaySpent += e.amount;
    if (e.date >= weekFrom && e.date <= weekTo) weekSpent += e.amount;
    if (e.date >= monthFrom && e.date <= today) monthSpent += e.amount;
  });

  const dayOfWeek = ((now.getDay() + 6) % 7) + 1; // Mon = 1 … Sun = 7
  const weekPlanToDate = daily * dayOfWeek;
  const monthPlanToDate = daily * getDate(now);

  const status: BudgetStatus =
    weekSpent > weekly ? "over" : weekSpent > weekPlanToDate ? "ahead" : "ok";

  return {
    daily,
    weekly,
    monthly,
    todaySpent,
    weekSpent,
    monthSpent,
    weekPlanToDate,
    monthPlanToDate,
    daysLeftInWeek: 7 - dayOfWeek,
    status,
  };
}

/** Share of a limit at which the user is warned. */
export const WARN_AT = 0.8;

export type LimitLevel = "ok" | "warn" | "over";

export const limitLevel = (spent: number, limit: number): LimitLevel =>
  limit <= 0 ? "ok" : spent > limit ? "over" : spent >= limit * WARN_AT ? "warn" : "ok";

/** Spent in one category during the month of `month`, in the limit's currency. */
export function categoryMonthSpent(expenses: Expense[], category: ExpenseCategory, currency: string, month = new Date()) {
  const from = dateKey(startOfMonth(month));
  const to = dateKey(endOfMonth(month));
  return expenses.reduce(
    (sum, e) =>
      e.category === category && (e.currency ?? " so'm") === currency && e.date >= from && e.date <= to ? sum + e.amount : sum,
    0,
  );
}

export interface CategoryProgress extends CategoryBudget {
  spent: number;
  pct: number;
  level: LimitLevel;
}

export function categoryProgress(budgets: CategoryBudget[], expenses: Expense[], month = new Date()): CategoryProgress[] {
  return budgets.map((b) => {
    const spent = categoryMonthSpent(expenses, b.category, b.currency, month);
    return { ...b, spent, pct: b.monthlyAmount > 0 ? (spent / b.monthlyAmount) * 100 : 0, level: limitLevel(spent, b.monthlyAmount) };
  });
}

/**
 * The warning to show after an expense is saved, when it moved its category's month
 * past 80% or past the limit; null when nothing changed level.
 */
export function crossingWarning(
  budget: CategoryBudget | undefined,
  before: number,
  after: number,
  label: string,
  money: (n: number) => string,
) {
  if (!budget) return null;
  const was = limitLevel(before, budget.monthlyAmount);
  const now = limitLevel(after, budget.monthlyAmount);
  if (now === was || now === "ok") return null;
  const pct = Math.round((after / budget.monthlyAmount) * 100);
  return now === "over"
    ? `${label}: oylik limitdan ${money(after - budget.monthlyAmount)} oshib ketdi`
    : `${label}: oylik limitning ${pct}% ishlatildi, ${money(budget.monthlyAmount - after)} qoldi`;
}
