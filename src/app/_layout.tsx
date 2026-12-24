import { DarkTheme, DefaultTheme, Stack, ThemeProvider as NavThemeProvider } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { ActivityIndicator, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AuthProvider, useAuth } from "../lib/auth";
import { Backdrop } from "../ui/backdrop";
import { ThemeProvider, useTheme } from "../ui/theme";
import { ConfirmHost } from "../ui/confirm";
import { ToastHost } from "../ui/toast";

/** Native header that frosts the backdrop instead of painting over it. */

function RootStack() {
  const { user, ready } = useAuth();
  const { colors, mode } = useTheme();
  const base = mode === "dark" ? DarkTheme : DefaultTheme;

  if (!ready) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.canvas }}>
        <Backdrop />
        <ActivityIndicator color={colors.mutedFg} />
      </View>
    );
  }

  return (
    <NavThemeProvider
      value={{
        ...base,
        colors: {
          ...base.colors,
          background: "transparent",
          card: colors.panel,
          text: colors.foreground,
          border: colors.border,
          primary: colors.primary,
        },
      }}
    >
      {/* Signed-in screens start with the dark indigo header: light status bar text.
          Login and register have no header, so they follow the theme. */}
      <StatusBar style={user || mode === "dark" ? "light" : "dark"} />
      <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <Backdrop />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: "transparent" } }}>
        <Stack.Protected guard={!!user}>
          <Stack.Screen name="(tabs)" />
        </Stack.Protected>
        <Stack.Protected guard={!user}>
          <Stack.Screen name="login" />
          <Stack.Screen name="register" />
        </Stack.Protected>
      </Stack>
      </View>
      <ConfirmHost />
      <ToastHost />
    </NavThemeProvider>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
    <SafeAreaProvider>
      <ThemeProvider>
        <AuthProvider>
          <RootStack />
        </AuthProvider>
      </ThemeProvider>
    </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
