import { Icon } from "../../ui/icon";
import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import * as yup from "yup";
import { errorMessage, isSessionExpiredError } from "../../lib/api";
import { dateKey, todayKey } from "../../lib/date";
import { useCreateItemHandler } from "../../lib/events";
import { dotDate } from "../../lib/format";
import { createTodo, deleteTodo as deleteTodoApi, fetchTodoPage, setTodoDone, Todo, TodoPriority, updateTodo } from "../../lib/todos";
import { useFormValidation } from "../../lib/use-form-validation";
import { useServerList } from "../../lib/use-server-list";
import {
  Badge,
  Button,
  Card,
  CheckBox,
  Chip,
  confirmDelete,
  DateField,
  EmptyState,
  Field,
  IconButton,
  Input,
  Loader,
  Notice,
  Segmented,
  Sheet,
  T,
} from "../../ui/components";
import { Screen } from "../../ui/screen";
import { useTheme } from "../../ui/theme";
import { toast } from "../../ui/toast";

function showTodoError(error: unknown, fallback: string) {
  if (isSessionExpiredError(error)) return;
  toast.error(errorMessage(error, fallback));
}

const PRIORITY_LABEL: Record<TodoPriority, string> = { low: "Past", medium: "O'rta", high: "Yuqori" };

function compareActive(a: Todo, b: Todo) {
  if (a.dueDate !== b.dueDate) {
    if (!a.dueDate) return 1;
    if (!b.dueDate) return -1;
    return a.dueDate.localeCompare(b.dueDate);
  }
  return b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id);
}

function compareDone(a: Todo, b: Todo) {
  if (a.completedAt !== b.completedAt) {
    if (!a.completedAt) return 1;
    if (!b.completedAt) return -1;
    return b.completedAt.localeCompare(a.completedAt);
  }
  return b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id);
}

const fetchActive = (offset: number, limit: number) => fetchTodoPage(false, offset, limit);
const fetchDone = (offset: number, limit: number) => fetchTodoPage(true, offset, limit);
const onLoadError = (e: unknown) => showTodoError(e, "Rejalarni yuklab bo'lmadi");

type TodoPayload = Omit<Todo, "id" | "createdAt" | "isDone" | "completedAt"> & { id?: string };

