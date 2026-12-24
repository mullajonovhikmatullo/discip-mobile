import { useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { categoryProgress, LimitLevel } from "../lib/budget";
import { CATEGORIES, categoryMeta, formatMoney, UZ_MONTHS_CAP } from "../lib/format";
import { CategoryBudget, Expense, ExpenseCategory } from "../lib/types";
import { Card, CurrencyToggle, NumberInput, ProgressBar, Sheet, SmallLink, T, tap } from "./components";
import { Icon } from "./icon";
import { useTheme } from "./theme";

const LEVEL_KEY: Record<LimitLevel, "success" | "warning" | "destructive"> = {
  ok: "success",
  warn: "warning",
  over: "destructive",
};

/** This month's spending against each category's limit, fullest first. */
export function CategoryBudgetCard({
  budgets,
  expenses,
  onEdit,
  onReport,
}: {
  budgets: CategoryBudget[];
  expenses: Expense[];
  onEdit: () => void;
  onReport: () => void;
}) {
  const { colors } = useTheme();
  const rows = useMemo(() => categoryProgress(budgets, expenses).sort((a, b) => b.pct - a.pct), [budgets, expenses]);
  const month = UZ_MONTHS_CAP[new Date().getMonth()];

  if (budgets.length === 0) {
    return (
      <Card style={{ padding: 0 }}>
        <Pressable onPress={onEdit} style={({ pressed }) => [styles.empty, { opacity: pressed ? 0.6 : 1 }]}>
          <View style={[styles.icon, { backgroundColor: colors.primarySoft }]}>
            <Icon name="chart" size={18} color={colors.activeInk} />
          </View>
          <View style={{ flex: 1 }}>
            <T size={14} weight="700">
              Kategoriyalarga limit qo'ying
            </T>
            <T size={12} muted>
              Masalan, oziq-ovqatga oyiga 2 mln. 80% ga yetganda ogohlantiraman.
            </T>
          </View>
          <Icon name="chevron-forward" size={16} color={colors.mutedFg} />
        </Pressable>
        <ReportRow onPress={onReport} />
      </Card>
    );
  }

  const over = rows.filter((r) => r.level === "over").length;
  const warn = rows.filter((r) => r.level === "warn").length;

  return (
    <Card style={{ padding: 14, gap: 12 }}>
      <View style={styles.between}>
        <View style={[styles.row, { gap: 6 }]}>
          <Icon name="chart" size={17} color={colors.foreground} />
          <T size={14} weight="700">
            Kategoriya limitlari
          </T>
          <T size={12} muted>
            · {month}
          </T>
        </View>
        <SmallLink title="O'zgartirish" icon="pencil" onPress={onEdit} />
      </View>

      {(over > 0 || warn > 0) && (
        <View
          style={[
            styles.alert,
            { backgroundColor: over ? colors.destructiveSoft : colors.warningSoft, borderColor: (over ? colors.destructive : colors.warning) + "55" },
          ]}
        >
          <Icon name="warning" size={16} color={over ? colors.destructive : colors.warning} />
          <T size={12} weight="600" color={over ? colors.destructive : colors.warning} style={{ flex: 1 }}>
            {[over ? `${over} ta limitdan oshdingiz` : "", warn ? `${warn} tasi 80% dan o'tdi` : ""].filter(Boolean).join(", ")}
          </T>
        </View>
      )}

      {rows.map((r) => {
        const meta = categoryMeta(r.category);
        const tone = colors[LEVEL_KEY[r.level]];
        const left = r.monthlyAmount - r.spent;
        return (
          <View key={r.category} style={{ gap: 5 }}>
            <View style={[styles.row, { gap: 8 }]}>
              <View style={[styles.dot, { backgroundColor: meta.color + "22" }]}>
                <Icon name={meta.icon} size={13} color={meta.color} />
              </View>
              <T size={13} weight="600" style={{ flex: 1 }} numberOfLines={1}>
                {meta.label}
              </T>
              <T size={12}>
                <T size={12} weight="700">
                  {formatMoney(r.spent, r.currency)}
                </T>
                <T size={12} muted>
                  {" / "}
                  {formatMoney(r.monthlyAmount, r.currency)}
                </T>
              </T>
            </View>
            <ProgressBar value={Math.min(100, r.pct)} color={tone} height={6} />
            <T size={11} color={r.level === "ok" ? colors.mutedFg : tone} weight={r.level === "ok" ? "400" : "600"}>
              {left >= 0 ? `${Math.round(r.pct)}% · ${formatMoney(left, r.currency)} qoldi` : `${formatMoney(-left, r.currency)} oshib ketdi`}
            </T>
          </View>
        );
      })}

      <View style={{ marginHorizontal: -14, marginBottom: -14 }}>
        <ReportRow onPress={onReport} />
      </View>
    </Card>
  );
}

function ReportRow({ onPress }: { onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={() => (tap(), onPress())}
      style={({ pressed }) => [styles.report, { borderTopColor: colors.controlBorder, opacity: pressed ? 0.6 : 1 }]}
    >
      <Icon name="calendar-range" size={16} color={colors.activeInk} />
      <T size={13} weight="600" color={colors.activeInk} style={{ flex: 1 }}>
        Oylik hisobot
      </T>
      <Icon name="chevron-forward" size={15} color={colors.activeInk} />
    </Pressable>
  );
}

/** Set a monthly limit per category; an empty field means no limit. */
export function CategoryBudgetSheet({
  open,
  onClose,
  budgets,
  onSave,
}: {
  open: boolean;
  onClose: () => void;
  budgets: CategoryBudget[];
  onSave: (items: CategoryBudget[]) => Promise<void>;
}) {
  const { colors, currency: defaultCurrency } = useTheme();
  const [currency, setCurrency] = useState(defaultCurrency);
  const [values, setValues] = useState<Partial<Record<ExpenseCategory, number | null>>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setCurrency(budgets[0]?.currency ?? defaultCurrency);
    setValues(Object.fromEntries(budgets.map((b) => [b.category, b.monthlyAmount])));
    setSaving(false);
  }, [open, budgets, defaultCurrency]);

  const total = Object.values(values).reduce<number>((s, v) => s + (v ?? 0), 0);

  const submit = async () => {
    const items = CATEGORIES.flatMap((c) => {
      const v = values[c.value];
      return v && v > 0 ? [{ category: c.value, monthlyAmount: v, currency }] : [];
    });
    setSaving(true);
    try {
      await onSave(items);
      onClose();
    } catch {
      // toast shown by the screen
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      visible={open}
      title="Kategoriya limitlari"
      description="Har bir kategoriyaga oyiga qancha sarflashni belgilang. Bo'sh qoldirilganiga limit qo'yilmaydi."
      onClose={onClose}
      onSubmit={submit}
      saving={saving}
    >
      <View style={[styles.between, { marginBottom: 12 }]}>
        <T size={13} weight="600">
          Valyuta
        </T>
        <CurrencyToggle value={currency} onChange={setCurrency} />
      </View>
      <View style={{ gap: 8 }}>
        {CATEGORIES.map((c) => (
          <View key={c.value} style={[styles.row, { gap: 10 }]}>
            <View style={[styles.icon, { backgroundColor: c.color + "22" }]}>
              <Icon name={c.icon} size={17} color={c.color} />
            </View>
            <T size={14} weight="500" style={{ width: 104 }} numberOfLines={1}>
              {c.label}
            </T>
            <View style={{ flex: 1 }}>
              <NumberInput
                value={values[c.value] ?? null}
                onChange={(v) => setValues((m) => ({ ...m, [c.value]: v }))}
                decimal={currency === "$"}
                suffix={currency === "$" ? "$" : "so'm"}
                placeholder="Limitsiz"
              />
            </View>
          </View>
        ))}
      </View>
      <View style={[styles.between, styles.total, { backgroundColor: colors.secondary }]}>
        <T size={13} muted>
          Oylik jami
        </T>
        <T size={15} weight="800">
          {formatMoney(total, currency)}
        </T>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center" },
  between: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  empty: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14 },
  icon: { width: 36, height: 36, borderRadius: 6, alignItems: "center", justifyContent: "center" },
  dot: { width: 24, height: 24, borderRadius: 5, alignItems: "center", justifyContent: "center" },
  alert: { flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderRadius: 6, paddingHorizontal: 10, paddingVertical: 8 },
  report: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14, paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth },
  total: { marginTop: 14, borderRadius: 6, paddingHorizontal: 12, paddingVertical: 10 },
});
