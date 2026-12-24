import { BlurView } from "expo-blur";
import { ReactNode, useEffect, useRef, useState } from "react";
import { Animated, Modal, Pressable, StyleSheet, View } from "react-native";
import { T, tap } from "./components";
import { Icon, IconName } from "./icon";
import { useTheme } from "./theme";

export type MenuAnchor = { x: number; y: number; width: number; height: number };
export type MenuItem = { label: string; icon: IconName; onPress: () => void; destructive?: boolean };

/**
 * A dropdown under its trigger, as the web client's DropdownMenu: a small frosted
 * panel that fades and zooms in, with an optional label above the items.
 * The trigger measures itself (measureInWindow) and passes the box as `anchor`.
 */
export function PopoverMenu({
  anchor,
  onClose,
  align = "end",
  width = 224,
  label,
  items,
}: {
  anchor: MenuAnchor | null;
  onClose: () => void;
  align?: "start" | "end";
  width?: number;
  label?: ReactNode;
  items: MenuItem[];
}) {
  const { colors } = useTheme();
  const anim = useRef(new Animated.Value(0)).current;
  const pending = useRef<(() => void) | null>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (anchor) setVisible(true);
  }, [anchor]);
  useEffect(() => {
    if (!anchor) return;
    anim.setValue(0);
    Animated.timing(anim, { toValue: 1, duration: 160, useNativeDriver: true }).start();
  }, [anchor, anim]);

  if (!anchor && !visible) return null;
  const box = anchor ?? { x: 0, y: 0, width: 0, height: 0 };
  const top = box.y + box.height + 4;
  const position = align === "end" ? { left: box.x + box.width - width } : { left: box.x };

  const finish = () => {
    const run = pending.current;
    pending.current = null;
    onClose();
    run?.();
  };

  return (
    <Modal visible={visible && !!anchor} transparent animationType="none" onRequestClose={onClose} onDismiss={finish}>
      <Pressable style={StyleSheet.absoluteFill} onPress={() => setVisible(false)} />
      <Animated.View
        style={[
          styles.panel,
          {
            top,
            width,
            ...position,
            borderColor: colors.panelBorder,
            opacity: anim,
            transform: [
              { scale: anim.interpolate({ inputRange: [0, 1], outputRange: [0.95, 1] }) },
              { translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [-6, 0] }) },
            ],
          },
        ]}
      >
        <View style={[StyleSheet.absoluteFill, { borderRadius: 5, overflow: "hidden" }]} pointerEvents="none">
          <BlurView intensity={50} tint={colors.blurTint} style={StyleSheet.absoluteFill} />
          <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }]} />
        </View>
        {label && (
          <>
            <View style={{ paddingHorizontal: 8, paddingVertical: 6 }}>{label}</View>
            <View style={[styles.separator, { backgroundColor: colors.border }]} />
          </>
        )}
        {items.map((item) => {
          const color = item.destructive ? colors.destructive : colors.foreground;
          return (
            <Pressable
              key={item.label}
              onPress={() => {
                tap();
                // Close first; the action runs from onDismiss once iOS has removed the menu.
                pending.current = item.onPress;
                setVisible(false);
              }}
              style={({ pressed }) => [styles.item, pressed && { backgroundColor: colors.muted }]}
            >
              <Icon name={item.icon} size={16} color={color} />
              <T size={14} color={color}>
                {item.label}
              </T>
            </Pressable>
          );
        })}
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  panel: {
    position: "absolute",
    borderRadius: 5,
    borderWidth: 1,
    padding: 4,
    shadowColor: "#0a0e28",
    shadowOpacity: 0.25,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 10 },
  },
  separator: { height: StyleSheet.hairlineWidth, marginHorizontal: -4, marginVertical: 4 },
  item: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 8, paddingVertical: 9, borderRadius: 2 },
});
