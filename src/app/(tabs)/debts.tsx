import { Icon } from "../../ui/icon";
import { addMonths, differenceInCalendarDays, getDaysInMonth, parseISO } from "date-fns";
import { ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Linking, Pressable, StyleSheet, View } from "react-native";
import * as yup from "yup";
import { ApiError, errorMessage, isSessionExpiredError } from "../../lib/api";
import { dateKey, todayKey } from "../../lib/date";
import {
  addDebtPayment,
  createDebt,
  deleteDebt as deleteDebtApi,
  DebtSummary,
  fetchDebtPage,
  fetchDebtSummary,
  setDebtPaid,
  updateDebt,
} from "../../lib/debts";
import { useCreateItemHandler } from "../../lib/events";
import { dotDate, formatMoney, UZ_MONTHS_CAP } from "../../lib/format";
import { createLoan, deleteLoan as deleteLoanApi, fetchLoans, setLoanInstallmentPaid, updateLoan } from "../../lib/loans";
import { refreshMoneyReminders } from "../../lib/money-reminders";
import { Debt, DebtDirection, DebtPayment, Loan, LoanInstallment } from "../../lib/types";
import { useFormValidation } from "../../lib/use-form-validation";
import { ServerList, useServerList } from "../../lib/use-server-list";
import { amountSchema, todayOrLaterSchema } from "../../lib/validation";
import {
  Button,
  Card,
  CheckBox,
  confirmDelete,
  CurrencyPicker,
  CurrencyToggle,
  IconName,
  tap,
  DateField,
  EmptyState,
  Field,
  IconButton,
  Input,
  Loader,
  Notice,
  NumberInput,
  ProgressBar,
  SectionHeader,
  Segmented,
  Sheet,
  T,
} from "../../ui/components";
import { Screen } from "../../ui/screen";
import { useTheme } from "../../ui/theme";
import * as Contacts from "expo-contacts";
import { toast } from "../../ui/toast";

function showDebtError(error: unknown, fallback: string) {
  if (isSessionExpiredError(error)) return;
  if (error instanceof ApiError) {
    if (error.code === "PAST_DATE_NOT_ALLOWED") return toast.error("O'tgan sana muddat sifatida kiritilmaydi");
    if (error.code === "DEBT_AMOUNT_TOO_SMALL") return toast.error("Qarz summasi to'langan miqdordan kichik bo'lmasligi kerak");
    if (error.code === "PAYMENT_TOO_LARGE") return toast.error("To'lov qoldiq qarzdan oshib ketmasligi kerak");
  }
  toast.error(errorMessage(error, fallback));
}

const compareDebts = (a: Debt, b: Debt) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id);
const onDebtLoadError = (e: unknown) => showDebtError(e, "Qarzlarni yuklab bo'lmadi");
const fetchers = {
  borrowed: {
    unpaid: (o: number, l: number) => fetchDebtPage("borrowed", false, o, l),
    paid: (o: number, l: number) => fetchDebtPage("borrowed", true, o, l),
  },
  lent: {
    unpaid: (o: number, l: number) => fetchDebtPage("lent", false, o, l),
    paid: (o: number, l: number) => fetchDebtPage("lent", true, o, l),
  },
};

function toCurrencyMap(rows: DebtSummary["borrowed"]["remaining"] | undefined) {
  const map = new Map<string, number>();
  rows?.forEach((r) => r.amount > 0 && map.set(r.currency, r.amount));
  return map;
}

function formatMap(map: Map<string, number>, sign = "") {
  if (map.size === 0) return "0";
  return Array.from(map.entries())
    .map(([cur, v]) => formatMoney(v, cur, sign))
    .join(" • ");
}

type DebtPayload = Omit<Debt, "id" | "createdAt" | "isPaid" | "payments"> & { id?: string };
type LoanPayload = Omit<Loan, "id" | "createdAt" | "installments"> & { id?: string };

