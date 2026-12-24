import { Icon } from "../../ui/icon";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import Constants from "expo-constants";
import { router, useFocusEffect } from "expo-router";
import { ComponentRef, ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Linking, Pressable, StyleSheet, Switch, View } from "react-native";
import * as yup from "yup";
import { ApiError, errorMessage, isSessionExpiredError } from "../../lib/api";
import { changePassword, removeAvatar, updateProfile, uploadAvatar, useAuth } from "../../lib/auth";
import { useFormValidation } from "../../lib/use-form-validation";
import { emailSchema } from "../../lib/validation";
import { fetchDebtSummary } from "../../lib/debts";
import { moneyRemindersEnabled, refreshMoneyReminders, setMoneyRemindersEnabled } from "../../lib/money-reminders";
import { requestReminderPermission } from "../../lib/reminders";
import { fetchHabits } from "../../lib/habits";
import { fetchTodoSummary } from "../../lib/todos";
import { Avatar, Button, Card, Field, IconName, Input, Segmented, Sheet, T } from "../../ui/components";
import { confirm } from "../../ui/confirm-bus";
import { MenuAnchor, PopoverMenu } from "../../ui/menu";
import { Screen } from "../../ui/screen";
import { useTheme } from "../../ui/theme";
import { toast } from "../../ui/toast";

const profileSchema = yup.object({
  name: yup.string().trim().required("Ismingizni kiriting").max(120, "Ism juda uzun"),
  email: emailSchema,
});

