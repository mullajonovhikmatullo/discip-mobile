import { Icon } from "./icon";
import DateTimePicker from "@react-native-community/datetimepicker";
import * as Haptics from "expo-haptics";
import { BlurView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import { ReactNode, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Easing,
  Image,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  TextStyle,
  View,
  ViewStyle,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Backdrop } from "./backdrop";
import { apiAssetUrl } from "../lib/api";
import { dateKey } from "../lib/date";
import { CURRENCIES, groupDigits } from "../lib/format";
import { radius, useTheme } from "./theme";
import { ToastHost } from "./toast";
import { confirm } from "./confirm-bus";

export type { IconName } from "./icon";
import type { IconName } from "./icon";

export const tap = () => void Haptics.selectionAsync().catch(() => undefined);

/* ---------- Text ---------- */

export function T({
  children,
  style,
  muted,
  size = 14,
  weight = "400",
  color,
  numberOfLines,
}: {
  children: ReactNode;
  style?: StyleProp<TextStyle>;
  muted?: boolean;
  size?: number;
  weight?: TextStyle["fontWeight"];
  color?: string;
  numberOfLines?: number;
}) {
  const { colors } = useTheme();
  return (
    <Text
      numberOfLines={numberOfLines}
      style={[{ color: color ?? (muted ? colors.mutedFg : colors.foreground), fontSize: size, fontWeight: weight }, style]}
    >
      {children}
    </Text>
  );
}

/* ---------- Containers ---------- */

/** Frosted layer: blur of what is behind, a translucent fill and a bright rim. */
export function GlassFill({ intensity = 28, fill, radius: r = 0 }: { intensity?: number; fill: string; radius?: number }) {
  const { colors } = useTheme();
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: r, overflow: "hidden" }]}>
      <BlurView intensity={intensity} tint={colors.blurTint} style={StyleSheet.absoluteFill} />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: fill }]} />
    </View>
  );
}

/** Glass card (web: .bg-card / .glass-card). */
export function Card({ children, style, onPress }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void }) {
  const { colors } = useTheme();
  const flat = StyleSheet.flatten(style) ?? {};
  const r = typeof flat.borderRadius === "number" ? flat.borderRadius : radius.lg;
  const base = [styles.card, { borderColor: colors.glassBorder }, style];
  const content = (
    <>
      <GlassFill fill={colors.glassCard} radius={r} />
      {children}
    </>
  );
  if (onPress) {
    return (
      <Pressable onPress={onPress} style={({ pressed }) => [base, pressed && { opacity: 0.75 }]}>
        {content}
      </Pressable>
    );
  }
  return <View style={base}>{content}</View>;
}

export function SectionHeader({ title, icon, action }: { title: string; icon?: IconName; action?: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={styles.sectionHeader}>
      <View style={styles.row}>
        {icon && <Icon name={icon} size={18} color={colors.primary} style={{ marginRight: 6 }} />}
        <T size={14} weight="600" muted>
          {title}
        </T>
      </View>
      {action}
    </View>
  );
}

export function GradientBox({
  variant = "primary",
  style,
  children,
}: {
  variant?: "primary" | "success" | "warm";
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
}) {
  const { colors } = useTheme();
  const g = variant === "primary" ? colors.gradientPrimary : variant === "success" ? colors.gradientSuccess : colors.gradientWarm;
  return (
    <LinearGradient colors={g} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={style}>
      {children}
    </LinearGradient>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: IconName;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <View style={[styles.empty, { borderColor: colors.glassBorder, backgroundColor: colors.glassCard }]}>
      <View style={[styles.emptyIcon, { backgroundColor: colors.primarySoft }]}>
        <Icon name={icon} size={28} color={colors.primary} />
      </View>
      <T size={16} weight="700" style={{ textAlign: "center" }}>
        {title}
      </T>
      <T muted size={13} style={{ textAlign: "center", marginTop: 6, lineHeight: 19 }}>
        {description}
      </T>
      {action && <View style={{ marginTop: 16 }}>{action}</View>}
    </View>
  );
}