export default function DebtsScreen() {
  const { colors } = useTheme();
  const [section, setSection] = useState<"debts" | "loans">("debts");

  // ===== Debts =====
  const [summary, setSummary] = useState<DebtSummary | null>(null);
  const [tab, setTab] = useState<DebtDirection>("borrowed");
  const [paidOpen, setPaidOpen] = useState<Record<DebtDirection, boolean>>({ borrowed: false, lent: false });
  const [debtOpen, setDebtOpen] = useState(false);
  const [editingDebt, setEditingDebt] = useState<Debt | null>(null);
  const [initialDirection, setInitialDirection] = useState<DebtDirection>("borrowed");
  const [paying, setPaying] = useState<Debt | null>(null);

  const lists = {
    borrowed: {
      unpaid: useServerList({ fetchPage: fetchers.borrowed.unpaid, compare: compareDebts, onError: onDebtLoadError }),
      paid: useServerList({ fetchPage: fetchers.borrowed.paid, compare: compareDebts, onError: onDebtLoadError, enabled: paidOpen.borrowed }),
    },
    lent: {
      unpaid: useServerList({ fetchPage: fetchers.lent.unpaid, compare: compareDebts, onError: onDebtLoadError }),
      paid: useServerList({ fetchPage: fetchers.lent.paid, compare: compareDebts, onError: onDebtLoadError, enabled: paidOpen.lent }),
    },
  };
  const all = [lists.borrowed.unpaid, lists.borrowed.paid, lists.lent.unpaid, lists.lent.paid];
  const listFor = (d: Debt) => lists[d.direction][d.isPaid ? "paid" : "unpaid"];
  const loadingDebts = !summary || lists.borrowed.unpaid.loading || lists.lent.unpaid.loading;

  const refreshSummary = useCallback(async () => {
    try {
      setSummary(await fetchDebtSummary());
    } catch (error) {
      showDebtError(error, "Qarzlarni yuklab bo'lmadi");
    }
  }, []);

  useEffect(() => {
    void refreshSummary();
  }, [refreshSummary]);

  // Puts a saved debt in its list and shows that list: Qarzlar, the debt's side
  // (borrowed / lent) and, for a paid one, the opened paid group.
  const place = (d: Debt) => {
    all.forEach((l) => l.remove(d.id));
    listFor(d).insert(d);
    setSection("debts");
    setTab(d.direction);
    if (d.isPaid) setPaidOpen((p) => ({ ...p, [d.direction]: true }));
  };

  const borrowedTotals = useMemo(() => toCurrencyMap(summary?.borrowed.remaining), [summary]);
  const lentTotals = useMemo(() => toCurrencyMap(summary?.lent.remaining), [summary]);

  const openNewDebt = (direction: DebtDirection) => {
    setEditingDebt(null);
    setInitialDirection(direction);
    setDebtOpen(true);
  };

  const saveDebt = async (data: DebtPayload) => {
    try {
      place(data.id ? await updateDebt(data.id, data) : await createDebt(data));
      void refreshSummary();
      void refreshMoneyReminders({ ask: !!data.dueDate });
      toast.success(data.id ? "Qarz yangilandi" : "Qarz qo'shildi");
    } catch (error) {
      showDebtError(error, data.id ? "Qarzni yangilab bo'lmadi" : "Qarzni qo'shib bo'lmadi");
      throw error;
    }
  };

  const removeDebt = async (d: Debt) => {
    const l = listFor(d);
    const saved = l.snapshot();
    l.remove(d.id);
    try {
      await deleteDebtApi(d.id);
      void refreshSummary();
      void refreshMoneyReminders();
      toast.success("Qarz o'chirildi");
    } catch (error) {
      l.restore(saved);
      showDebtError(error, "Qarzni o'chirib bo'lmadi");
    }
  };

  const togglePaid = async (d: Debt) => {
    const next = !d.isPaid;
    const from = listFor(d);
    const to = lists[d.direction][next ? "paid" : "unpaid"];
    const sf = from.snapshot();
    const st = to.snapshot();
    from.remove(d.id);
    to.insert({ ...d, isPaid: next });
    try {
      to.update(await setDebtPaid(d.id, next));
      void refreshSummary();
      void refreshMoneyReminders();
    } catch (error) {
      from.restore(sf);
      to.restore(st);
      showDebtError(error, "Qarz holatini saqlab bo'lmadi");
    }
  };

  const addPayment = async (id: string, payment: Omit<DebtPayment, "id">) => {
    try {
      const result = await addDebtPayment(id, payment);
      place(result.debt);
      void refreshSummary();
      void refreshMoneyReminders();
      toast.success("To'lov qo'shildi");
    } catch (error) {
      showDebtError(error, "To'lovni qo'shib bo'lmadi");
      throw error;
    }
  };

  // ===== Loans =====
  const [loans, setLoans] = useState<Loan[]>([]);
  const [loadingLoans, setLoadingLoans] = useState(true);
  const [loanOpen, setLoanOpen] = useState(false);
  const [editingLoan, setEditingLoan] = useState<Loan | null>(null);

  const loadLoans = useCallback(async () => {
    try {
      setLoans(await fetchLoans());
    } catch (error) {
      showDebtError(error, "Kreditlarni yuklab bo'lmadi");
    } finally {
      setLoadingLoans(false);
    }
  }, []);

  useEffect(() => {
    void loadLoans();
  }, [loadLoans]);

  const dueSoonCount = useMemo(
    () =>
      loans.filter((l) => {
        const next = l.installments.find((i) => !i.paid);
        return next && differenceInCalendarDays(parseISO(next.dueDate), new Date()) <= 1;
      }).length,
    [loans],
  );

  const loansRemaining = useMemo(() => {
    const map = new Map<string, number>();
    loans.forEach((l) => {
      const r = l.installments.filter((i) => !i.paid).length * l.monthlyPayment;
      if (r > 0) map.set(l.currency, (map.get(l.currency) ?? 0) + r);
    });
    return map;
  }, [loans]);

  const saveLoan = async (data: LoanPayload) => {
    try {
      if (data.id) {
        const updated = await updateLoan(data.id, data);
        setLoans((arr) => arr.map((l) => (l.id === updated.id ? updated : l)));
        setSection("loans");
        toast.success("Kredit yangilandi");
        void refreshMoneyReminders({ ask: true });
      } else {
        const created = await createLoan(data);
        setLoans((arr) => [created, ...arr]);
        setSection("loans");
        toast.success("Kredit qo'shildi");
        void refreshMoneyReminders({ ask: true });
      }
    } catch (error) {
      showDebtError(error, data.id ? "Kreditni yangilab bo'lmadi" : "Kreditni qo'shib bo'lmadi");
      throw error;
    }
  };

  const removeLoan = async (id: string) => {
    const previous = loans;
    setLoans((arr) => arr.filter((l) => l.id !== id));
    try {
      await deleteLoanApi(id);
      void refreshMoneyReminders();
      toast.success("Kredit o'chirildi");
    } catch (error) {
      setLoans(previous);
      showDebtError(error, "Kreditni o'chirib bo'lmadi");
    }
  };

  const toggleInstallment = async (loanId: string, instId: string) => {
    const loan = loans.find((l) => l.id === loanId);
    const inst = loan?.installments.find((i) => i.id === instId);
    if (!loan || !inst) return;
    const nextPaid = !inst.paid;
    const paidDate = nextPaid ? todayKey() : undefined;
    const previous = loans;
    const patch = (fn: (i: LoanInstallment) => LoanInstallment) =>
      setLoans((arr) => arr.map((l) => (l.id !== loanId ? l : { ...l, installments: l.installments.map((i) => (i.id === instId ? fn(i) : i)) })));
    patch((i) => ({ ...i, paid: nextPaid, paidDate }));
    try {
      const updated = await setLoanInstallmentPaid(loanId, instId, nextPaid, paidDate);
      patch(() => updated);
      void refreshMoneyReminders();
    } catch (error) {
      setLoans(previous);
      showDebtError(error, "Kredit to'lov holatini saqlab bo'lmadi");
    }
  };

  useCreateItemHandler(() => {
    if (section === "debts") openNewDebt(tab);
    else {
      setEditingLoan(null);
      setLoanOpen(true);
    }
  });

  const activeLoans = loans.filter((l) => l.installments.some((i) => !i.paid));
  const finishedLoans = loans.filter((l) => l.installments.every((i) => i.paid));
  const side = summary?.[tab];
  const unpaid = lists[tab].unpaid;
  const paid = lists[tab].paid;

  const onEnd = () => {
    if (section !== "debts") return;
    if (unpaid.hasMore) void unpaid.loadMore();
    else if (paidOpen[tab]) void paid.loadMore();
  };

  return (
    <Screen
      onRefresh={() =>
        section === "debts" ? Promise.all([refreshSummary(), ...all.map((l) => l.reload())]) : loadLoans()
      }
      onEndReached={onEnd}
    >
      <Segmented
        value={section}
        onChange={setSection}
        options={[
          { value: "debts", label: "Qarzlar", icon: "cash-outline" },
          { value: "loans", label: "Kreditlar", icon: "business-outline", badge: dueSoonCount || undefined },
        ]}
      />

      {section === "debts" ? (
        loadingDebts ? (
          <Loader />
        ) : (
          <>
            <View style={{ gap: 8 }}>
              <SummaryRow label="Mening qarzim" text={formatMap(borrowedTotals)} icon="arrow-up" color={colors.destructive} bg={colors.destructiveSoft} />
              <SummaryRow label="Menga qaytariladi" text={formatMap(lentTotals)} icon="arrow-down" color={colors.success} bg={colors.successSoft} />
              <NetRow borrowed={borrowedTotals} lent={lentTotals} />
            </View>

            {summary!.total === 0 ? (
              <EmptyState
                icon="people-outline"
                title="Qarzlar yo'q"
                description="Kimdan qarz olganingizni yoki kimga qarz berganingizni kiriting."
                action={
                  <View style={[styles.row, { gap: 8 }]}>
                    <Button title="Men oldim" variant="outline" icon="add" onPress={() => openNewDebt("borrowed")} />
                    <Button title="Men berdim" icon="add" onPress={() => openNewDebt("lent")} />
                  </View>
                }
              />
            ) : (
              <View style={{ gap: 8 }}>
                <Segmented
                  value={tab}
                  onChange={setTab}
                  options={[
                    { value: "borrowed", label: "Men oldim", icon: "arrow-up", badge: summary!.borrowed.unpaidCount },
                    { value: "lent", label: "Men berdim", icon: "arrow-down", badge: summary!.lent.unpaidCount },
                  ]}
                />
                {unpaid.items.length === 0 ? (
                  <Notice>{tab === "borrowed" ? "To'lanmagan qarzingiz yo'q." : "Sizga qaytarilishi kerak bo'lgan qarz yo'q."}</Notice>
                ) : (
                  unpaid.items.map((d) => (
                    <DebtCard
                      key={d.id}
                      debt={d}
                      onTogglePaid={() => togglePaid(d)}
                      onPay={() => setPaying(d)}
                      onEdit={() => {
                        setEditingDebt(d);
                        setDebtOpen(true);
                      }}
                      onDelete={() => confirmDelete("Bu qarzni o'chirishni xohlaysizmi?", `"${d.person}" bilan bog'liq qarz butunlay o'chiriladi.`, () => removeDebt(d))}
                    />
                  ))
                )}
                {unpaid.loadingMore && <ActivityIndicator color={colors.mutedFg} />}

                {(side?.paidCount ?? 0) > 0 && (
                  <PaidSection
                    list={paid}
                    count={side!.paidCount}
                    open={paidOpen[tab]}
                    onToggle={() => setPaidOpen((p) => ({ ...p, [tab]: !p[tab] }))}
                    render={(d) => (
                      <DebtCard
                        key={d.id}
                        debt={d}
                        onTogglePaid={() => togglePaid(d)}
                        onPay={() => undefined}
                        onEdit={() => {
                          setEditingDebt(d);
                          setDebtOpen(true);
                        }}
                        onDelete={() => confirmDelete("Bu qarzni o'chirishni xohlaysizmi?", `"${d.person}" bilan bog'liq qarz butunlay o'chiriladi.`, () => removeDebt(d))}
                      />
                    )}
                  />
                )}
              </View>
            )}
          </>
        )
      ) : loadingLoans ? (
        <Loader />
      ) : (
        <>
          <SummaryRow label="Kreditlar bo'yicha qolgan to'lov" text={formatMap(loansRemaining)} icon="business" color={colors.foreground} bg={colors.primarySoft} />
          {loans.length === 0 ? (
            <EmptyState
              icon="business-outline"
              title="Kreditlar yo'q"
              description="Bank krediti yoki muddatli to'lovni qo'shing: har oyning to'lov kuni eslatib turiladi."
              action={
                <Button
                  title="Kredit qo'shish"
                  icon="add"
                  onPress={() => {
                    setEditingLoan(null);
                    setLoanOpen(true);
                  }}
                />
              }
            />
          ) : (
            <View style={{ gap: 8 }}>
              {activeLoans.length > 0 && <SectionHeader title={`Faol (${activeLoans.length})`} />}
              {activeLoans.map((l) => (
                <LoanCard
                  key={l.id}
                  loan={l}
                  onToggle={(id) => toggleInstallment(l.id, id)}
                  onEdit={() => {
                    setEditingLoan(l);
                    setLoanOpen(true);
                  }}
                  onDelete={() => confirmDelete("Kreditni o'chirishni xohlaysizmi?", `"${l.title}" kredit va barcha to'lov tarixi o'chiriladi.`, () => removeLoan(l.id))}
                />
              ))}
              {finishedLoans.length > 0 && (
                <View style={{ marginTop: 8, gap: 8 }}>
                  <SectionHeader title={`Yopilgan (${finishedLoans.length})`} />
                  {finishedLoans.map((l) => (
                    <LoanCard
                      key={l.id}
                      loan={l}
                      onToggle={(id) => toggleInstallment(l.id, id)}
                      onEdit={() => {
                        setEditingLoan(l);
                        setLoanOpen(true);
                      }}
                      onDelete={() => confirmDelete("Kreditni o'chirishni xohlaysizmi?", `"${l.title}" kredit va barcha to'lov tarixi o'chiriladi.`, () => removeLoan(l.id))}
                    />
                  ))}
                </View>
              )}
            </View>
          )}
        </>
      )}

      <DebtSheet open={debtOpen} onClose={() => setDebtOpen(false)} debt={editingDebt} initialDirection={initialDirection} onSave={saveDebt} />
      <PaymentSheet debt={paying} onClose={() => setPaying(null)} onSave={addPayment} />
      <LoanSheet open={loanOpen} onClose={() => setLoanOpen(false)} loan={editingLoan} onSave={saveLoan} />
    </Screen>
  );
}