export default function ProfileScreen() {
  const { colors, mode, toggle } = useTheme();
  const { user, setUser, logout } = useAuth();
  const [name, setName] = useState(user?.name ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [saving, setSaving] = useState(false);
  const [emailTaken, setEmailTaken] = useState<string>();
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [stats, setStats] = useState<{ habits: number; todos: number; debts: number } | null>(null);
  const cameraRef = useRef<ComponentRef<typeof Pressable>>(null);
  const [menuAnchor, setMenuAnchor] = useState<MenuAnchor | null>(null);
  const validation = useFormValidation(profileSchema, { name, email });

  const loadStats = useCallback(async () => {
    try {
      const [habits, todos, debts] = await Promise.all([fetchHabits(), fetchTodoSummary(), fetchDebtSummary()]);
      setStats({ habits: habits.length, todos: todos.active, debts: debts.borrowed.unpaidCount + debts.lent.unpaidCount });
    } catch {
      // The tiles are extra: without them the page still works.
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadStats();
    }, [loadStats]),
  );

  // Keep the fields in step with the account (e.g. after a save elsewhere).
  useEffect(() => {
    if (!user) return;
    setName(user.name);
    setEmail(user.email);
  }, [user?.name, user?.email]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!user) return null;

  const dirty = name.trim() !== user.name || email.trim().toLowerCase() !== user.email.toLowerCase();

  const pickImage = async () => {
    // No allowsEditing: on iOS that option forces the old UIImagePickerController,
    // which takes seconds to appear. Without it the system photo picker (PHPicker)
    // opens at once; the square crop is done here instead. quality 1 returns the
    // photo without re-encoding it at full size.
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: "images",
      quality: 1,
    });
    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];
    setAvatarBusy(true);
    try {
      // A 512px JPEG is plenty for an avatar and uploads in a moment.
      // Centre square of the photo, as the avatar circle shows it.
      const side = Math.min(asset.width, asset.height);
      const image = await ImageManipulator.manipulate(asset.uri)
        .crop({ originX: (asset.width - side) / 2, originY: (asset.height - side) / 2, width: side, height: side })
        .resize({ width: 512, height: 512 })
        .renderAsync();
      const small = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.8 });
      await setUser(await uploadAvatar(small.uri, "image/jpeg"));
      toast.success("Profil rasmi yangilandi");
    } catch (error) {
      if (isSessionExpiredError(error)) return;
      if (error instanceof ApiError && error.code === "FILE_TOO_LARGE") toast.error("Rasm hajmi 5 MB dan oshmasligi kerak");
      else if (error instanceof ApiError && (error.code === "INVALID_IMAGE" || error.code === "UNSUPPORTED_IMAGE_TYPE"))
        toast.error("Bu rasm formatini o'qib bo'lmadi. JPEG yoki PNG tanlang");
      else toast.error("Rasmni yuklab bo'lmadi");
    } finally {
      setAvatarBusy(false);
    }
  };

  const deleteImage = async () => {
    setAvatarBusy(true);
    try {
      await setUser(await removeAvatar());
      toast.success("Profil rasmi o'chirildi");
    } catch (error) {
      if (!isSessionExpiredError(error)) toast.error("Rasmni o'chirib bo'lmadi");
    } finally {
      setAvatarBusy(false);
    }
  };

  // With a picture the camera button opens a small menu; without one it picks straight away.
  const onCamera = () => {
    if (!user.avatarUrl) return void pickImage();
    cameraRef.current?.measureInWindow((x, y, width, height) => setMenuAnchor({ x, y, width, height }));
  };

  const save = async () => {
    if (!validation.validate()) return;
    setSaving(true);
    try {
      const updated = await updateProfile({ name: name.trim(), email: email.trim() });
      await setUser(updated);
      setName(updated.name);
      setEmail(updated.email);
      toast.success("Ma'lumotlar yangilandi");
    } catch (error) {
      if (isSessionExpiredError(error)) return;
      if (error instanceof ApiError && error.code === "EMAIL_ALREADY_EXISTS") return setEmailTaken("Bu email bilan hisob allaqachon mavjud");
      if (error instanceof ApiError && error.code === "VALIDATION_ERROR") return toast.error("Ma'lumotlarni tekshirib qayta urinib ko'ring");
      toast.error(errorMessage(error, "Ma'lumotlarni yangilab bo'lmadi"));
    } finally {
      setSaving(false);
    }
  };

  const reset = () => {
    setName(user.name);
    setEmail(user.email);
    setEmailTaken(undefined);
    validation.reset();
  };

  const confirmLogout = () =>
    confirm({
      title: "Hisobdan chiqmoqchimisiz?",
      message: "Qayta foydalanish uchun email va parolingiz bilan yana kirishingiz kerak bo'ladi.",
      confirmLabel: "Chiqish",
      onConfirm: async () => {
        await logout();
        toast.success("Hisobdan chiqildi");
      },
    });

  return (
    <Screen account="/profile" onRefresh={loadStats}>
      {/* Who you are: picture, name and email at a glance. */}
      <Card style={{ alignItems: "center", paddingVertical: 22 }}>
        <View>
          <Avatar name={user.name} url={user.avatarUrl} size={96} />
          {avatarBusy && (
            <View style={[StyleSheet.absoluteFill, styles.avatarBusy, { backgroundColor: colors.overlay }]}>
              <ActivityIndicator color={colors.foreground} />
            </View>
          )}
          <Pressable
            ref={cameraRef}
            onPress={onCamera}
            disabled={avatarBusy}
            accessibilityLabel={user.avatarUrl ? "Profil rasmini o'zgartirish" : "Profil rasmini yuklash"}
            style={({ pressed }) => [
              styles.camera,
              { backgroundColor: colors.primary, borderColor: colors.canvas, opacity: avatarBusy ? 0.6 : 1 },
              pressed && { transform: [{ scale: 1.06 }] },
            ]}
          >
            <Icon name="camera" size={15} color={colors.primaryFg} />
          </Pressable>
        </View>
        <T size={20} weight="800" numberOfLines={1} style={{ marginTop: 12 }}>
          {user.name}
        </T>
        <T size={13} muted numberOfLines={1} style={{ marginTop: 2 }}>
          {user.email}
        </T>

        <View style={[styles.statsRow, { borderTopColor: colors.border }]}>
          <StatTile label="Odatlar" value={stats?.habits} icon="calendar-check" onPress={() => router.navigate("/")} />
          <View style={[styles.statDivider, { backgroundColor: colors.border }]} />
          <StatTile label="Faol rejalar" value={stats?.todos} icon="list" onPress={() => router.navigate("/todos")} />
          <View style={[styles.statDivider, { backgroundColor: colors.border }]} />
          <StatTile label="Ochiq qarzlar" value={stats?.debts} icon="cash" onPress={() => router.navigate("/debts")} />
        </View>
      </Card>

      {/* Always-open fields: Save wakes up only when something changed. */}
      <Group title="Shaxsiy ma'lumotlar">
        <Card style={{ padding: 14 }}>
          <Field label="Ism familiya" required error={validation.errors.name} style={{ marginBottom: 10 }}>
            <Input
              value={name}
              onChangeText={setName}
              placeholder="Ismingiz"
              autoCapitalize="words"
              textContentType="name"
              error={!!validation.errors.name}
              left={<Icon name="person" size={16} color={colors.mutedFg} />}
            />
          </Field>
          <Field label="Email" required error={validation.errors.email ?? emailTaken} style={{ marginBottom: 14 }}>
            <Input
              value={email}
              onChangeText={(t) => {
                setEmail(t);
                setEmailTaken(undefined);
              }}
              placeholder="Email manzilingiz"
              keyboardType="email-address"
              autoCapitalize="none"
              textContentType="emailAddress"
              error={!!(validation.errors.email ?? emailTaken)}
              left={<Icon name="mail" size={16} color={colors.mutedFg} />}
            />
          </Field>
          <View style={{ flexDirection: "row", gap: 8 }}>
            {dirty && <Button title="Bekor qilish" variant="outline" onPress={reset} disabled={saving} style={{ flex: 1 }} />}
            <Button
              title={saving ? "Saqlanmoqda..." : "O'zgarishlarni saqlash"}
              onPress={save}
              disabled={!dirty || saving}
              style={{ flex: 2 }}
            />
          </View>
        </Card>
      </Group>

      <Group title="Xavfsizlik">
        <Card style={{ padding: 0 }}>
          <SettingRow icon="key-outline" label="Parolni o'zgartirish" hint="Hisobingizni himoyalang" onPress={() => setPasswordOpen(true)} />
        </Card>
      </Group>

      <Group title="Ko'rinish">
        <Card style={{ padding: 14, gap: 10 }}>
          <T size={14} weight="600">
            Mavzu
          </T>
          <Segmented
            value={mode}
            onChange={(v) => v !== mode && toggle()}
            options={[
              { value: "light", label: "Yorug'", icon: "sunny" },
              { value: "dark", label: "Qorong'i", icon: "moon-outline" },
            ]}
          />
        </Card>
      </Group>

      <Group title="Eslatmalar">
        <MoneyReminderSetting />
      </Group>

      <Group title="Hisob">
        <Card style={{ padding: 0 }}>
          <SettingRow icon="chart" label="Statistika" hint="Odat va xarajatlar tahlili" onPress={() => router.navigate("/stats")} />
          <SettingRow icon="log-out-outline" label="Hisobdan chiqish" onPress={confirmLogout} destructive first={false} />
        </Card>
      </Group>

      <T size={11} muted style={{ textAlign: "center" }}>
        Discip {Constants.expoConfig?.version ?? ""}
      </T>

      <PopoverMenu
        anchor={menuAnchor}
        onClose={() => setMenuAnchor(null)}
        align="start"
        width={192}
        items={[
          { label: "Yangi rasm yuklash", icon: "image-up", onPress: () => void pickImage() },
          { label: "Rasmni o'chirish", icon: "trash-outline", destructive: true, onPress: () => void deleteImage() },
        ]}
      />
      <PasswordSheet open={passwordOpen} onClose={() => setPasswordOpen(false)} />
    </Screen>
  );
}

