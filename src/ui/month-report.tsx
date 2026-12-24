import { addMonths, endOfMonth, format, getDaysInMonth, isSameMonth, startOfMonth, subMonths } from "date-fns";
import { useEffect, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { categoryMonthSpent, limitLevel } from "../lib/budget";
import { fetchExpensesInRange } from "../lib/expenses";
import { CATEGORIES, categoryMeta, formatMoney, UZ_MONTHS, UZ_MONTHS_CAP } from "../lib/format";
import { CategoryBudget, Expense } from "../lib/types";
import { Card, IconButton, Loader, ProgressBar, Sheet, T } from "./components";
import { Icon } from "./icon";
import { useTheme } from "./theme";

const SOM = " so'm";
const ymd = (d: Date) => format(d, "yyyy-MM-dd");

/**
 * One month in review: the total against the month before, where the money went,
 * how each limit held, and the largest expenses. Figures are in so'm; dollar
 * spending is listed apart.
 */
export function MonthReportSheet({
  open,
  initialMonth,
  budgets,
  onClose,
}: {
  open: boolean;
  initialMonth: Date;
  budgets: CategoryBudget[];
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const [month, setMonth] = useState(startOfMonth(initialMonth));
  const [data, setData] = useState<{ key: string; current: Expense[]; previous: Expense[] } | null>(null);
  const [failed, setFailed] = useState(false);

  // Start from the given month each time the page opens, not on every render.
  useEffect(() => {
    if (open) setMonth(startOfMonth(initialMonth));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const key = ymd(month);
  useEffect(() => {
    if (!open) return;
    let live = true;
    setFailed(false);
    const prev = subMonths(month, 1);
    Promise.all([
      fetchExpensesInRange(ymd(month), ymd(endOfMonth(month))),
      fetchExpensesInRange(ymd(prev), ymd(endOfMonth(prev))),
    ])
      .then(([current, previous]) => live && setData({ key, current, previous }))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [open, month, key]);

  const report = useMemo(() => {
    if (!data || data.key !== key) return null;
    const som = (list: Expense[]) => list.filter((e) => (e.currency ?? SOM) !== "$");
    const cur = som(data.current);
    const prev = som(data.previous);
    const total = cur.reduce((s, e) => s + e.amount, 0);
    const prevTotal = prev.reduce((s, e) => s + e.amount, 0);
    const usd = data.current.filter((e) => e.currency === "$").reduce((s, e) => s + e.amount, 0);
    const days = isSameMonth(month, new Date()) ? new Date().getDate() : getDaysInMonth(month);

    const byDay = new Map<string, number>();
    cur.forEach((e) => byDay.set(e.date, (byDay.get(e.date) ?? 0) + e.amount));
    const topDay = [...byDay.entries()].sort((a, b) => b[1] - a[1])[0];

    const categories = CATEGORIES.map((c) => {
      const spent = categoryMonthSpent(cur, c.value, SOM, month);
      const before = categoryMonthSpent(prev, c.value, SOM, subMonths(month, 1));
      const budget = budgets.find((b) => b.category === c.value && b.currency === SOM);
      return { ...c, spent, before, budget, share: total > 0 ? (spent / total) * 100 : 0 };
    })
      .filter((c) => c.spent > 0 || c.before > 0)
      .sort((a, b) => b.spent - a.spent);

    const limited = categories.filter((c) => c.budget);
    const kept = limited.filter((c) => c.spent <= c.budget!.monthlyAmount).length;

    return {
      total,
      prevTotal,
      usd,
      count: data.current.length,
      perDay: days > 0 ? total / days : 0,
      topDay,
      categories,
      limited: limited.length,
      kept,
      top: [...cur].sort((a, b) => b.amount - a.amount).slice(0, 3),
    };
  }, [data, key, month, budgets]);

  const isCurrent = isSameMonth(month, new Date());
  const change = report && report.prevTotal > 0 ? ((report.total - report.prevTotal) / report.prevTotal) * 100 : null;
  const prevName = UZ_MONTHS[subMonths(month, 1).getMonth()];

  return (
    <Sheet visible={open} title="Oylik hisobot" onClose={onClose}>
      <Card style={[styles.between, { paddingVertical: 6, paddingHorizontal: 6, marginBottom: 12 }]}>
        <IconButton icon="chevron-back" color={colors.foreground} onPress={() => setMonth((m) => subMonths(m, 1))} />
        <T size={15} weight="700">
          {UZ_MONTHS_CAP[month.getMonth()]} {month.getFullYear()}
          {isCurrent ? <T size={12} muted> · davom etmoqda</T> : null}
        </T>
        <IconButton icon="chevron-forward" color={colors.foreground} disabled={isCurrent} onPress={() => setMonth((m) => addMonths(m, 1))} />
      </Card>

      {failed ? (
        <T muted size={13} style={{ textAlign: "center", paddingVertical: 24 }}>
          Hisobotni yuklab bo'lmadi. Internetni tekshirib, qayta oching.
        </T>
      ) : !report ? (
        <Loader />
      ) : report.count === 0 ? (
        <T muted size={13} style={{ textAlign: "center", paddingVertical: 24 }}>
          Bu oyda xarajat yozilmagan.
        </T>
      ) : (
        <View style={{ gap: 12 }}>
          <Card style={{ padding: 14, gap: 6 }}>
            <T size={12} muted>
              Jami sarflandi
            </T>
            <T size={26} weight="800">
              {formatMoney(report.total, SOM)}
            </T>
            {change !== null ? (
              <View style={[styles.row, { gap: 6 }]}>
                <Icon
                  name={change > 0 ? "arrow-up-right" : "arrow-down-left"}
                  size={14}
                  color={change > 0 ? colors.destructive : colors.success}
                />
                <T size={12} weight="600" color={change > 0 ? colors.destructive : colors.success}>
                  {change > 0 ? "+" : ""}
                  {Math.round(change)}%
                </T>
                <T size={12} muted>
                  {prevName}ga nisbatan ({formatMoney(report.prevTotal, SOM)})
                </T>
              </View>
            ) : (
              <T size={12} muted>
                {prevName} oyida solishtirish uchun xarajat yo'q
              </T>
            )}
            {report.usd > 0 && (
              <T size={12} muted>
                Dollarda alohida: {formatMoney(report.usd, "$")}
              </T>
            )}
          </Card>

          <View style={[styles.row, { gap: 8 }]}>
            <Mini label="Kuniga o'rtacha" value={formatMoney(report.perDay, SOM)} />
            <Mini label="Xarajatlar" value={`${report.count} ta`} />
            <Mini
              label="Eng ko'p kun"
              value={report.topDay ? `${Number(report.topDay[0].slice(8))}-${UZ_MONTHS[month.getMonth()].slice(0, 3)}` : "—"}
              hint={report.topDay ? formatMoney(report.topDay[1], SOM) : undefined}
            />
          </View>

          {report.limited > 0 && (
            <Card style={[styles.row, { gap: 10, padding: 12 }]}>
              <Icon
                name={report.kept === report.limited ? "checkmark-circle" : "warning"}
                size={20}
                color={report.kept === report.limited ? colors.success : colors.warning}
              />
              <T size={13} weight="600" style={{ flex: 1 }}>
                {report.limited} ta limitdan {report.kept} tasida qoldingiz
              </T>
            </Card>
          )}

          <Card style={{ padding: 14, gap: 12 }}>
            <T size={14} weight="700">
              Kategoriyalar
            </T>
            {report.categories.map((c) => {
              const diff = c.spent - c.before;
              const level = c.budget ? limitLevel(c.spent, c.budget.monthlyAmount) : null;
              const barColor =
                level === "over" ? colors.destructive : level === "warn" ? colors.warning : c.color;
              return (
                <View key={c.value} style={{ gap: 5 }}>
                  <View style={[styles.row, { gap: 8 }]}>
                    <Icon name={c.icon} size={15} color={c.color} />
                    <T size={13} weight="500" style={{ flex: 1 }} numberOfLines={1}>
                      {c.label}
                      <T size={11} muted>{`  ${Math.round(c.share)}%`}</T>
                    </T>
                    <T size={13} weight="700">
                      {formatMoney(c.spent, SOM)}
                    </T>
                  </View>
                  <ProgressBar
                    value={c.budget ? Math.min(100, (c.spent / c.budget.monthlyAmount) * 100) : c.share}
                    color={barColor}
                    height={5}
                  />
                  <View style={styles.between}>
                    <T size={11} muted>
                      {c.budget ? `Limit ${formatMoney(c.budget.monthlyAmount, SOM)}` : "Limitsiz"}
                    </T>
                    {c.before > 0 || c.spent > 0 ? (
                      <T size={11} color={diff > 0 ? colors.destructive : diff < 0 ? colors.success : colors.mutedFg}>
                        {diff === 0 ? "o'zgarmadi" : `${diff > 0 ? "+" : "−"}${formatMoney(Math.abs(diff), SOM)}`}
                      </T>
                    ) : null}
                  </View>
                </View>
              );
            })}
          </Card>

          <Card style={{ padding: 14, gap: 10 }}>
            <T size={14} weight="700">
              Eng katta xarajatlar
            </T>
            {report.top.map((e, i) => {
              const meta = categoryMeta(e.category);
              return (
                <View key={e.id} style={[styles.row, { gap: 10 }]}>
                  <T size={13} weight="800" muted style={{ width: 16 }}>
                    {i + 1}
                  </T>
                  <Icon name={meta.icon} size={15} color={meta.color} />
                  <View style={{ flex: 1 }}>
                    <T size={13} weight="600" numberOfLines={1}>
                      {e.title}
                    </T>
                    <T size={11} muted>
                      {Number(e.date.slice(8))}-{UZ_MONTHS[month.getMonth()]} · {meta.label}
                    </T>
                  </View>
                  <T size={13} weight="700">
                    {formatMoney(e.amount, SOM)}
                  </T>
                </View>
              );
            })}
          </Card>
        </View>
      )}
    </Sheet>
  );
}

function Mini({ label, value, hint }: { label: string; value: string; hint?: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.mini, { backgroundColor: colors.secondary }]}>
      <T size={10.5} muted numberOfLines={1}>
        {label}
      </T>
      <T size={13} weight="800" numberOfLines={1}>
        {value}
      </T>
      {!!hint && (
        <T size={10.5} muted numberOfLines={1}>
          {hint}
        </T>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center" },
  between: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  mini: { flex: 1, borderRadius: 6, padding: 9, gap: 1 },
});