function SummaryRow({ label, text, icon, color, bg }: { label: string; text: string; icon: "arrow-up" | "arrow-down" | "scale-outline" | "business"; color: string; bg: string }) {
  return (
    <Card style={[styles.row, { gap: 12 }]}>
      <View style={[styles.icon, { backgroundColor: bg }]}>
        <Icon name={icon} size={18} color={color} />
      </View>
      <View style={{ flex: 1 }}>
        <T size={11} muted>
          {label}
        </T>
        <T size={16} weight="800" color={color}>
          {text}
        </T>
      </View>
    </Card>
  );
}

function NetRow({ borrowed, lent }: { borrowed: Map<string, number>; lent: Map<string, number> }) {
  const { colors } = useTheme();
  const net = new Map<string, number>();
  new Set([...borrowed.keys(), ...lent.keys()]).forEach((c) => net.set(c, (lent.get(c) ?? 0) - (borrowed.get(c) ?? 0)));
  const values = Array.from(net.values());
  const positive = values.every((v) => v >= 0);
  const negative = values.every((v) => v <= 0);
  const color = positive ? colors.success : negative ? colors.destructive : colors.foreground;
  const bg = positive ? colors.successSoft : negative ? colors.destructiveSoft : colors.muted;
  const text =
    net.size === 0
      ? "0"
      : Array.from(net.entries())
          .map(([c, v]) => formatMoney(Math.abs(v), c, v > 0 ? "+" : v < 0 ? "-" : ""))
          .join(" • ");
  return <SummaryRow label="Saldo" text={text} icon="scale-outline" color={color} bg={bg} />;
}

