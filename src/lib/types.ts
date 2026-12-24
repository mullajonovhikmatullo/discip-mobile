export interface Habit {
  id: string;
  title: string;
  time?: string; // HH:mm — optional; if empty, no specific time
  createdAt: string; // ISO date
  /** Days for a daily habit, weeks for a weekly one. */
  targetDays: number;
  frequency?: "daily" | "weekly";
  /** Times a week, for a weekly habit (1-6). */
  weeklyTarget?: number;
  /** Ask for distance and duration when ticked. */
  trackMetrics?: boolean;
  reminder?: boolean;
  pinned?: boolean;
}

// habitLogs: { [habitId]: { [YYYY-MM-DD]: boolean } }
export type HabitLogs = Record<string, Record<string, boolean>>;

export interface HabitMetric {
  distanceKm?: number;
  durationMin?: number;
}

// habitMetrics: { [habitId]: { [YYYY-MM-DD]: HabitMetric } }, only days with something recorded
export type HabitMetrics = Record<string, Record<string, HabitMetric>>;

export type ExpenseCategory =
  | "food"
  | "transport"
  | "shopping"
  | "bills"
  | "entertainment"
  | "health"
  | "education"
  | "other";

export interface Expense {
  id: string;
  title: string;
  amount: number;
  currency: string; // " so'm" | "$"
  category: ExpenseCategory;
  date: string; // YYYY-MM-DD
  createdAt: string;
}

/** A monthly spending limit for one category. */
export interface CategoryBudget {
  category: ExpenseCategory;
  monthlyAmount: number;
  currency: string;
}

export interface ExpenseBudget {
  weeklyAmount: number;
  currency: string; // " so'm" | "$"
}

export interface Settings {
  theme: "light" | "dark";
  currency: string;
}

export type DebtDirection = "borrowed" | "lent";

export interface DebtPayment {
  id: string;
  amount: number;
  date: string; // YYYY-MM-DD
  note?: string;
}

export interface Debt {
  id: string;
  direction: DebtDirection; // borrowed = men oldim, lent = men berdim
  person: string;
  phone?: string;
  amount: number;
  currency: string; // " so'm" | "$"
  dueDate?: string; // YYYY-MM-DD
  note?: string;
  isPaid: boolean;
  createdAt: string;
  payments?: DebtPayment[];
}

export interface LoanInstallment {
  id: string;
  index: number; // 1..totalMonths
  dueDate: string; // YYYY-MM-DD
  paid: boolean;
  paidDate?: string;
}

export interface Loan {
  id: string;
  title: string; // bank / loan name
  totalMonths: number;
  monthlyPayment: number;
  paymentDay: number; // 1..31
  currency: string;
  startDate: string; // YYYY-MM-DD (first installment month base)
  note?: string;
  installments: LoanInstallment[];
  createdAt: string;
}