export function Notice({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.notice, { borderColor: colors.glassBorder, backgroundColor: colors.glassCard }]}>
      <T muted size={13} style={{ textAlign: "center" }}>
        {children}
      </T>
    </View>
  );
}

export function Loader() {
  const { colors } = useTheme();
  return (
    <View style={{ paddingVertical: 48, alignItems: "center" }}>
      <ActivityIndicator color={colors.mutedFg} />
    </View>
  );
}

/* ---------- Buttons ---------- */

export function Button({
  title,
  onPress,
  variant = "primary",
  icon,
  disabled,
  loading,
  small,
  style,
}: {
  title: string;
  onPress: () => void;
  variant?: "primary" | "outline" | "ghost" | "destructive";
  icon?: IconName;
  disabled?: boolean;
  loading?: boolean;
  small?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const bg =
    variant === "primary" ? colors.primary : variant === "destructive" ? colors.destructive : "transparent";
  const fg =
    variant === "primary"
      ? colors.primaryFg
      : variant === "destructive"
        ? "#fff"
        : variant === "ghost"
          ? colors.foreground
          : colors.foreground;
  return (
    <Pressable
      disabled={disabled || loading}
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => [
        styles.button,
        small && styles.buttonSmall,
        {
          backgroundColor: variant === "outline" ? colors.card : bg,
          borderColor: variant === "outline" ? colors.controlBorder : "transparent",
        },
        variant === "primary" && styles.glow,
        variant === "primary" && { shadowColor: colors.primary },
        (pressed || disabled) && { opacity: disabled ? 0.45 : 0.75 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg} size="small" />
      ) : (
        <>
          {icon && <Icon name={icon} size={small ? 15 : 18} color={fg} />}
          <Text style={{ color: fg, fontSize: small ? 13 : 15, fontWeight: "600" }}>{title}</Text>
        </>
      )}
    </Pressable>
  );
}

export function IconButton({
  icon,
  onPress,
  color,
  size = 20,
  disabled,
  style,
}: {
  icon: IconName;
  onPress: () => void;
  color?: string;
  size?: number;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      hitSlop={2}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.iconButton, (pressed || disabled) && { opacity: disabled ? 0.3 : 0.5 }, style]}
    >
      <Icon name={icon} size={size} color={color ?? colors.mutedFg} />
    </Pressable>
  );
}

export function SmallLink({ title, icon, onPress }: { title: string; icon?: IconName; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable onPress={onPress} hitSlop={8} style={({ pressed }) => [styles.row, { gap: 4, opacity: pressed ? 0.5 : 1 }]}>
      {icon && <Icon name={icon} size={15} color={colors.foreground} />}
      <T size={13} weight="600">
        {title}
      </T>
    </Pressable>
  );
}

/** Tick box used for habits, debts and installments. */
export function CheckBox({
  checked,
  onPress,
  color,
  size = 24,
  disabled,
  outline,
}: {
  checked: boolean;
  onPress: () => void;
  color?: string;
  size?: number;
  disabled?: boolean;
  /** The habit card's box on the web: stays light when ticked, with a coloured rim and tick. */
  outline?: boolean;
}) {
  const { colors } = useTheme();
  const c = color ?? colors.primary;
  const filled = checked && !outline;
  return (
    <Pressable
      hitSlop={6}
      disabled={disabled}
      onPress={() => {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
        onPress();
      }}
      style={({ pressed }) => [
        {
          width: size,
          height: size,
          borderRadius: 4,
          borderWidth: filled ? 0 : outline ? 2 : 1.5,
          borderColor: checked ? c : colors.checkBorder,
          backgroundColor: filled ? c : colors.checkFill,
          alignItems: "center",
          justifyContent: "center",
          // A small drop shadow lifts the box off the frosted card behind it.
          shadowColor: filled ? c : "#1c1f3a",
          shadowOpacity: filled ? 0.18 : colors.checkShadow,
          shadowRadius: filled ? 3 : 1.5,
          shadowOffset: { width: 0, height: 1 },
          opacity: disabled ? 0.4 : pressed ? 0.7 : 1,
          transform: [{ scale: pressed ? 0.92 : 1 }],
        },
      ]}
    >
      {checked && (
        <Icon
          name="checkmark"
          size={size * 0.56}
          strokeWidth={outline ? 3 : 2}
          color={outline ? c : c === colors.primary ? colors.primaryFg : "#fff"}
        />
      )}
    </Pressable>
  );
}