function PaidSection({
  list,
  count,
  open,
  onToggle,
  render,
}: {
  list: ServerList<Debt>;
  count: number;
  open: boolean;
  onToggle: () => void;
  render: (d: Debt) => React.ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <View style={{ gap: 8, marginTop: 6 }}>
      <Pressable onPress={onToggle} style={[styles.row, { gap: 6, paddingVertical: 6 }]}>
        <Icon name={open ? "chevron-down" : "chevron-forward"} size={16} color={colors.mutedFg} />
        <T size={13} weight="600" muted>
          To'langanlar ({count})
        </T>
      </Pressable>
      {open && (list.loading ? <ActivityIndicator color={colors.mutedFg} /> : list.items.map(render))}
      {open && list.loadingMore && <ActivityIndicator color={colors.mutedFg} />}
    </View>
  );
}

function DebtCard({
  debt,
  onTogglePaid,
  onPay,
  onEdit,
  onDelete,
}: {
  debt: Debt;
  onTogglePaid: () => void;
  onPay: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const { colors } = useTheme();
  const [history, setHistory] = useState(false);
  const isBorrowed = debt.direction === "borrowed";
  const isOverdue = !debt.isPaid && !!debt.dueDate && debt.dueDate < todayKey();
  const payments = debt.payments ?? [];
  const paidSum = payments.reduce((s, p) => s + p.amount, 0);
  const remaining = Math.max(0, debt.amount - paidSum);
  const progress = debt.amount > 0 ? Math.min(100, (paidSum / debt.amount) * 100) : 0;
  const tone = isBorrowed ? colors.destructive : colors.success;
  const fmt = (v: number) => formatMoney(v, debt.currency);

  return (
    <Card style={[debt.isPaid && { opacity: 0.6 }, isOverdue && { borderColor: colors.destructive + "66", borderWidth: 1 }]}>
      <View style={[styles.row, { gap: 10 }]}>
        <CheckBox checked={debt.isPaid} onPress={onTogglePaid} color={colors.success} />
        <Pressable onPress={onEdit} style={{ flex: 1 }}>
          <View style={[styles.row, { gap: 4 }]}>
            <Icon name={isBorrowed ? "arrow-up" : "arrow-down"} size={13} color={tone} />
            <T size={15} weight="600" numberOfLines={1} style={{ flex: 1 }}>
              {debt.person}
            </T>
          </View>
          {!!debt.phone && (
            <Pressable
              onPress={() => void Linking.openURL(`tel:${debt.phone!.replace(/[^+\d]/g, "")}`)}
              hitSlop={6}
              style={[styles.row, { gap: 4, marginTop: 2, alignSelf: "flex-start" }]}
            >
              <Icon name="call" size={11} color={colors.primary} />
              <T size={12} color={colors.primary}>
                {debt.phone}
              </T>
            </Pressable>
          )}
          <View style={[styles.row, { gap: 8, flexWrap: "wrap", marginTop: 2 }]}>
            <T size={15} weight="800" color={debt.isPaid ? colors.mutedFg : tone} style={debt.isPaid ? { textDecorationLine: "line-through" } : undefined}>
              {fmt(payments.length && !debt.isPaid ? remaining : debt.amount)}
            </T>
            {payments.length > 0 && !debt.isPaid && (
              <T size={11} muted style={{ textDecorationLine: "line-through" }}>
                {fmt(debt.amount)}
              </T>
            )}
            {!!debt.dueDate && (
              <T size={11} weight={isOverdue ? "700" : "400"} color={isOverdue ? colors.destructive : colors.mutedFg}>
                {dotDate(debt.dueDate)}
                {isOverdue ? " · Muddati o'tdi!" : ""}
              </T>
            )}
          </View>
          {!!debt.note && (
            <T size={11} muted numberOfLines={1} style={{ marginTop: 2 }}>
              {debt.note}
            </T>
          )}
        </Pressable>
        {!debt.isPaid && <IconButton icon="cash-outline" onPress={onPay} color={colors.foreground} />}
        <IconButton icon="trash-outline" onPress={onDelete} />
      </View>
      {payments.length > 0 && (
        <View style={{ marginLeft: 42, marginTop: 8, gap: 6 }}>
          <ProgressBar value={progress} color={tone} height={5} />
          <Pressable onPress={() => setHistory((v) => !v)} style={[styles.row, { justifyContent: "space-between" }]}>
            <View style={[styles.row, { gap: 4 }]}>
              <Icon name={history ? "chevron-up" : "chevron-down"} size={12} color={colors.mutedFg} />
              <T size={11} muted>
                {payments.length} ta to'lov · {fmt(paidSum)} to'landi
              </T>
            </View>
            <T size={10} muted>
              {Math.round(progress)}%
            </T>
          </Pressable>
          {history &&
            payments.map((p) => (
              <View key={p.id} style={[styles.row, { justifyContent: "space-between" }]}>
                <T size={11} muted numberOfLines={1} style={{ flex: 1 }}>
                  {dotDate(p.date)}
                  {p.note ? ` · ${p.note}` : ""}
                </T>
                <T size={11} weight="700" color={tone}>
                  -{fmt(p.amount)}
                </T>
              </View>
            ))}
        </View>
      )}
    </Card>
  );
}

function LoanCard({ loan, onToggle, onEdit, onDelete }: { loan: Loan; onToggle: (id: string) => void; onEdit: () => void; onDelete: () => void }) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const fmt = (v: number) => formatMoney(v, loan.currency);
  const installments = loan.installments ?? [];
  const paidCount = installments.filter((i) => i.paid).length;
  const total = loan.totalMonths * loan.monthlyPayment;
  const remaining = Math.max(0, total - paidCount * loan.monthlyPayment);
  const progress = loan.totalMonths > 0 ? (paidCount / loan.totalMonths) * 100 : 0;
  const fullyPaid = paidCount >= loan.totalMonths;
  const nextIndex = installments.findIndex((i) => !i.paid);
  const next = nextIndex >= 0 ? installments[nextIndex] : undefined;
  const daysLeft = next ? differenceInCalendarDays(parseISO(next.dueDate), new Date()) : null;
  const dueSoon = daysLeft !== null && daysLeft >= 0 && daysLeft <= 1;
  const overdue = daysLeft !== null && daysLeft < 0;
  // A small dot on the loan's icon flags it, in place of a coloured card border.
  const flag = fullyPaid ? null : overdue ? colors.destructive : dueSoon ? colors.warning : null;

  // A long schedule opens around the next payment: one month back, a few ahead.
  const WINDOW = 5;
  const start = Math.max(0, Math.min((nextIndex < 0 ? installments.length : nextIndex) - 1, installments.length - WINDOW));
  const shown = showAll || installments.length <= WINDOW + 1 ? installments : installments.slice(start, start + WINDOW);

  return (
    <Card style={fullyPaid && { opacity: 0.6 }}>
      <View style={[styles.row, { gap: 10 }]}>
        <View>
          <View style={[styles.icon, { backgroundColor: colors.primarySoft }]}>
            <Icon name="business-outline" size={17} color={colors.foreground} />
          </View>
          {flag && <View style={[styles.flagDot, { backgroundColor: flag, borderColor: colors.canvas }]} />}
        </View>
        <Pressable onPress={onEdit} style={{ flex: 1 }}>
          <T size={15} weight="600" numberOfLines={1}>
            {loan.title}
          </T>
          <T size={11} muted numberOfLines={1}>
            {fmt(loan.monthlyPayment)} × {loan.totalMonths} oy · har oyning {loan.paymentDay}-kuni
          </T>
        </Pressable>
        <IconButton icon="trash-outline" onPress={onDelete} />
      </View>

      <Pressable onPress={onEdit} style={{ marginTop: 10, gap: 6 }}>
        <View style={[styles.row, { gap: 6, flexWrap: "wrap" }]}>
          <T size={17} weight="800" style={fullyPaid ? { textDecorationLine: "line-through", color: colors.mutedFg } : undefined}>
            {fmt(remaining)}
          </T>
          <T size={11} muted>
            / {fmt(total)} qoldi
          </T>
        </View>
        <ProgressBar value={progress} color={colors.success} height={5} />
        {!fullyPaid && next && (
          <View style={[styles.row, { gap: 6 }]}>
            <View style={[styles.statusDot, { backgroundColor: flag ?? colors.mutedFg }]} />
            <T size={12} color={flag ?? colors.mutedFg} weight={flag ? "600" : "400"}>
              {overdue
                ? `To'lov ${Math.abs(daysLeft!)} kun kechikdi · ${dotDate(next.dueDate)}`
                : dueSoon
                  ? daysLeft === 0
                    ? "Bugun to'lov kuni"
                    : `Ertaga to'lov · ${dotDate(next.dueDate)}`
                  : `Keyingi to'lov: ${dotDate(next.dueDate)}`}
            </T>
          </View>
        )}
      </Pressable>

      {/* The schedule toggle: a full-width row, easy to hit. */}
      <Pressable
        onPress={() => (tap(), setOpen((v) => !v))}
        style={({ pressed }) => [styles.scheduleToggle, { borderTopColor: colors.border }, pressed && { opacity: 0.6 }]}
      >
        <Icon name="calendar-number" size={15} color={colors.primary} />
        <T size={13} weight="600" style={{ flex: 1 }}>
          To'lov jadvali
        </T>
        <T size={12} muted>
          {paidCount}/{loan.totalMonths} oy
        </T>
        <Icon name={open ? "chevron-up" : "chevron-down"} size={16} color={colors.mutedFg} />
      </Pressable>

      {open && (
        <View style={{ gap: 6 }}>
          {shown.map((inst) => {
            const d = parseISO(inst.dueDate);
            const dl = differenceInCalendarDays(d, new Date());
            const isNext = inst.id === next?.id;
            const over = !inst.paid && dl < 0;
            const soon = !inst.paid && dl >= 0 && dl <= 1;
            const status = inst.paid
              ? { text: "To'landi", color: colors.success, bg: colors.successSoft }
              : over
                ? { text: "Kechikdi", color: colors.destructive, bg: colors.destructiveSoft }
                : soon
                  ? { text: dl === 0 ? "Bugun" : "Ertaga", color: colors.warning, bg: colors.warningSoft }
                  : isNext
                    ? { text: "Navbatdagi", color: colors.primary, bg: colors.primarySoft }
                    : null;
            return (
              <Pressable
                key={inst.id}
                onPress={() => onToggle(inst.id)}
                style={({ pressed }) => [
                  styles.installment,
                  {
                    borderColor: isNext ? colors.primary + "55" : colors.border,
                    backgroundColor: isNext ? colors.primarySoft : colors.secondary,
                  },
                  pressed && { opacity: 0.7 },
                ]}
              >
                <CheckBox checked={inst.paid} onPress={() => onToggle(inst.id)} color={colors.success} outline />
                <View style={{ flex: 1 }}>
                  <T size={13} weight="600" color={inst.paid ? colors.mutedFg : undefined}>
                    {UZ_MONTHS_CAP[d.getMonth()]} {d.getFullYear()}
                  </T>
                  <T size={11} muted>
                    {inst.index}-oy · {dotDate(inst.dueDate)}
                  </T>
                </View>
                <View style={{ alignItems: "flex-end", gap: 3 }}>
                  <T size={13} weight="700" color={inst.paid ? colors.mutedFg : undefined} style={inst.paid && { textDecorationLine: "line-through" }}>
                    {fmt(loan.monthlyPayment)}
                  </T>
                  {status && (
                    <View style={[styles.statusTag, { backgroundColor: status.bg }]}>
                      <T size={10} weight="700" color={status.color}>
                        {status.text}
                      </T>
                    </View>
                  )}
                </View>
              </Pressable>
            );
          })}
          {installments.length > WINDOW + 1 && (
            <Pressable onPress={() => (tap(), setShowAll((v) => !v))} style={({ pressed }) => [styles.showAll, pressed && { opacity: 0.6 }]}>
              <T size={12} weight="600" color={colors.primary}>
                {showAll ? "Qisqartirish" : `Barcha ${installments.length} oyni ko'rsatish`}
              </T>
            </Pressable>
          )}
        </View>
      )}
    </Card>
  );
}

