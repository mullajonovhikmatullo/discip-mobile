import { Icon } from "./icon";
import { router } from "expo-router";
import { ReactNode, useState } from "react";
import {
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BlurView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Circle, G, Path } from "react-native-svg";
import { useAuth } from "../lib/auth";
import { Avatar, T } from "./components";
import { useTheme } from "./theme";

export const TAB_BAR_SPACE = 136;

/** The DS crown monogram (DS-Logo/DS/Web/DS-black.svg), drawn in the theme's ink. */
export function LogoMark({ height = 32, color }: { height?: number; color?: string }) {
  const { colors } = useTheme();
  const fill = color ?? colors.foreground;
  return (
    <Svg width={(height * 322) / 517} height={height} viewBox="0 -3 322 514">
      <G fill={fill}>
        <Path d="M 62,144 C 54,122 38,97 16,72 C 62,113 95,121 71,36 C 111,103 147,117 161,14 C 175,117 211,103 251,36 C 227,121 260,113 306,72 C 284,97 268,122 260,144 Z" />
        <Circle cx={16} cy={72} r={9.5} />
        <Circle cx={71} cy={36} r={11.5} />
        <Circle cx={161} cy={14} r={13} />
        <Circle cx={251} cy={36} r={11.5} />
        <Circle cx={306} cy={72} r={9.5} />
        <Path fillRule="evenodd" d="M 23,162 H 119 L 151,194 V 506 L 23,337 Z M 65,204 V 323 L 110,381 V 218 L 96,204 Z" />
        <Path fillRule="evenodd" d="M 171,162 H 299 V 290 L 258,249 V 204 H 212 V 228 L 299,315 V 337 L 171,506 V 264 L 212,305 V 381 L 256,325 L 171,240 Z" />
      </G>
    </Svg>
  );
}

export function BrandLogo({ size = 30, color }: { size?: number; color?: string }) {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: size * 0.3 }}>
      <LogoMark height={size * 1.15} color={color} />
      <Text style={{ color: color ?? colors.foreground, fontSize: size >= 40 ? size * 0.62 : 18, fontWeight: "700", letterSpacing: -0.4 }}>Discip</Text>
    </View>
  );
}

