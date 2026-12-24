import { Icon } from "./icon";
import * as Haptics from "expo-haptics";
import { useEffect, useRef, useState } from "react";
import { Animated, StyleSheet, Text } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "./theme";

type Kind = "success" | "error" | "warning";
interface Item {
  id: number;
  kind: Kind;
  text: string;
}

/**
 * Mounted hosts; the newest that takes the kind shows the toast. A sheet mounts an
 * errors-only host: a failed save shows above it, while the success toast, sent just
 * before the sheet closes, goes to the screen behind it.
 */
type Show = ((kind: Kind, text: string) => void) & { errorsOnly?: boolean };
const hosts: Show[] = [];
const push = (kind: Kind, text: string) => {
  const host = [...hosts].reverse().find((h) => kind === "error" || !h.errorsOnly);
  host?.(kind, text);
};

export const toast = {
  success: (text: string) => push("success", text),
  error: (text: string) => push("error", text),
  /** A heads-up after a save that went through (e.g. a budget nearly used up). */
  warning: (text: string) => push("warning", text),
};

export function ToastHost({ errorsOnly = false }: { errorsOnly?: boolean }) {
  const [item, setItem] = useState<Item | null>(null);
  const anim = useRef(new Animated.Value(0)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();

  useEffect(() => {
    let id = 0;
    const show: Show = (kind: Kind, text: string) => {
      if (timer.current) clearTimeout(timer.current);
      setItem({ id: ++id, kind, text });
      void Haptics.notificationAsync(
        kind === "success"
          ? Haptics.NotificationFeedbackType.Success
          : kind === "warning"
            ? Haptics.NotificationFeedbackType.Warning
            : Haptics.NotificationFeedbackType.Error,
      ).catch(() => undefined);
      anim.setValue(0);
      Animated.spring(anim, { toValue: 1, useNativeDriver: true, friction: 8 }).start();
      timer.current = setTimeout(() => {
        Animated.timing(anim, { toValue: 0, duration: 200, useNativeDriver: true }).start(() => setItem(null));
      }, 2600);
    };
    show.errorsOnly = errorsOnly;
    hosts.push(show);
    return () => {
      const i = hosts.indexOf(show);
      if (i >= 0) hosts.splice(i, 1);
      if (timer.current) clearTimeout(timer.current);
    };
  }, [anim, errorsOnly]);

  if (!item) return null;
  const color = item.kind === "success" ? colors.success : item.kind === "warning" ? colors.warning : colors.destructive;

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.toast,
        {
          top: insets.top + 8,
          backgroundColor: colors.overlay,
          borderColor: colors.panelBorder,
          opacity: anim,
          transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [-30, 0] }) }],
        },
      ]}
    >
      <Icon name={item.kind === "success" ? "checkmark-circle" : item.kind === "warning" ? "warning" : "alert-circle"} size={20} color={color} />
      <Text style={[styles.text, { color: colors.foreground }]}>{item.text}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  toast: {
    position: "absolute",
    left: 16,
    right: 16,
    zIndex: 1000,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: "#000",
    shadowOpacity: 0.12,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
  },
  text: { flex: 1, fontSize: 14, fontWeight: "500" },
});