function DebtSheet({
  open,
  onClose,
  debt,
  initialDirection,
  onSave,
}: {
  open: boolean;
  onClose: () => void;
  debt: Debt | null;
  initialDirection: DebtDirection;
  onSave: (d: DebtPayload) => Promise<void>;
}) {
  const { currency: defaultCurrency } = useTheme();
  const [direction, setDirection] = useState<DebtDirection>("borrowed");
  const [person, setPerson] = useState("");
  const [phone, setPhone] = useState("");
  const [amount, setAmount] = useState<number | null>(null);
  const [currency, setCurrency] = useState(defaultCurrency);
  const [dueDate, setDueDate] = useState<string | undefined>();
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const { colors } = useTheme();

  // Fills the name (and the first phone number) from a contact chosen in the
  // system contact picker.
  const pickContact = async () => {
    try {
      const { granted } = await Contacts.requestPermissionsAsync();
      if (!granted) {
        toast.error("Kontaktlarga ruxsat berilmagan. Sozlamalardan ruxsat bering");
        return;
      }
      const contact = await Contacts.Contact.presentPicker();
      if (!contact) return;
      const [name, phones] = await Promise.all([contact.getFullName(), contact.getPhones()]);
      if (name.trim()) setPerson(name.trim().slice(0, 160));
      const number = phones.find((p) => p.number)?.number;
      setPhone(number ? number.replace(/[^+\d\s()-]/g, "").slice(0, 32) : "");
    } catch {
      toast.error("Kontaktni olib bo'lmadi");
    }
  };

  const schema = useMemo(() => {
    const paid = (debt?.payments ?? []).reduce((s, p) => s + p.amount, 0);
    return yup.object({
      person: yup.string().trim().required("Ismini kiriting").max(180, "Ism juda uzun"),
      amount: amountSchema.min(paid, `To'langan ${paid.toLocaleString()} dan kam bo'lmasin`),
      dueDate: todayOrLaterSchema("O'tgan sanani tanlab bo'lmaydi", debt?.dueDate),
      note: yup.string().max(1000, "Izoh juda uzun"),
      phone: yup
        .string()
        .trim()
        .max(32, "Raqam juda uzun")
        .matches(/^[+\d\s()-]*$/, "Faqat raqam, bo'sh joy va + - ( ) belgilari"),
    });
  }, [debt]);
  const { errors, validate, reset } = useFormValidation(schema, { person, amount, dueDate, note, phone });

  useEffect(() => {
    if (open) {
      setDirection(debt?.direction ?? initialDirection);
      setPerson(debt?.person ?? "");
      setPhone(debt?.phone ?? "");
      setAmount(debt?.amount ?? null);
      setCurrency(debt?.currency ?? defaultCurrency);
      setDueDate(debt?.dueDate);
      setNote(debt?.note ?? "");
      setSaving(false);
      reset();
    }
  }, [open, debt, initialDirection, defaultCurrency, reset]);

  const submit = async () => {
    if (!validate() || amount === null) return;
    setSaving(true);
    try {
      await onSave({ id: debt?.id, direction, person: person.trim(), phone: phone.trim() || undefined, amount, currency, dueDate, note: note.trim() || undefined });
      onClose();
    } catch {
      // keep open
    } finally {
      setSaving(false);
    }
  };

  const isUsd = currency === "$";
  const borrowed = direction === "borrowed";

  // One plain sentence of what is being saved, so the direction is never in doubt.
  const who = person.trim();
  const summaryText =
    who && amount && amount > 0
      ? borrowed
        ? `${who} sizga ${formatMoney(amount, currency)} berdi. Siz qaytarasiz${dueDate ? ` · ${dotDate(dueDate)} gacha` : ""}.`
        : `Siz ${who}ga ${formatMoney(amount, currency)} berdingiz. Sizga qaytariladi${dueDate ? ` · ${dotDate(dueDate)} gacha` : ""}.`
      : null;

  return (
    <Sheet visible={open} title={debt ? "Qarzni tahrirlash" : "Yangi qarz"} onClose={onClose} onSubmit={submit} submitLabel={debt ? "Saqlash" : "Qarzni qo'shish"} saving={saving}>
      <FormSection title="Qarz turi">
        <View style={{ flexDirection: "row", gap: 8 }}>
          <DirectionOption
            active={borrowed}
            onPress={() => setDirection("borrowed")}
            icon="arrow-down-left"
            title="Men oldim"
            hint="Qaytarishim kerak"
            tone={colors.destructive}
            soft={colors.destructiveSoft}
          />
          <DirectionOption
            active={!borrowed}
            onPress={() => setDirection("lent")}
            icon="arrow-up-right"
            title="Men berdim"
            hint="Menga qaytariladi"
            tone={colors.success}
            soft={colors.successSoft}
          />
        </View>
      </FormSection>

      <FormSection title={borrowed ? "Kimdan oldingiz?" : "Kimga berdingiz?"}>
        <Field label="Ism" required error={errors.person} style={{ marginBottom: 10 }}>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Input
                value={person}
                onChangeText={setPerson}
                placeholder="mas. Jasur aka"
                error={!!errors.person}
                left={<Icon name="person" size={16} color={colors.mutedFg} />}
              />
            </View>
            <Pressable
              onPress={() => void pickContact()}
              accessibilityLabel="Kontaktlardan tanlash"
              style={({ pressed }) => [
                styles.contactBtn,
                { borderColor: colors.primary, backgroundColor: colors.primarySoft, opacity: pressed ? 0.7 : 1 },
              ]}
            >
              <Icon name="people-outline" size={16} color={colors.primary} />
              <T size={10} weight="600" color={colors.primary}>
                Kontakt
              </T>
            </Pressable>
          </View>
        </Field>
        <Field label="Telefon raqami (ixtiyoriy)" error={errors.phone} style={{ marginBottom: 0 }}>
          <Input
            value={phone}
            onChangeText={setPhone}
            placeholder="+998 90 123 45 67"
            keyboardType="phone-pad"
            textContentType="telephoneNumber"
            error={!!errors.phone}
            left={<Icon name="call" size={16} color={colors.mutedFg} />}
          />
        </Field>
      </FormSection>

      <FormSection title="Miqdor">
        <CurrencyPicker value={currency} onChange={setCurrency} />
        <Field label="Summa" required error={errors.amount} style={{ marginTop: 10, marginBottom: 0 }}>
          <NumberInput value={amount} onChange={setAmount} decimal={isUsd} suffix={isUsd ? "$" : "so'm"} error={!!errors.amount} />
        </Field>
      </FormSection>

      <FormSection title="Qo'shimcha">
        <Field label="Qaytarish muddati" error={errors.dueDate} style={{ marginBottom: 10 }}>
          <DateField value={dueDate} onChange={setDueDate} optional minimumDate={new Date()} error={!!errors.dueDate} />
        </Field>
        <Field label="Izoh" error={errors.note} style={{ marginBottom: 0 }}>
          <Input value={note} onChangeText={setNote} placeholder="mas. Do'kon uchun" error={!!errors.note} />
        </Field>
      </FormSection>

      {summaryText && (
        <View style={[styles.summaryNote, { backgroundColor: borrowed ? colors.destructiveSoft : colors.successSoft }]}>
          <Icon name={borrowed ? "arrow-down-left" : "arrow-up-right"} size={16} color={borrowed ? colors.destructive : colors.success} />
          <T size={13} style={{ flex: 1, lineHeight: 19 }}>
            {summaryText}
          </T>
        </View>
      )}
    </Sheet>
  );
}

