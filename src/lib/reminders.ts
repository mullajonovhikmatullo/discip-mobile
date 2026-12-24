import * as Notifications from "expo-notifications";
import { addDays, endOfWeek } from "date-fns";
import { Platform } from "react-native";
import { dateKey } from "./date";
import { isCompleted, isWeekly, weekCount, weeklyTargetOf } from "./habits";
import { Habit, HabitLogs } from "./types";

/**
 * Habit reminders are local notifications planned from what the phone knows: the next
 * week is laid out again each time habits or ticks change, so a day already ticked
 * gets no reminder, and a weekly habit only nudges when the week's target is at risk.
 */

const DEFAULT_TIME = "09:00";
const DAYS_AHEAD = 7;
// iOS keeps at most 64 pending local notifications per app: habits get 44 of them,
// debts and loans (money-reminders.ts) the other 20.
const MAX_PENDING = 44;
const CHANNEL = "habits";
const PREFIX = "habit:";

/** Cancel the planned notifications whose id starts with `prefix`. */
export async function cancelByPrefix(prefix: string) {
  const all = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    all.filter((n) => n.identifier.startsWith(prefix)).map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
  );
}

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export async function ensureChannel(id = CHANNEL, name = "Odat eslatmalari") {
  if (Platform.OS !== "android") return;
  await Notifications.setNotificationChannelAsync(id, {
    name,
    importance: Notifications.AndroidImportance.HIGH,
  });
}

/** Ask for permission (shows the system prompt once); true when notifications may be shown. */
export async function requestReminderPermission() {
  try {
    const current = await Notifications.getPermissionsAsync();
    if (current.granted) return true;
    if (!current.canAskAgain) return false;
    const asked = await Notifications.requestPermissionsAsync();
    return asked.granted;
  } catch {
    return false;
  }
}

function at(day: Date, time: string) {
  const [h, m] = time.split(":").map(Number);
  const d = new Date(day);
  d.setHours(h, m, 0, 0);
  return d;
}

type Planned = { date: Date; title: string; body: string; habitId: string };

export function planReminders(habits: Habit[], logs: HabitLogs, now = new Date()): Planned[] {
  const out: Planned[] = [];
  for (const h of habits) {
    if (!h.reminder) continue;
    const time = h.time || DEFAULT_TIME;
    for (let i = 0; i < DAYS_AHEAD; i++) {
      const day = addDays(now, i);
      const key = dateKey(day);
      const when = at(day, time);
      if (when <= now || isCompleted(logs, h.id, key)) continue;

      if (!isWeekly(h)) {
        out.push({ date: when, habitId: h.id, title: h.title, body: "Bugun hali belgilanmagan. Bir qadam qo'yamizmi?" });
        continue;
      }

      const target = weeklyTargetOf(h);
      const done = weekCount(h, logs, day);
      const left = target - done;
      if (left <= 0) continue;
      const daysLeft = Math.round((endOfWeek(day, { weekStartsOn: 1 }).getTime() - at(day, "00:00").getTime()) / 86400000);
      // Remind once the days left in the week are no more than twice the sessions still needed.
      if (daysLeft > left * 2) continue;
      out.push({
        date: when,
        habitId: h.id,
        title: h.title,
        body:
          daysLeft < left
            ? `Bu hafta ${done}/${target}. Maqsadga yetish qiyinlashdi, lekin har bir marta hisobga kiradi.`
            : `Bu hafta ${done}/${target}. Maqsadga yana ${left} marta qoldi.`,
      });
    }
  }
  return out.sort((a, b) => a.date.getTime() - b.date.getTime()).slice(0, MAX_PENDING);
}

let queue: Promise<void> = Promise.resolve();

/** Re-plan all habit reminders. Does nothing until the user has allowed notifications. */
export function syncReminders(habits: Habit[], logs: HabitLogs) {
  queue = queue
    .then(async () => {
      const perm = await Notifications.getPermissionsAsync();
      const planned = planReminders(habits, logs);
      if (!perm.granted) return;
      await ensureChannel();
      await cancelByPrefix(PREFIX);
      for (const p of planned) {
        await Notifications.scheduleNotificationAsync({
          identifier: `${PREFIX}${p.habitId}:${dateKey(p.date)}`,
          content: { title: p.title, body: p.body, data: { habitId: p.habitId, route: "/" }, sound: true },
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

/** Drop every planned reminder (on sign-out). */
export function clearReminders() {
  queue = queue.then(() => Notifications.cancelAllScheduledNotificationsAsync()).catch(() => undefined);
  return queue;
}