export default function TodosScreen() {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Todo | null>(null);
  const [tab, setTab] = useState<"active" | "done">("active");
  const active = useServerList({ fetchPage: fetchActive, compare: compareActive, onError: onLoadError });
  const done = useServerList({ fetchPage: fetchDone, compare: compareDone, onError: onLoadError });
  const loading = active.loading || done.loading;
  const list = tab === "active" ? active : done;

  const openNew = () => {
    setEditing(null);
    setOpen(true);
  };
  useCreateItemHandler(openNew);

  const save = async (data: TodoPayload) => {
    try {
      if (data.id) {
        const updated = await updateTodo(data.id, data);
        (updated.isDone ? done : active).update(updated);
        setTab(updated.isDone ? "done" : "active");
        toast.success("Reja yangilandi");
      } else {
        active.insert(await createTodo(data));
        setTab("active");
        toast.success("Reja qo'shildi");
      }
    } catch (error) {
      showTodoError(error, data.id ? "Rejani yangilab bo'lmadi" : "Rejani qo'shib bo'lmadi");
      throw error;
    }
  };

  const remove = async (todo: Todo) => {
    const l = todo.isDone ? done : active;
    const saved = l.snapshot();
    l.remove(todo.id);
    try {
      await deleteTodoApi(todo.id);
      toast.success("Reja o'chirildi");
    } catch (error) {
      l.restore(saved);
      showTodoError(error, "Rejani o'chirib bo'lmadi");
    }
  };

  const toggle = async (todo: Todo) => {
    const nextDone = !todo.isDone;
    const [from, to] = nextDone ? [active, done] : [done, active];
    const savedFrom = from.snapshot();
    const savedTo = to.snapshot();
    from.remove(todo.id);
    to.insert({ ...todo, isDone: nextDone, completedAt: nextDone ? new Date().toISOString() : undefined });
    try {
      to.update(await setTodoDone(todo.id, nextDone));
    } catch (error) {
      from.restore(savedFrom);
      to.restore(savedTo);
      showTodoError(error, "Reja holatini saqlab bo'lmadi");
    }
  };

  return (
    <Screen onRefresh={() => Promise.all([active.reload(), done.reload()])} onEndReached={list.loadMore}>
      <View style={[styles.row, { gap: 10 }]}>
        <StatBox label="Bajarilmagan" value={active.total} icon="hourglass-outline" color={colors.foreground} bg={colors.primarySoft} />
        <StatBox label="Bajarildi" value={done.total} icon="checkmark-done-circle-outline" color={colors.success} bg={colors.successSoft} />
      </View>

      {loading ? (
        <Loader />
      ) : active.total + done.total === 0 ? (
        <EmptyState
          icon="list-outline"
          title="Hali rejalar yo'q"
          description="Kelajakda bajarmoqchi bo'lgan ishlaringizni va maqsadlaringizni yozing."
          action={<Button title="Yangi reja" icon="add" onPress={openNew} />}
        />
      ) : (
        <View style={{ gap: 10 }}>
          <Segmented
            value={tab}
            onChange={setTab}
            options={[
              { value: "active", label: "Bajarilmagan", icon: "hourglass-outline", badge: active.total },
              { value: "done", label: "Bajarildi", icon: "checkmark-done-outline", badge: done.total },
            ]}
          />
          {list.items.length === 0 ? (
            <Notice>{tab === "active" ? "Bajarilmagan rejalar yo'q 🎉" : "Hozircha bajarilgan rejalar yo'q."}</Notice>
          ) : (
            list.items.map((t) => (
              <TodoItem
                key={t.id}
                todo={t}
                onToggle={() => toggle(t)}
                onEdit={() => {
                  setEditing(t);
                  setOpen(true);
                }}
                onDelete={() => confirmDelete("Bu rejani o'chirishni xohlaysizmi?", `"${t.title}" o'chiriladi va qayta tiklab bo'lmaydi.`, () => remove(t))}
              />
            ))
          )}
          {list.loadingMore && <ActivityIndicator color={colors.mutedFg} style={{ marginTop: 8 }} />}
        </View>
      )}

      <TodoSheet open={open} onClose={() => setOpen(false)} todo={editing} onSave={save} />
    </Screen>
  );
}

function StatBox({ label, value, icon, color, bg }: { label: string; value: number; icon: "hourglass-outline" | "checkmark-done-circle-outline"; color: string; bg: string }) {
  return (
    <Card style={[styles.row, { flex: 1, gap: 10 }]}>
      <View style={[styles.statIcon, { backgroundColor: bg }]}>
        <Icon name={icon} size={20} color={color} />
      </View>
      <View>
        <T size={20} weight="800">
          {value}
        </T>
        <T size={11} muted>
          {label}
        </T>
      </View>
    </Card>
  );
}