/** A titled group of fields on a form page. */
function FormSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ marginBottom: 12 }}>
      <T size={11} weight="700" muted style={{ textTransform: "uppercase", letterSpacing: 0.6, marginBottom: 6 }}>
        {title}
      </T>
      <Card style={{ padding: 12 }}>{children}</Card>
    </View>
  );
}

function DirectionOption({
  active,
  onPress,
  icon,
  title,
  hint,
  tone,
  soft,
}: {
  active: boolean;
  onPress: () => void;
  icon: IconName;
  title: string;
  hint: string;
  tone: string;
  soft: string;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected: active }}
      onPress={() => (tap(), onPress())}
      style={({ pressed }) => [
        styles.directionOption,
        { borderColor: active ? tone : colors.controlBorder, backgroundColor: active ? soft : colors.card, opacity: pressed ? 0.8 : 1 },
      ]}
    >
      <View style={[styles.directionIcon, { backgroundColor: active ? tone : colors.secondary }]}>
        <Icon name={icon} size={16} color={active ? "#fff" : colors.mutedFg} strokeWidth={2.5} />
      </View>
      <View style={{ flex: 1 }}>
        <T size={14} weight="700" color={active ? tone : colors.foreground} numberOfLines={1}>
          {title}
        </T>
        <T size={10} muted numberOfLines={1}>
          {hint}
        </T>
      </View>
    </Pressable>
  );
}