/** Debt and loan reminders: on by default, kept on this phone only. */
function MoneyReminderSetting() {
  const { colors } = useTheme();
  const [on, setOn] = useState<boolean | null>(null);

  useEffect(() => {
    void moneyRemindersEnabled().then(setOn);
  }, []);

  const change = async (next: boolean) => {
    setOn(next);
    if (next && !(await requestReminderPermission())) {
      setOn(false);
      await setMoneyRemindersEnabled(false);
      toast.error("Bildirishnomalarga ruxsat berilmagan");
      void Linking.openSettings();
      return;
    }
    await setMoneyRemindersEnabled(next);
    await refreshMoneyReminders();
    toast.success(next ? "Qarz va kredit eslatmalari yoqildi" : "Qarz va kredit eslatmalari o'chirildi");
  };

  return (
    <Card style={[styles.row, { gap: 12, padding: 14 }]}>
      <View style={[styles.reminderIcon, { backgroundColor: colors.primarySoft }]}>
        <Icon name="bell" size={17} color={colors.activeInk} />
      </View>
      <View style={{ flex: 1 }}>
        <T size={14} weight="600">
          Qarz va kredit eslatmalari
        </T>
        <T size={12} muted>
          Qarz muddatidan 1 kun oldin, kredit to'lovidan 3 va 1 kun oldin, soat 09:00 da
        </T>
      </View>
      <Switch value={!!on} disabled={on === null} onValueChange={(v) => void change(v)} trackColor={{ true: colors.primary }} />
    </Card>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ gap: 6 }}>
      <T size={11} weight="700" muted style={{ textTransform: "uppercase", letterSpacing: 0.6, marginLeft: 2 }}>
        {title}
      </T>
      {children}
    </View>
  );
}

function StatTile({ label, value, icon, onPress }: { label: string; value?: number; icon: IconName; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.statTile, pressed && { opacity: 0.6 }]}>
      <View style={[styles.row, { gap: 5 }]}>
        <Icon name={icon} size={14} color={colors.primary} />
        <T size={18} weight="800">
          {value ?? "–"}
        </T>
      </View>
      <T size={11} muted numberOfLines={1}>
        {label}
      </T>
    </Pressable>
  );
}