export function ProgressBar({ value, color, height = 5 }: { value: number; color?: string; height?: number }) {
  const { colors } = useTheme();
  return (
    <View style={{ height, borderRadius: 2, backgroundColor: colors.secondary, overflow: "hidden" }}>
      <View
        style={{
          width: `${Math.max(0, Math.min(100, value))}%`,
          height: "100%",
          borderRadius: 2,
          backgroundColor: color ?? colors.primary,
        }}
      />
    </View>
  );
}

export function Badge({ text, color, bg, icon }: { text: string; color: string; bg: string; icon?: IconName }) {
  return (
    <View style={[styles.badge, { backgroundColor: bg }]}>
      {icon && <Icon name={icon} size={11} color={color} />}
      <Text style={{ color, fontSize: 11, fontWeight: "600" }}>{text}</Text>
    </View>
  );
}

/* ---------- Segmented control ---------- */

export function Segmented<V extends string>({
  value,
  onChange,
  options,
  style,
}: {
  value: V;
  onChange: (v: V) => void;
  options: { value: V; label: string; icon?: IconName; badge?: number }[];
  style?: StyleProp<ViewStyle>;
}) {
  const { colors, mode } = useTheme();
  return (
    <View style={[styles.segmented, { backgroundColor: colors.muted, borderColor: colors.glassBorder }, style]}>
      <GlassFill fill={colors.glassCard} radius={radius.md} intensity={20} />
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => {
              if (!active) tap();
              onChange(o.value);
            }}
            style={[
              styles.segment,
              active && {
                backgroundColor: colors.card,
                shadowColor: "#000",
                shadowOpacity: 0.08,
                shadowRadius: 4,
                shadowOffset: { width: 0, height: 1 },
              },
            ]}
          >
            {o.icon && <Icon name={o.icon} size={15} color={active ? colors.activeInk : colors.mutedFg} />}
            <Text
              numberOfLines={1}
              style={{ color: active ? colors.activeInk : colors.mutedFg, fontWeight: "600", fontSize: 13 }}
            >
              {o.label}
            </Text>
            {!!o.badge && (
              <View style={[styles.segBadge, { backgroundColor: colors.primarySoft }]}>
                <Text style={{ color: colors.activeInk, fontSize: 10, fontWeight: "700" }}>{o.badge}</Text>
              </View>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

export function Chip({ label, active, onPress, icon }: { label: string; active: boolean; onPress: () => void; icon?: IconName }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={() => {
        tap();
        onPress();
      }}
      style={[
        styles.chip,
        {
          borderColor: active ? colors.primary : colors.controlBorder,
          backgroundColor: active ? colors.primarySoft : colors.card,
        },
      ]}
    >
      {icon && <Icon name={icon} size={18} color={active ? colors.activeInk : colors.mutedFg} />}
      <Text numberOfLines={1} style={{ fontSize: 12, fontWeight: "500", color: active ? colors.activeInk : colors.mutedFg }}>
        {label}
      </Text>
    </Pressable>
  );
}

/* ---------- Form fields ---------- */

export function Field({
  label,
  required,
  error,
  children,
  right,
  style,
}: {
  label?: string;
  required?: boolean;
  error?: string;
  children: ReactNode;
  right?: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  return (
    <View style={[{ marginBottom: 14 }, style]}>
      {(label || right) && (
        <View style={[styles.sectionHeader, { marginBottom: 6 }]}>
          <T size={13} weight="600">
            {label}
            {required && <Text style={{ color: colors.destructive }}> *</Text>}
          </T>
          {right}
        </View>
      )}
      {children}
      {!!error && (
        <T size={12} color={colors.destructive} style={{ marginTop: 4 }}>
          {error}
        </T>
      )}
    </View>
  );
}

export function Input({ error, style, right, left, ...props }: TextInputProps & { error?: boolean; right?: ReactNode; left?: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View
      style={[
        styles.input,
        { backgroundColor: colors.card, borderColor: error ? colors.destructive : colors.controlBorder },
      ]}
    >
      {left}
      <TextInput
        placeholderTextColor={colors.mutedFg}
        style={[{ flex: 1, color: colors.foreground, fontSize: 16, paddingVertical: 11 }, style]}
        {...props}
      />
      {right}
    </View>
  );
}

/** Money / count input: digits grouped as you type; `decimal` allows cents. */
export function NumberInput({
  value,
  onChange,
  decimal,
  error,
  suffix,
  prefix,
  placeholder,
  large,
}: {
  value: number | null;
  onChange: (v: number | null) => void;
  decimal?: boolean;
  error?: boolean;
  suffix?: string;
  prefix?: string;
  placeholder?: string;
  /** A big amount, the main figure of the form. */
  large?: boolean;
}) {
  const { colors } = useTheme();
  const format = (v: number | null) => (v === null ? "" : decimal ? String(v) : groupDigits(v));
  const [text, setText] = useState(format(value));

  // Follow outside changes (form reset, quick-fill buttons) but not our own typing.
  useEffect(() => {
    const parsed = parse(text);
    if (parsed !== value) setText(format(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  function parse(t: string) {
    const clean = decimal ? t.replace(",", ".").replace(/[^\d.]/g, "") : t.replace(/[^\d]/g, "");
    if (!clean) return null;
    const n = Number(clean);
    return Number.isFinite(n) ? n : null;
  }

  return (
    <Input
      value={text}
      error={error}
      style={large ? { fontSize: 30, fontWeight: "700", paddingVertical: 14, letterSpacing: -0.5 } : undefined}
      placeholder={placeholder ?? (decimal ? "0.00" : "0")}
      keyboardType={decimal ? "decimal-pad" : "number-pad"}
      onChangeText={(t) => {
        const n = parse(t);
        if (decimal) {
          const clean = t.replace(",", ".").replace(/[^\d.]/g, "");
          const [i, f] = clean.split(".");
          setText(f !== undefined ? `${i}.${f.slice(0, 2)}` : i);
        } else {
          setText(n === null ? "" : groupDigits(n));
        }
        onChange(n);
      }}
      right={
        suffix || prefix ? (
          <T muted size={large ? 20 : 14} weight={large ? "700" : "500"} style={{ marginLeft: 8 }}>
            {suffix ?? prefix}
          </T>
        ) : undefined
      }
    />
  );
}

export function CurrencyToggle({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.row, { borderRadius: 5, borderWidth: 1, borderColor: colors.controlBorder, backgroundColor: colors.card, overflow: "hidden" }]}>
      {CURRENCIES.map((c) => {
        const active = c.value === value;
        return (
          <Pressable
            key={c.value}
            onPress={() => {
              tap();
              onChange(c.value);
            }}
            style={{ minWidth: 64, paddingVertical: 8, paddingHorizontal: 10, alignItems: "center", backgroundColor: active ? colors.primary : "transparent" }}
          >
            <Text style={{ fontSize: 14, fontWeight: "600", color: active ? colors.primaryFg : colors.mutedFg }}>{c.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const CURRENCY_INFO: Record<string, { name: string; code: string; symbol: string }> = {
  " so'm": { name: "So'm", code: "UZS", symbol: "so'm" },
  $: { name: "Dollar", code: "USD", symbol: "$" },
};

/** A full-width currency choice: two clear options with the currency's name and code. */
export function CurrencyPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: "row", gap: 8 }} accessibilityRole="radiogroup">
      {CURRENCIES.map((c) => {
        const info = CURRENCY_INFO[c.value] ?? { name: c.label, code: "", symbol: c.label };
        const active = c.value === value;
        return (
          <Pressable
            key={c.value}
            accessibilityRole="radio"
            accessibilityState={{ selected: active }}
            onPress={() => {
              tap();
              onChange(c.value);
            }}
            style={({ pressed }) => [
              styles.currencyOption,
              {
                borderColor: active ? colors.primary : colors.controlBorder,
                backgroundColor: active ? colors.primarySoft : colors.card,
                opacity: pressed ? 0.8 : 1,
              },
            ]}
          >
            <View style={[styles.currencySymbol, { backgroundColor: active ? colors.primary : colors.secondary }]}>
              <Text style={{ fontSize: info.symbol.length > 1 ? 11 : 16, fontWeight: "800", color: active ? colors.primaryFg : colors.mutedFg }}>
                {info.symbol}
              </Text>
            </View>
            <View style={{ flex: 1 }}>
              <T size={14} weight="700" color={active ? colors.activeInk : colors.foreground}>
                {info.name}
              </T>
              <T size={10} muted>
                {info.code}
              </T>
            </View>
            {active && <Icon name="checkmark" size={16} color={colors.primary} strokeWidth={3} />}
          </Pressable>
        );
      })}
    </View>
  );
}

function parseKey(key: string) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

/** A date (YYYY-MM-DD). `optional` adds a "pick" placeholder and a clear button. */
export function DateField({
  value,
  onChange,
  optional,
  minimumDate,
  maximumDate,
  error,
}: {
  value: string | undefined;
  onChange: (v: string | undefined) => void;
  optional?: boolean;
  minimumDate?: Date;
  maximumDate?: Date;
  error?: boolean;
}) {
  const { colors, mode } = useTheme();
  if (!value) {
    return (
      <Pressable
        onPress={() => {
          const today = new Date();
          const start = minimumDate && minimumDate > today ? minimumDate : today;
          onChange(dateKey(start));
        }}
        style={[styles.input, { backgroundColor: colors.card, borderColor: error ? colors.destructive : colors.controlBorder, paddingVertical: 12 }]}
      >
        <Icon name="calendar-outline" size={18} color={colors.mutedFg} />
        <T muted size={15} style={{ marginLeft: 8 }}>
          Sanani tanlang
        </T>
      </Pressable>
    );
  }
  return (
    <View style={[styles.row, { gap: 8 }]}>
      <DateTimePicker
        value={parseKey(value)}
        mode="date"
        display="compact"
        themeVariant={mode}
        accentColor={colors.primary}
        locale="uz-UZ"
        minimumDate={minimumDate}
        maximumDate={maximumDate}
        onChange={(_, d) => d && onChange(dateKey(d))}
        style={{ marginLeft: -8 }}
      />
      {optional && <IconButton icon="close-circle" onPress={() => onChange(undefined)} />}
    </View>
  );
}

/** Optional HH:mm time. */
export function TimeField({ value, onChange }: { value: string | undefined; onChange: (v: string | undefined) => void }) {
  const { colors, mode } = useTheme();
  if (!value) {
    return (
      <Pressable
        onPress={() => onChange("08:00")}
        style={[styles.input, { backgroundColor: colors.card, borderColor: colors.controlBorder, paddingVertical: 12 }]}
      >
        <Icon name="time-outline" size={18} color={colors.mutedFg} />
        <T muted size={15} style={{ marginLeft: 8 }}>
          Vaqtsiz
        </T>
      </Pressable>
    );
  }
  const [h, m] = value.split(":").map(Number);
  const d = new Date();
  d.setHours(h, m, 0, 0);
  return (
    <View style={[styles.row, { gap: 8 }]}>
      <DateTimePicker
        value={d}
        mode="time"
        display="compact"
        locale="en-GB"
        themeVariant={mode}
        accentColor={colors.primary}
        onChange={(_, t) =>
          t && onChange(`${String(t.getHours()).padStart(2, "0")}:${String(t.getMinutes()).padStart(2, "0")}`)
        }
        style={{ marginLeft: -8 }}
      />
      <IconButton icon="close-circle" onPress={() => onChange(undefined)} />
    </View>
  );
}

/* ---------- Sheet (iOS page sheet form) ---------- */

/**
 * A create / edit form shown as its own page: it slides in from the right over the
 * section it came from, with a back button and the title in a glass header and the
 * save button at the bottom. Closing slides it back out to the section's list.
 */
export function Sheet({
  visible,
  title,
  onClose,
  onSubmit,
  submitLabel = "Saqlash",
  saving,
  children,
  footer,
  description,
}: {
  visible: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  onSubmit?: () => void;
  submitLabel?: string;
  saving?: boolean;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const slide = useRef(new Animated.Value(width)).current;
  // Stays mounted while the page slides out after `visible` turns false.
  const [mounted, setMounted] = useState(visible);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      slide.setValue(width);
      Animated.timing(slide, { toValue: 0, duration: 280, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    } else if (mounted) {
      Animated.timing(slide, { toValue: width, duration: 220, easing: Easing.in(Easing.cubic), useNativeDriver: true }).start(() =>
        setMounted(false),
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const close = () => {
    if (!saving) onClose();
  };

  if (!mounted) return null;

  return (
    <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={close}>
      <Animated.View style={{ flex: 1, backgroundColor: colors.canvas, transform: [{ translateX: slide }] }}>
        <Backdrop />
        <View style={[styles.pageHeader, { paddingTop: insets.top + 6, borderBottomColor: colors.headerBorder }]}>
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <BlurView intensity={40} tint="dark" style={StyleSheet.absoluteFill} />
            <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.headerBg }]} />
          </View>
          <Pressable onPress={close} disabled={saving} hitSlop={8} style={({ pressed }) => [styles.pageBack, pressed && { opacity: 0.5 }]}>
            <Icon name="chevron-back" size={22} color={colors.headerFg} />
            <T size={15} color={colors.headerFg}>
              Orqaga
            </T>
          </Pressable>
          <T size={16} weight="700" color={colors.headerFg} numberOfLines={1} style={styles.pageTitle}>
            {title}
          </T>
          <View style={{ width: 84 }} />
        </View>
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ padding: 16, paddingTop: 12, paddingBottom: 16 }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          automaticallyAdjustKeyboardInsets
        >
          {!!description && (
            <T size={14} muted style={{ marginBottom: 16, lineHeight: 20 }}>
              {description}
            </T>
          )}
          {children}
          {footer}
        </ScrollView>
        {onSubmit && (
          <View style={[styles.pageFooter, { paddingBottom: insets.bottom + 4, borderTopColor: colors.panelBorder }]}>
            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              <BlurView intensity={40} tint={colors.blurTint} style={StyleSheet.absoluteFill} />
              <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.panel }]} />
            </View>
            <Button title={saving ? "Saqlanmoqda..." : submitLabel} onPress={onSubmit} disabled={saving} />
          </View>
        )}
        <ToastHost errorsOnly />
      </Animated.View>
    </Modal>
  );
}

/** The centred modal shell of the confirm dialog. */
export function DialogFrame({
  visible,
  onClose,
  title,
  description,
  showClose = true,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  showClose?: boolean;
  children: ReactNode;
}) {
  const { colors } = useTheme();
  const scale = useRef(new Animated.Value(0.95)).current;
  useEffect(() => {
    if (!visible) return;
    scale.setValue(0.95);
    Animated.spring(scale, { toValue: 1, useNativeDriver: true, speed: 22, bounciness: 4 }).start();
  }, [visible, scale]);

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Yopish">
          <BlurView intensity={8} tint={colors.blurTint} style={StyleSheet.absoluteFill} />
          <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.backdrop }]} />
        </Pressable>
        <View style={styles.dialogCentre} pointerEvents="box-none">
          <Animated.View
            style={[
              styles.dialog,
              { borderColor: colors.panelBorder, transform: [{ scale }] },
            ]}
          >
            <View style={[StyleSheet.absoluteFill, { borderRadius: 8, overflow: "hidden" }]} pointerEvents="none">
              <BlurView intensity={50} tint={colors.blurTint} style={StyleSheet.absoluteFill} />
              <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }]} />
            </View>
            <View style={{ gap: 6, paddingHorizontal: showClose ? 20 : 0 }}>
              <T size={18} weight="600" style={{ textAlign: "center" }}>
                {title}
              </T>
              {!!description && (
                <T size={14} muted style={{ textAlign: "center", lineHeight: 20 }}>
                  {description}
                </T>
              )}
            </View>
            {showClose && (
              <Pressable onPress={onClose} hitSlop={12} style={styles.dialogClose} accessibilityLabel="Yopish">
                <Icon name="close" size={16} color={colors.foreground} />
              </Pressable>
            )}
            {children}
          </Animated.View>
        </View>
      </KeyboardAvoidingView>
      {/* Errors raised while the dialog is open show above it. */}
      <ToastHost errorsOnly />
    </Modal>
  );
}