export function AppHeader() {
  const { colors, mode, toggle } = useTheme();
  const { user } = useAuth();
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.header, { paddingTop: insets.top + 10, borderBottomColor: colors.headerBorder }]}>
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <BlurView intensity={40} tint="dark" style={StyleSheet.absoluteFill} />
        <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.headerBg }]} />
      </View>
      <BrandLogo size={28} color={colors.headerFg} />
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
        <Pressable
          onPress={toggle}
          accessibilityLabel="Mavzuni o'zgartirish"
          style={({ pressed }) => [styles.headerBtn, pressed && { backgroundColor: colors.headerControl }]}
        >
          <Icon name={mode === "dark" ? "sunny" : "moon-outline"} size={20} color={colors.headerFg} />
        </Pressable>
        {/* The profile page holds everything the old menu offered (stats, sign-out). */}
        {user && (
          <Pressable
            onPress={() => router.navigate("/profile")}
            accessibilityLabel="Profil"
            style={({ pressed }) => [{ marginLeft: 4 }, pressed && { opacity: 0.7, transform: [{ scale: 0.96 }] }]}
          >
            {/* A gradient ring with a thin gap sets the avatar apart from the plain icon buttons. */}
            <LinearGradient colors={colors.gradientPrimary} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.avatarRing}>
              <View style={[styles.avatarGap, { backgroundColor: "#24215c" }]}>
                <Avatar name={user.name} url={user.avatarUrl} size={38} />
              </View>
            </LinearGradient>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const ACCOUNT_PAGES = [
  { href: "/profile", label: "Profil", icon: "person" },
  { href: "/stats", label: "Statistika", icon: "chart" },
] as const;

/**
 * The header of the account pages (Profil, Statistika), reached from the avatar
 * menu: back to where you came from, the page title, the theme switch, and a
 * switch between the two pages underneath.
 */
export function AccountHeader({ current }: { current: "/profile" | "/stats" }) {
  const { colors, mode, toggle } = useTheme();
  const insets = useSafeAreaInsets();
  const title = ACCOUNT_PAGES.find((p) => p.href === current)!.label;
  const back = () => (router.canGoBack() ? router.back() : router.navigate("/"));

  return (
    <View style={[styles.accountHeader, { paddingTop: insets.top + 6, borderBottomColor: colors.headerBorder }]}>
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <BlurView intensity={40} tint="dark" style={StyleSheet.absoluteFill} />
        <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.headerBg }]} />
      </View>
      <View style={styles.accountTop}>
        <Pressable onPress={back} hitSlop={8} accessibilityLabel="Orqaga" style={({ pressed }) => [styles.accountBack, pressed && { opacity: 0.5 }]}>
          <Icon name="chevron-back" size={22} color={colors.headerFg} />
          <T size={15} color={colors.headerFg}>
            Orqaga
          </T>
        </Pressable>
        <T size={17} weight="700" color={colors.headerFg} style={{ flex: 1, textAlign: "center" }} numberOfLines={1}>
          {title}
        </T>
        <View style={{ width: 92, alignItems: "flex-end" }}>
          <Pressable
            onPress={toggle}
            accessibilityLabel="Mavzuni o'zgartirish"
            style={({ pressed }) => [styles.headerBtn, pressed && { backgroundColor: colors.headerControl }]}
          >
            <Icon name={mode === "dark" ? "sunny" : "moon-outline"} size={20} color={colors.headerFg} />
          </Pressable>
        </View>
      </View>
      <View style={[styles.accountTabs, { backgroundColor: colors.headerControl, borderColor: colors.headerBorder }]}>
        {ACCOUNT_PAGES.map((p) => {
          const active = p.href === current;
          return (
            <Pressable
              key={p.href}
              onPress={() => !active && router.navigate(p.href)}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              style={[
                styles.accountTab,
                active && { backgroundColor: colors.headerFg, shadowColor: "#000", shadowOpacity: 0.15, shadowRadius: 3, shadowOffset: { width: 0, height: 1 } },
              ]}
            >
              <Icon name={p.icon} size={15} color={active ? colors.primary : colors.headerMuted} />
              <T size={13} weight="600" color={active ? "#1b1a3a" : colors.headerMuted}>
                {p.label}
              </T>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** A tab screen: app header, then pull-to-refresh content above the tab bar. */
export function Screen({
  children,
  onRefresh,
  onEndReached,
  header = true,
  scrollEnabled = true,
  account,
}: {
  /** An account page: shows AccountHeader in place of the app header. */
  account?: "/profile" | "/stats";
  children: ReactNode;
  onRefresh?: () => Promise<unknown>;
  onEndReached?: () => void;
  header?: boolean;
  /** Turned off while a row is being dragged. */
  scrollEnabled?: boolean;
}) {
  const { colors } = useTheme();
  const [refreshing, setRefreshing] = useState(false);

  const refresh = async () => {
    if (!onRefresh) return;
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!onEndReached) return;
    const { layoutMeasurement, contentOffset, contentSize } = e.nativeEvent;
    if (layoutMeasurement.height + contentOffset.y >= contentSize.height - 400) onEndReached();
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      {account ? <AccountHeader current={account} /> : header && <AppHeader />}
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: TAB_BAR_SPACE, gap: 18 }}
        refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.mutedFg} /> : undefined}
        onScroll={onScroll}
        scrollEventThrottle={200}
        keyboardShouldPersistTaps="handled"
        scrollEnabled={scrollEnabled}
      >
        {children}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  accountHeader: { paddingHorizontal: 12, paddingBottom: 10, borderBottomWidth: StyleSheet.hairlineWidth, gap: 10 },
  accountTop: { flexDirection: "row", alignItems: "center" },
  accountBack: { flexDirection: "row", alignItems: "center", width: 92, paddingVertical: 6 },
  accountTabs: { flexDirection: "row", borderRadius: 6, borderWidth: 1, padding: 3, marginHorizontal: 4 },
  accountTab: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 7, borderRadius: 4, borderWidth: 1, borderColor: "transparent" },
  headerBtn: { width: 40, height: 40, borderRadius: 6, alignItems: "center", justifyContent: "center" },
  avatarRing: { width: 48, height: 48, borderRadius: 24, padding: 2, alignItems: "center", justifyContent: "center" },
  avatarGap: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
});