function SettingRow({
  icon,
  label,
  hint,
  onPress,
  destructive,
  first = true,
}: {
  icon: IconName;
  label: string;
  hint?: string;
  onPress: () => void;
  destructive?: boolean;
  first?: boolean;
}) {
  const { colors } = useTheme();
  const color = destructive ? colors.destructive : colors.foreground;
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.settingRow,
        !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
        pressed && { backgroundColor: colors.muted },
      ]}
    >
      <View style={[styles.settingIcon, { backgroundColor: destructive ? colors.destructiveSoft : colors.primarySoft }]}>
        <Icon name={icon} size={16} color={destructive ? colors.destructive : colors.primary} />
      </View>
      <View style={{ flex: 1 }}>
        <T size={15} weight="500" color={color}>
          {label}
        </T>
        {!!hint && (
          <T size={11} muted>
            {hint}
          </T>
        )}
      </View>
      {!destructive && <Icon name="chevron-forward" size={16} color={colors.mutedFg} />}
    </Pressable>
  );
}

const MIN_LENGTH = 8;
const passwordSchema = yup.object({
  currentPassword: yup.string().required("Joriy parolni kiriting"),
  newPassword: yup
    .string()
    .required("Yangi parolni kiriting")
    .min(MIN_LENGTH, `Kamida ${MIN_LENGTH} ta belgi bo'lishi kerak`)
    .max(128, "Ko'pi bilan 128 ta belgi")
    .notOneOf([yup.ref("currentPassword")], "Yangi parol joriysidan farq qilishi kerak"),
  confirmPassword: yup.string().required("Yangi parolni tasdiqlang").oneOf([yup.ref("newPassword")], "Parollar mos kelmadi"),
});

function PasswordSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [currentPassword, setCurrent] = useState("");
  const [newPassword, setNew] = useState("");
  const [confirmPassword, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);
  const [wrongCurrent, setWrongCurrent] = useState<string>();
  const [show, setShow] = useState(false);
  const { colors } = useTheme();
  const eye = (
    <Pressable onPress={() => setShow((v) => !v)} hitSlop={10} accessibilityLabel={show ? "Parolni yashirish" : "Parolni ko'rsatish"}>
      <Icon name={show ? "eye-off-outline" : "eye-outline"} size={16} color={colors.mutedFg} />
    </Pressable>
  );
  const { errors, validate, reset } = useFormValidation(passwordSchema, { currentPassword, newPassword, confirmPassword });

  useEffect(() => {
    if (open) {
      setCurrent("");
      setNew("");
      setConfirm("");
      setWrongCurrent(undefined);
      setShow(false);
      setSaving(false);
      reset();
    }
  }, [open, reset]);

  const submit = async () => {
    if (!validate()) return;
    setSaving(true);
    try {
      await changePassword(currentPassword, newPassword);
      toast.success("Parol muvaffaqiyatli o'zgartirildi");
      onClose();
    } catch (error) {
      if (isSessionExpiredError(error)) return;
      if (error instanceof ApiError && error.code === "INVALID_CURRENT_PASSWORD") return setWrongCurrent("Joriy parol noto'g'ri");
      toast.error(errorMessage(error, "Parolni o'zgartirib bo'lmadi"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      visible={open}
      title="Parolni o'zgartirish"
      description="Joriy parolingizni va yangi parolni kiriting."
      onClose={onClose}
      onSubmit={submit}
      saving={saving}
    >
      <Field label="Joriy parol" required error={errors.currentPassword ?? wrongCurrent}>
        <Input
          value={currentPassword}
          onChangeText={(t) => {
            setCurrent(t);
            setWrongCurrent(undefined);
          }}
          secureTextEntry={!show}
          right={eye}
          autoCapitalize="none"
          textContentType="password"
          error={!!(errors.currentPassword ?? wrongCurrent)}
        />
      </Field>
      <Field label="Yangi parol" required error={errors.newPassword}>
        <Input value={newPassword} onChangeText={setNew} secureTextEntry={!show} right={eye} autoCapitalize="none" textContentType="newPassword" error={!!errors.newPassword} />
      </Field>
      <Field label="Yangi parolni tasdiqlang" required error={errors.confirmPassword}>
        <Input value={confirmPassword} onChangeText={setConfirm} secureTextEntry={!show} right={eye} autoCapitalize="none" textContentType="newPassword" error={!!errors.confirmPassword} />
      </Field>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  reminderIcon: { width: 34, height: 34, borderRadius: 6, alignItems: "center", justifyContent: "center" },
  avatarBusy: { borderRadius: 48, alignItems: "center", justifyContent: "center" },
  camera: { position: "absolute", right: 0, bottom: 0, width: 32, height: 32, borderRadius: 16, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  row: { flexDirection: "row", alignItems: "center" },
  statsRow: { flexDirection: "row", alignSelf: "stretch", marginTop: 18, paddingTop: 14, borderTopWidth: StyleSheet.hairlineWidth },
  statTile: { flex: 1, alignItems: "center", gap: 2 },
  statDivider: { width: StyleSheet.hairlineWidth, alignSelf: "stretch" },
  settingRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 12 },
  settingIcon: { width: 32, height: 32, borderRadius: 6, alignItems: "center", justifyContent: "center" },
});