/* ---------- Misc ---------- */

export function confirmDelete(title: string, message: string, onConfirm: () => void, confirmLabel = "O'chirish") {
  confirm({ title, message, confirmLabel, onConfirm });
}

export function Avatar({ name, url, size = 36 }: { name: string; url?: string | null; size?: number }) {
  const { colors } = useTheme();
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
  if (url) {
    return <Image source={{ uri: apiAssetUrl(url) }} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.muted }} />;
  }
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: colors.primary,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text style={{ color: colors.primaryFg, fontWeight: "700", fontSize: size * 0.38 }}>{initials || "?"}</Text>
    </View>
  );
}

export const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center" },
  card: {
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: 12,
    shadowColor: "#273251",
    shadowOpacity: 0.06,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
  },
  glow: { shadowOpacity: 0.35, shadowRadius: 12, shadowOffset: { width: 0, height: 6 } },
  sectionHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  empty: {
    alignItems: "center",
    borderWidth: 1,
    borderStyle: "dashed",
    borderRadius: radius.xl,
    paddingVertical: 32,
    paddingHorizontal: 24,
  },
  emptyIcon: { width: 56, height: 56, borderRadius: 8, alignItems: "center", justifyContent: "center", marginBottom: 14 },
  notice: { borderWidth: 1, borderStyle: "dashed", borderRadius: radius.md, padding: 16 },
  button: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 18,
    paddingVertical: 13,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  buttonSmall: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.sm },
  iconButton: { minWidth: 40, minHeight: 40, padding: 8, borderRadius: 6, alignItems: "center", justifyContent: "center" },
  badge: { flexDirection: "row", alignItems: "center", gap: 3, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 4 },
  segmented: { flexDirection: "row", borderRadius: radius.md, padding: 3, borderWidth: 1, overflow: "hidden" },
  segment: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingVertical: 8,
    borderRadius: 5,
  },
  segBadge: { borderRadius: 3, paddingHorizontal: 6, paddingVertical: 1 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  input: { flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: 12 },
  dialogCentre: { flex: 1, justifyContent: "center", alignItems: "center", paddingVertical: 48, paddingHorizontal: 16 },
  dialog: {
    width: "100%",
    maxWidth: 512,
    maxHeight: "100%",
    alignSelf: "center",
    borderRadius: 8,
    borderWidth: 1,
    padding: 24,
    gap: 16,
    shadowColor: "#0a0e28",
    shadowOpacity: 0.35,
    shadowRadius: 30,
    shadowOffset: { width: 0, height: 24 },
  },
  currencyOption: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1.5, borderRadius: 6, paddingHorizontal: 10, paddingVertical: 7 },
  currencySymbol: { width: 28, height: 28, borderRadius: 5, alignItems: "center", justifyContent: "center" },
  dialogClose: { position: "absolute", right: 16, top: 16, opacity: 0.7 },
  pageHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 8,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  pageBack: { flexDirection: "row", alignItems: "center", width: 84, paddingVertical: 6 },
  pageTitle: { flex: 1, textAlign: "center", marginHorizontal: 4 },
  pageFooter: { paddingHorizontal: 16, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth },
});