function TodoItem({ todo, onToggle, onEdit, onDelete }: { todo: Todo; onToggle: () => void; onEdit: () => void; onDelete: () => void }) {
  const { colors } = useTheme();
  const today = todayKey();
  const soon = dateKey(new Date(Date.now() + 2 * 86400000));
  const isOverdue = !todo.isDone && !!todo.dueDate && todo.dueDate < today;
  const isDueToday = !todo.isDone && todo.dueDate === today;
  const isDueSoon = !todo.isDone && !!todo.dueDate && todo.dueDate > today && todo.dueDate <= soon;

  const priority =
    todo.priority === "high"
      ? { color: colors.destructive, bg: colors.destructiveSoft }
      : todo.priority === "medium"
        ? { color: colors.foreground, bg: colors.primarySoft }
        : { color: colors.mutedFg, bg: colors.muted };
  const due = isOverdue
    ? { color: colors.destructive, bg: colors.destructiveSoft }
    : isDueToday
      ? { color: colors.warning, bg: colors.warningSoft }
      : isDueSoon
        ? { color: colors.foreground, bg: colors.primarySoft }
        : { color: colors.mutedFg, bg: colors.muted };

  return (
    <Card onPress={onEdit} style={[{ flexDirection: "row", gap: 12, alignItems: "flex-start" }, todo.isDone && { opacity: 0.65 }, isOverdue && { borderColor: colors.destructive + "66", borderWidth: 1 }]}>
      <View style={{ paddingTop: 1 }}>
        <CheckBox checked={todo.isDone} onPress={onToggle} outline />
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        <T size={15} weight="600" style={todo.isDone ? { textDecorationLine: "line-through", color: colors.mutedFg } : undefined}>
          {todo.title}
        </T>
        {!!todo.note && (
          <T size={12} muted>
            {todo.note}
          </T>
        )}
        <View style={[styles.row, { gap: 6, flexWrap: "wrap", marginTop: 2 }]}>
          <Badge text={PRIORITY_LABEL[todo.priority]} icon="flag" color={priority.color} bg={priority.bg} />
          {!!todo.dueDate && (
            <Badge
              text={`${isOverdue ? "Kechikdi · " : isDueToday ? "Bugun · " : ""}${dotDate(todo.dueDate)}`}
              icon="calendar-outline"
              color={due.color}
              bg={due.bg}
            />
          )}
        </View>
      </View>
      <IconButton icon="trash-outline" onPress={onDelete} />
    </Card>
  );
}

const todoSchema = yup.object({
  title: yup.string().trim().required("Sarlavhani kiriting").max(180, "Sarlavha juda uzun"),
  note: yup.string().max(1000, "Izoh juda uzun"),
});

function TodoSheet({ open, onClose, todo, onSave }: { open: boolean; onClose: () => void; todo: Todo | null; onSave: (d: TodoPayload) => Promise<void> }) {
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [priority, setPriority] = useState<TodoPriority>("medium");
  const [dueDate, setDueDate] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);
  const { errors, validate, reset } = useFormValidation(todoSchema, { title, note });

  useEffect(() => {
    if (open) {
      setTitle(todo?.title ?? "");
      setNote(todo?.note ?? "");
      setPriority(todo?.priority ?? "medium");
      setDueDate(todo?.dueDate);
      setSaving(false);
      reset();
    }
  }, [open, todo, reset]);

  const submit = async () => {
    if (!validate()) return;
    setSaving(true);
    try {
      await onSave({ id: todo?.id, title: title.trim(), note: note.trim() || undefined, priority, dueDate });
      onClose();
    } catch {
      // keep open
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet visible={open} title={todo ? "Rejani tahrirlash" : "Yangi reja"} onClose={onClose} onSubmit={submit} saving={saving}>
      <Field label="Sarlavha" required error={errors.title}>
        <Input value={title} onChangeText={setTitle} placeholder="Masalan: Kitob o'qish" autoFocus={!todo} error={!!errors.title} />
      </Field>
      <Field label="Izoh" error={errors.note}>
        <Input
          value={note}
          onChangeText={setNote}
          placeholder="Qo'shimcha tafsilotlar..."
          multiline
          style={{ minHeight: 80, textAlignVertical: "top" }}
          error={!!errors.note}
        />
      </Field>
      <Field label="Muhimlik" required>
        <View style={[styles.row, { gap: 8 }]}>
          {(["low", "medium", "high"] as TodoPriority[]).map((p) => (
            <View key={p} style={{ flex: 1 }}>
              <Chip label={PRIORITY_LABEL[p]} active={priority === p} onPress={() => setPriority(p)} />
            </View>
          ))}
        </View>
      </Field>
      <Field label="Muddat">
        <DateField value={dueDate} onChange={setDueDate} optional />
      </Field>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center" },
  statIcon: { width: 40, height: 40, borderRadius: 6, alignItems: "center", justifyContent: "center" },
});
