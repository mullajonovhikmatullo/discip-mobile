import { Icon } from "../../ui/icon";
import * as Haptics from "expo-haptics";
import { Tabs, type BottomTabBarProps } from "expo-router/js-tabs";
import { BlurView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import MaskedViewBase from "@react-native-masked-view/masked-view";
import * as Notifications from "expo-notifications";
import { router } from "expo-router";
import { ComponentType, ReactElement, ReactNode, useEffect, useState } from "react";
import { AppState, Pressable, StyleProp, StyleSheet, Text, View, ViewStyle } from "react-native";
import Svg, { Path } from "react-native-svg";
import { requestCreateItem } from "../../lib/events";
import { refreshMoneyReminders } from "../../lib/money-reminders";
import { IconName } from "../../ui/components";
import { useTheme } from "../../ui/theme";

const TABS: Record<string, { label: string; icon: IconName; iconActive: IconName }> = {
  index: { label: "Odatlar", icon: "calendar-outline", iconActive: "calendar" },
  expenses: { label: "Xarajatlar", icon: "wallet-outline", iconActive: "wallet" },
  todos: { label: "Rejalar", icon: "list-outline", iconActive: "list" },
  debts: { label: "Qarzlar", icon: "cash-outline", iconActive: "cash" },
};

// Its bundled types predate React 19's class component typing.
const MaskedView = MaskedViewBase as unknown as ComponentType<{
  style?: StyleProp<ViewStyle>;
  maskElement: ReactElement;
  children?: ReactNode;
}>;

const BAR_HEIGHT = 84;
const FAB = 64;
/** Where the add button's centre sits, measured down from the bar's top edge. */
const FAB_CENTRE_Y = 26;

/**
 * The bar's outline: square to the screen edges, with a round cradle around the add
 * button. The cradle (r 40) is concentric with the 64pt button, leaving an even 8pt
 * gap, and tight shoulder arcs (r 3) turn its edges sharply into the top line.
 * Ported from the web client's lib/bottom-nav-shape.ts.
 */
function barPath(width: number, height: number) {
  const cx = width / 2;
  const cy = FAB_CENTRE_Y;
  const cradle = 40;
  const shoulder = 3;
  const dist = cradle + shoulder;
  const shoulderOffset = Math.sqrt(dist ** 2 - (cy - shoulder) ** 2);
  const tangentOffset = (shoulderOffset * cradle) / dist;
  const tangentY = cy + ((shoulder - cy) * cradle) / dist;
  return [
    "M 0 0",
    `H ${cx - shoulderOffset}`,
    `A ${shoulder} ${shoulder} 0 0 1 ${cx - tangentOffset} ${tangentY}`,
    `A ${cradle} ${cradle} 0 1 0 ${cx + tangentOffset} ${tangentY}`,
    `A ${shoulder} ${shoulder} 0 0 1 ${cx + shoulderOffset} 0`,
    `H ${width}`,
    `V ${height}`,
    "H 0",
    "Z",
  ].join(" ");
}

function TabBar({ state, navigateToTab, insets }: BottomTabBarProps) {
  const { colors } = useTheme();
  const [width, setWidth] = useState(0);
  const routes = state.routes;

  const renderTab = (index: number) => {
    const route = routes[index];
    if (!route) return null;
    const meta = TABS[route.name];
    const focused = state.index === index;
    return (
      <Pressable
        key={route.key}
        onPress={() => {
          if (!focused) void Haptics.selectionAsync().catch(() => undefined);
          navigateToTab(route.key);
        }}
        style={styles.tab}
        accessibilityRole="tab"
        accessibilityState={{ selected: focused }}
      >
        {/* One block: the active background holds both the icon and its label. */}
        <View style={[styles.pill, focused && { backgroundColor: colors.primarySoft }]}>
          <Icon
            name={focused ? meta.iconActive : meta.icon}
            size={20}
            strokeWidth={focused ? 2.5 : 2}
            color={focused ? colors.primary : colors.mutedFg}
          />
          <Text numberOfLines={1} style={[styles.label, { color: focused ? colors.primary : colors.mutedFg }]}>
            {meta.label}
          </Text>
        </View>
      </Pressable>
    );
  };

  const height = BAR_HEIGHT + insets.bottom;
  const path = width > 0 ? barPath(width, height) : "";

  return (
    <View
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={[styles.bar, { height, paddingBottom: insets.bottom }]}
    >
      {/* Glass cut to the bar's shape: a round cradle opens around the add button,
          with a gap on its sides and bottom, as on the web (bottom-nav-shape.ts). */}
      {width > 0 && (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <MaskedView
            style={StyleSheet.absoluteFill}
            maskElement={
              <Svg width={width} height={height}>
                <Path d={path} fill="#000" />
              </Svg>
            }
          >
            <BlurView intensity={40} tint={colors.blurTint} style={StyleSheet.absoluteFill} />
          </MaskedView>
          <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
            <Path d={path} fill={colors.nav} stroke={colors.panelBorder} strokeWidth={1} />
          </Svg>
        </View>
      )}
      {renderTab(0)}
      {renderTab(1)}
      <View style={styles.centerSlot}>
        <Pressable
          onPress={() => {
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
            requestCreateItem();
          }}
          accessibilityLabel="Yangi ma'lumot qo'shish"
          style={({ pressed }) => [
            styles.fab,
            { shadowColor: colors.primary, transform: [{ scale: pressed ? 0.92 : 1 }] },
          ]}
        >
          <LinearGradient colors={colors.gradientPrimary} style={[StyleSheet.absoluteFill, { borderRadius: FAB / 2 }]} />
          <Icon name="add" size={32} color={colors.primaryFg} />
        </Pressable>
      </View>
      {renderTab(2)}
      {renderTab(3)}
    </View>
  );
}

/** Keep debt / loan reminders current, and open the right section when one is tapped. */
function useReminderWiring() {
  useEffect(() => {
    void refreshMoneyReminders();
    const app = AppState.addEventListener("change", (state) => {
      if (state === "active") void refreshMoneyReminders();
    });
    const open = (response: Notifications.NotificationResponse | null) => {
      const route = response?.notification.request.content.data?.route;
      if (route === "/debts" || route === "/") router.navigate(route);
      else if (route === "/expenses?report=last") router.navigate({ pathname: "/expenses", params: { report: "last" } });
    };
    void Notifications.getLastNotificationResponseAsync().then(open).catch(() => undefined);
    const tapped = Notifications.addNotificationResponseReceivedListener(open);
    return () => {
      app.remove();
      tapped.remove();
    };
  }, []);
}

export default function TabsLayout() {
  useReminderWiring();
  return (
    <Tabs backBehavior="history" screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: "transparent" } }} tabBar={(props) => <TabBar {...props} />}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="expenses" />
      <Tabs.Screen name="todos" />
      <Tabs.Screen name="debts" />
      {/* Reached from the header menu; the tab bar shows no item for them. */}
      <Tabs.Screen name="profile" />
      <Tabs.Screen name="stats" />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: "row",
    alignItems: "flex-start",
    paddingTop: 10,
    paddingHorizontal: 6,
    shadowColor: "#1c1f3a",
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: -2 },
  },
  tab: { flex: 1, alignItems: "center" },
  pill: { alignSelf: "stretch", marginHorizontal: 2, alignItems: "center", justifyContent: "center", gap: 3, paddingVertical: 6, borderRadius: 6 },
  label: { fontSize: 10.5, fontWeight: "600" },
  centerSlot: { width: 88, alignItems: "center" },
  fab: {
    width: FAB,
    height: FAB,
    borderRadius: FAB / 2,
    // paddingTop of the bar is 10: lift the button so its centre lands on FAB_CENTRE_Y.
    marginTop: FAB_CENTRE_Y - FAB / 2 - 10,
    alignItems: "center",
    justifyContent: "center",
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
});
