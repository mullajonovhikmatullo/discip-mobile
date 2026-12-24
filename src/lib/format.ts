import { ExpenseCategory } from "./types";

export const CURRENCIES = [
  { label: "so'm", value: " so'm" },
  { label: "$", value: "$" },
];

/** Thousands separated by spaces, as written in Uzbekistan. */
export function groupDigits(n: number, decimals = 0) {
  const fixed = Math.abs(n).toFixed(decimals);
  const [int, frac] = fixed.split(".");
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return `${n < 0 ? "-" : ""}${grouped}${frac ? `.${frac}` : ""}`;
}

export function formatMoney(amount: number, currency: string, sign = "") {
  return currency === "$"
    ? `${sign}$${groupDigits(amount, amount % 1 === 0 ? 0 : 2)}`
    : `${sign}${groupDigits(Math.round(amount))}${currency}`;
}

export function sumByCurrency<T extends { amount: number; currency?: string }>(items: T[]) {
  const map = new Map<string, number>();
  items.forEach((e) => {
    const cur = e.currency ?? " so'm";
    map.set(cur, (map.get(cur) ?? 0) + e.amount);
  });
  return map;
}

export function formatByCurrency(map: Map<string, number>, fallback = "0 so'm", sep = " · ") {
  if (map.size === 0) return fallback;
  return Array.from(map.entries())
    .map(([cur, sum]) => formatMoney(sum, cur))
    .join(sep);
}

import type { IconName } from "../ui/icon";

export const CATEGORIES: { value: ExpenseCategory; label: string; icon: IconName; color: string }[] = [
  { value: "food", label: "Oziq-ovqat", icon: "restaurant-outline", color: "#f5a524" },
  { value: "transport", label: "Transport", icon: "car-outline", color: "#3b9fe0" },
  { value: "shopping", label: "Xarid", icon: "bag-handle-outline", color: "#d9509c" },
  { value: "bills", label: "To'lovlar", icon: "receipt-outline", color: "#52525b" },
  { value: "entertainment", label: "Ko'ngil ochar", icon: "film-outline", color: "#f0704a" },
  { value: "health", label: "Salomatlik", icon: "heart-outline", color: "#22c48f" },
  { value: "education", label: "Ta'lim", icon: "school-outline", color: "#7c5cdb" },
  { value: "other", label: "Boshqa", icon: "ellipsis-horizontal-circle-outline", color: "#8b8b94" },
];

export const categoryMeta = (c: ExpenseCategory) =>
  CATEGORIES.find((x) => x.value === c) ?? CATEGORIES[CATEGORIES.length - 1];

export const UZ_MONTHS = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"];
export const UZ_MONTHS_CAP = UZ_MONTHS.map((m) => m[0].toUpperCase() + m.slice(1));
export const UZ_WEEKDAYS = ["Yakshanba", "Dushanba", "Seshanba", "Chorshanba", "Payshanba", "Juma", "Shanba"];
/** Monday first. */
export const UZ_WEEKDAYS_SHORT = ["Du", "Se", "Ch", "Pa", "Ju", "Sh", "Ya"];

/** "22-dekabr 2026" */
export function uzDate(d: Date, withYear = true) {
  return `${d.getDate()}-${UZ_MONTHS[d.getMonth()]}${withYear ? ` ${d.getFullYear()}` : ""}`;
}

/** YYYY-MM-DD → DD.MM.YYYY */
export function dotDate(key: string) {
  const [y, m, d] = key.split("-");
  return `${d}.${m}.${y}`;
}
