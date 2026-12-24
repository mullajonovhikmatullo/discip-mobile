import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import { addDays, parseISO } from "date-fns";
import { Platform } from "react-native";
import { apiRequest } from "./api";
import { dateKey } from "./date";
import { formatMoney, UZ_MONTHS_CAP } from "./format";
import { fetchLoans } from "./loans";
import { cancelByPrefix, ensureChannel, requestReminderPermission } from "./reminders";
import { Debt, Loan } from "./types";

/**
 * Reminders for money owed: a debt's return date and a loan's monthly payments.
 * Like habit reminders they are local notifications, laid out again from the server's
 * data each time the app comes to the front or a debt / loan changes.
 */

const PREFIX = "money:";
const CHANNEL = "money";
const SETTING_KEY = "reminders.money";
const ASKED_KEY = "reminders.money.asked";
const TIME = "09:00";
const MAX_PENDING = 20;
/** Days before a loan payment to remind (and on the day itself). */
const LOAN_LEAD = [3, 1, 0];
const DEBT_LEAD = [1, 0];

export async function moneyRemindersEnabled() {
  return (await AsyncStorage.getItem(SETTING_KEY)) !== "off";
}

export async function setMoneyRemindersEnabled(on: boolean) {
  await AsyncStorage.setItem(SETTING_KEY, on ? "on" : "off");
  if (on) await AsyncStorage.setItem(ASKED_KEY, "1");
}

function at(day: Date, time = TIME) {
  const [h, m] = time.split(":").map(Number);
  const d = new Date(day);
  d.setHours(h, m, 0, 0);
  return d;
}

const remainingOf = (d: Debt) =>
  Math.max(0, d.amount - (d.payments ?? []).reduce((s, p) => s + p.amount, 0));

const whenWord = (days: number) => (days === 0 ? "Bugun" : days === 1 ? "Ertaga" : `${days} kundan keyin`);

type Planned = { id: string; date: Date; title: string; body: string };

export function planMoneyReminders(debts: Debt[], loans: Loan[], now = new Date()): Planned[] {
  const out: Planned[] = [];
  const today = dateKey(now);
  const overdue: string[] = [];

  for (const d of debts) {
    if (d.isPaid || !d.dueDate) continue;
    const left = remainingOf(d);
    if (left <= 0) continue;
    const money = formatMoney(left, d.currency);
    if (d.dueDate < today) {
      overdue.push(d.direction === "borrowed" ? `siz ${d.person}ga ${money}` : `${d.person} sizga ${money}`);
      continue;
    }
    const due = parseISO(d.dueDate);
    for (const lead of DEBT_LEAD) {
      const when = at(addDays(due, -lead));
      if (when <= now) continue;
      out.push({
        id: `${PREFIX}debt:${d.id}:${lead}`,
        date: when,
        title: d.direction === "borrowed" ? "Qarzni qaytarish" : "Qarz qaytarilishi kerak",
        body:
          d.direction === "borrowed"
            ? `${whenWord(lead)} ${d.person}ga ${money} qaytarishingiz kerak.`
            : `${whenWord(lead)} ${d.person} sizga ${money} qaytarishi kerak.`,
      });
    }
  }

  for (const loan of loans) {
    const unpaid = [...loan.installments].filter((i) => !i.paid).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    const money = formatMoney(loan.monthlyPayment, loan.currency);
    unpaid
      .filter((i) => i.dueDate < today)
      .forEach((i) => overdue.push(`${loan.title}: ${i.index}-oy to'lovi (${money})`));
    // The next payment due today or later, and the one after it.
    unpaid
      .filter((i) => i.dueDate >= today)
      .slice(0, 2)
      .forEach((i) => {
        const due = parseISO(i.dueDate);
        for (const lead of LOAN_LEAD) {
          const when = at(addDays(due, -lead));
          if (when <= now) continue;
          out.push({
            id: `${PREFIX}loan:${loan.id}:${i.id}:${lead}`,
            date: when,
            title: `${loan.title}: kredit to'lovi`,
            body: `${whenWord(lead)} ${i.index}-oy uchun ${money} to'lashingiz kerak.`,
          });
        }
      });
  }

  // Anything past its date: one summary on each of the next two mornings.
  if (overdue.length > 0) {
    const first = at(now) > now ? now : addDays(now, 1);
    for (let i = 0; i < 2; i++) {
      const day = addDays(first, i);
      out.push({
        id: `${PREFIX}overdue:${dateKey(day)}`,
        date: at(day),
        title: `Muddati o'tgan to'lovlar: ${overdue.length} ta`,
        // e.g. "siz Alisherga 400 000 so'm; Vali sizga $50"
        body: overdue.slice(0, 3).join("; ") + (overdue.length > 3 ? ` va yana ${overdue.length - 3} ta` : ""),
      });
    }
  }

  return out.sort((a, b) => a.date.getTime() - b.date.getTime()).slice(0, MAX_PENDING);
}

/** On the 1st at 10:00: the month just ended is ready to review. */
function planMonthReport(now = new Date()): Planned & { route: string } {
  const first = new Date(now.getFullYear(), now.getMonth() + 1, 1, 10, 0, 0, 0);
  const ended = UZ_MONTHS_CAP[now.getMonth()];
  return {
    id: `${PREFIX}report:${dateKey(first)}`,
    date: first,
    title: `${ended} oyi hisoboti tayyor`,
    body: "Qancha sarfladingiz, qaysi limitlarda qoldingiz: ko'rib chiqing.",
    route: "/expenses?report=last",
  };
}

let queue: Promise<void> = Promise.resolve();

/**
 * Fetch open debts and loans and re-plan their reminders. With `ask`, the permission
 * prompt may be shown once (after the user saves something with a date).
 */
export function refreshMoneyReminders({ ask = false }: { ask?: boolean } = {}) {
  queue = queue
    .then(async () => {
      if (!(await moneyRemindersEnabled())) {
        await cancelByPrefix(PREFIX);
        return;
      }
      let perm = await Notifications.getPermissionsAsync();
      if (!perm.granted && ask && perm.canAskAgain && !(await AsyncStorage.getItem(ASKED_KEY))) {
        await AsyncStorage.setItem(ASKED_KEY, "1");
        await requestReminderPermission();
        perm = await Notifications.getPermissionsAsync();
      }
      if (!perm.granted) return;
      const [debts, loans] = await Promise.all([
        apiRequest<Debt[]>("/debts?isPaid=false", { method: "GET" }),
        fetchLoans(),
      ]);
      const planned: (Planned & { route?: string })[] = [...planMoneyReminders(debts, loans), planMonthReport()];
      await ensureChannel(CHANNEL, "Qarz va kredit eslatmalari");
      await cancelByPrefix(PREFIX);
      for (const p of planned) {
        await Notifications.scheduleNotificationAsync({
          identifier: p.id,
          content: { title: p.title, body: p.body, data: { route: p.route ?? "/debts" }, sound: true },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: p.date,
            ...(Platform.OS === "android" ? { channelId: CHANNEL } : {}),
          },
        });
      }
    })
    .catch(() => undefined);
  return queue;
}