function PaymentSheet({ debt, onClose, onSave }: { debt: Debt | null; onClose: () => void; onSave: (id: string, p: Omit<DebtPayment, "id">) => Promise<void> }) {
  const { colors } = useTheme();
  const [amount, setAmount] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const currency = debt?.currency ?? " so'm";
  const isUsd = currency === "$";
  const remaining = debt ? Math.max(0, debt.amount - (debt.payments ?? []).reduce((s, p) => s + p.amount, 0)) : 0;
  const fmt = (v: number) => formatMoney(v, currency);

  const schema = useMemo(
    () =>
      yup.object({
        amount: amountSchema.max(remaining, `Qoldiqdan oshmasin: ${formatMoney(remaining, currency)}`),
        note: yup.string().max(1000, "Izoh juda uzun"),
      }),
    [remaining, currency],
  );
  const { errors, validate, reset } = useFormValidation(schema, { amount, note });

  useEffect(() => {
    if (debt) {
      setAmount(null);
      setNote("");
      setSaving(false);
      reset();
    }
  }, [debt, reset]);

  const submit = async () => {
    if (!debt || !validate() || amount === null) return;
    setSaving(true);
    try {
      await onSave(debt.id, { amount, date: todayKey(), note: note.trim() || undefined });
      onClose();
    } catch {
      // keep open
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet visible={!!debt} title="To'lov qo'shish" onClose={onClose} onSubmit={submit} saving={saving}>
      <View style={[styles.row, styles.infoStrip, { backgroundColor: colors.secondary }]}>
        <T weight="600" numberOfLines={1} style={{ flex: 1 }}>
          {debt?.person}
        </T>
        <T muted>
          Qoldi:{" "}
          <T weight="800">
            {fmt(remaining)}
          </T>
        </T>
      </View>
      <View style={[styles.row, { gap: 8, marginBottom: 14 }]}>
        {[0.25, 0.5, 1].map((r) => {
          const v = Math.round(remaining * r * (isUsd ? 100 : 1)) / (isUsd ? 100 : 1);
          return (
            <Pressable key={r} onPress={() => setAmount(v)} style={[styles.quick, { borderColor: amount === v ? colors.primary : colors.border, backgroundColor: colors.card }]}>
              <T size={13} weight="700">
                {r === 1 ? "To'liq" : `${r * 100}%`}
              </T>
              <T size={10} muted numberOfLines={1}>
                {fmt(v)}
              </T>
            </Pressable>
          );
        })}
      </View>
      <Field label="To'lov miqdori" required error={errors.amount}>
        <NumberInput value={amount} onChange={setAmount} decimal={isUsd} suffix={isUsd ? "$" : "so'm"} error={!!errors.amount} />
      </Field>
      <Field label="Izoh" error={errors.note}>
        <Input value={note} onChangeText={setNote} placeholder="mas. Aprel oyi uchun" error={!!errors.note} />
      </Field>
    </Sheet>
  );
}

const wholeNumber = (label: string, min: number, max: number) =>
  yup
    .number()
    .nullable()
    .typeError(`${label} kiriting`)
    .required(`${label} kiriting`)
    .integer("Butun son kiriting")
    .min(min, `Kamida ${min}`)
    .max(max, `Ko'pi bilan ${max}`);

const loanSchema = yup.object({
  title: yup.string().trim().required("Kredit nomini kiriting").max(180, "Nom juda uzun"),
  totalMonths: wholeNumber("Oylar sonini", 1, 120),
  paymentDay: wholeNumber("Kunni", 1, 31),
  monthlyPayment: amountSchema,
  startDate: yup.string().required("Sanani tanlang"),
  note: yup.string().max(1000, "Izoh juda uzun"),
});

function LoanSheet({ open, onClose, loan, onSave }: { open: boolean; onClose: () => void; loan: Loan | null; onSave: (d: LoanPayload) => Promise<void> }) {
  const { colors, currency: defaultCurrency } = useTheme();
  const [title, setTitle] = useState("");
  const [totalMonths, setTotalMonths] = useState<number | null>(12);
  const [monthlyPayment, setMonthlyPayment] = useState<number | null>(null);
  const [paymentDay, setPaymentDay] = useState<number | null>(5);
  const [currency, setCurrency] = useState(defaultCurrency);
  const [startDate, setStartDate] = useState(todayKey());
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const { errors, validate, reset } = useFormValidation(loanSchema, { title, totalMonths, paymentDay, monthlyPayment, startDate, note });

  useEffect(() => {
    if (open) {
      setTitle(loan?.title ?? "");
      setTotalMonths(loan?.totalMonths ?? 12);
      setMonthlyPayment(loan?.monthlyPayment ?? null);
      setPaymentDay(loan?.paymentDay ?? 5);
      setCurrency(loan?.currency ?? defaultCurrency);
      setStartDate(loan?.startDate ?? todayKey());
      setNote(loan?.note ?? "");
      setSaving(false);
      reset();
    }
  }, [open, loan, defaultCurrency, reset]);

  const submit = async () => {
    if (!validate()) return;
    setSaving(true);
    try {
      await onSave({
        id: loan?.id,
        title: title.trim(),
        totalMonths: totalMonths!,
        monthlyPayment: monthlyPayment!,
        paymentDay: paymentDay!,
        currency,
        startDate,
        note: note.trim() || undefined,
      });
      onClose();
    } catch {
      // keep open
    } finally {
      setSaving(false);
    }
  };

  const isUsd = currency === "$";
  const lastDue = (() => {
    if (!totalMonths || !paymentDay || !startDate) return null;
    const last = addMonths(parseISO(startDate), totalMonths - 1);
    last.setDate(Math.min(paymentDay, getDaysInMonth(last)));
    return dateKey(last);
  })();

  return (
    <Sheet visible={open} title={loan ? "Kreditni tahrirlash" : "Yangi kredit"} onClose={onClose} onSubmit={submit} submitLabel={loan ? "Saqlash" : "Qo'shish"} saving={saving}>
      <Field label="Nomi" required error={errors.title}>
        <Input value={title} onChangeText={setTitle} placeholder="mas. Uzcard kredit" error={!!errors.title} />
      </Field>
      <View style={[styles.row, { gap: 10, alignItems: "flex-start" }]}>
        <Field label="Necha oyga" required error={errors.totalMonths} style={{ flex: 1 }}>
          <NumberInput value={totalMonths} onChange={setTotalMonths} suffix="oy" error={!!errors.totalMonths} />
        </Field>
        <Field label="To'lov kuni" required error={errors.paymentDay} style={{ flex: 1 }}>
          <NumberInput value={paymentDay} onChange={setPaymentDay} suffix="-kuni" error={!!errors.paymentDay} />
        </Field>
      </View>
      <Field label="Oylik to'lov" required error={errors.monthlyPayment} right={<CurrencyToggle value={currency} onChange={setCurrency} />}>
        <NumberInput value={monthlyPayment} onChange={setMonthlyPayment} decimal={isUsd} suffix={isUsd ? "$" : "so'm"} error={!!errors.monthlyPayment} />
      </Field>
      <Field label="Boshlanish sanasi" required error={errors.startDate}>
        <DateField value={startDate} onChange={(v) => v && setStartDate(v)} />
      </Field>
      <Field label="Izoh" error={errors.note}>
        <Input value={note} onChangeText={setNote} placeholder="mas. Telefon uchun" error={!!errors.note} />
      </Field>
      <View style={[styles.infoStrip, { backgroundColor: colors.secondary, flexDirection: "column", alignItems: "flex-start", gap: 2 }]}>
        <T size={12} muted>
          Jami:{" "}
          <T size={12} weight="800">
            {totalMonths && monthlyPayment ? formatMoney(totalMonths * monthlyPayment, currency) : "—"}
          </T>
        </T>
        {lastDue && (
          <T size={12} muted>
            Oxirgi to'lov: {dotDate(lastDue)}
          </T>
        )}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center" },
  contactBtn: { width: 56, borderWidth: 1, borderRadius: 6, alignItems: "center", justifyContent: "center", gap: 1 },
  directionOption: { flex: 1, flexDirection: "row", alignItems: "center", borderWidth: 1.5, borderRadius: 6, paddingHorizontal: 10, paddingVertical: 8, gap: 8 },
  directionIcon: { width: 28, height: 28, borderRadius: 5, alignItems: "center", justifyContent: "center" },
  summaryNote: { flexDirection: "row", alignItems: "flex-start", gap: 8, borderRadius: 6, padding: 10, marginBottom: 4 },
  flagDot: { position: "absolute", top: -3, right: -3, width: 11, height: 11, borderRadius: 6, borderWidth: 2 },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  scheduleToggle: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 12, paddingTop: 10, paddingBottom: 4, minHeight: 40, borderTopWidth: StyleSheet.hairlineWidth },
  installment: { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderRadius: 6, paddingHorizontal: 10, paddingVertical: 8 },
  statusTag: { borderRadius: 3, paddingHorizontal: 6, paddingVertical: 1 },
  showAll: { alignItems: "center", paddingVertical: 8 },
  icon: { width: 36, height: 36, borderRadius: 6, alignItems: "center", justifyContent: "center" },
  infoStrip: { borderRadius: 6, paddingHorizontal: 12, paddingVertical: 10, gap: 8, marginBottom: 14 },
  quick: { flex: 1, alignItems: "center", borderWidth: 1, borderRadius: 6, paddingVertical: 8, paddingHorizontal: 4 },
});
