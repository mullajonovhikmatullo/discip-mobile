import AsyncStorage from "@react-native-async-storage/async-storage";
import { createContext, ReactNode, useContext, useEffect, useMemo, useState } from "react";
import { useColorScheme } from "react-native";

/*
 * Glass theme, ported from the web client (intizom-client/src/styles/glass.css):
 * a coloured mesh behind every screen (ui/backdrop.tsx), translucent
 * blurred cards with a bright rim, and the store's indigo accent.
 *
 * `background` is transparent so the backdrop shows through; `canvas` is the
 * opaque base for places that need one.
 */
export const lightColors = {
  background: "transparent",
  canvas: "#d8dbea",
  foreground: "#18181b",
  /** Controls on glass: inputs, chips, unchecked boxes. */
  card: "rgba(255,255,255,0.5)",
  controlBorder: "rgba(255,255,255,0.66)",
  /** Unchecked tick boxes: a tinted rim and a lighter fill so they stand off the glass card. */
  checkBorder: "rgba(70,66,140,0.2)",
  checkFill: "rgba(255,255,255,0.72)",
  checkShadow: 0.06,
  glassCard: "rgba(255,255,255,0.62)",
  glassBorder: "rgba(255,255,255,0.65)",
  panel: "rgba(216,218,225,0.40)",
  panelBorder: "rgba(255,255,255,0.72)",
  nav: "rgba(255,255,255,0.55)",
  overlay: "rgba(244,245,250,0.88)",
  /** Top bars: a deep indigo after the brand colour, with light ink on it. */
  headerBg: "rgba(36,33,92,0.94)",
  headerFg: "#ffffff",
  headerMuted: "rgba(255,255,255,0.68)",
  headerBorder: "rgba(255,255,255,0.10)",
  headerControl: "rgba(255,255,255,0.12)",
  /** Dim layer under a dialog. */
  backdrop: "rgba(10,14,30,0.32)",
  blurTint: "light" as "light" | "dark",
  primary: "#5446e9",
  primaryFg: "#ffffff",
  primarySoft: "rgba(121,112,222,0.20)",
  activeInk: "#493ac4",
  secondary: "rgba(53,52,97,0.06)",
  muted: "rgba(53,52,97,0.06)",
  mutedFg: "#5f5f6e",
  border: "rgba(55,61,91,0.15)",
  success: "#14a877",
  successSoft: "rgba(31,179,131,0.14)",
  warning: "#e8920c",
  warningSoft: "rgba(245,161,28,0.16)",
  destructive: "#e5484d",
  destructiveSoft: "rgba(229,72,77,0.12)",
  gradientPrimary: ["#7451ed", "#5446e9"] as readonly [string, string],
  gradientSuccess: ["#22c48f", "#2cc6c6"] as readonly [string, string],
  gradientWarm: ["#f2724b", "#f7a83a"] as readonly [string, string],
  // Backdrop colour mesh.
  // A deeper lavender-grey base than the web page, so the white glass cards stand off it.
  mesh: ["rgba(104,112,240,0.42)", "rgba(90,165,240,0.36)", "rgba(160,120,240,0.36)", "rgba(90,195,210,0.30)"],
  meshBase: ["#dde0ee", "#cfd3e6"] as readonly [string, string],
};

export type Colors = typeof lightColors;

export const darkColors: Colors = {
  background: "transparent",
  canvas: "#090e22",
  foreground: "#f2f2f2",
  card: "rgba(125,136,159,0.15)",
  controlBorder: "rgba(192,207,255,0.12)",
  checkBorder: "rgba(192,207,255,0.24)",
  checkFill: "rgba(125,136,159,0.14)",
  checkShadow: 0.2,
  glassCard: "rgba(98,108,129,0.20)",
  glassBorder: "rgba(176,189,215,0.13)",
  panel: "rgba(15,20,34,0.48)",
  panelBorder: "rgba(169,184,211,0.14)",
  nav: "rgba(22,28,46,0.62)",
  overlay: "rgba(15,21,38,0.88)",
  headerBg: "rgba(28,30,72,0.92)",
  headerFg: "#f2f2f8",
  headerMuted: "rgba(242,242,248,0.62)",
  headerBorder: "rgba(192,207,255,0.14)",
  headerControl: "rgba(255,255,255,0.10)",
  backdrop: "rgba(2,4,12,0.45)",
  blurTint: "dark",
  primary: "#6355f6",
  primaryFg: "#ffffff",
  primarySoft: "rgba(103,96,206,0.22)",
  activeInk: "#aaa2ff",
  secondary: "rgba(219,227,255,0.06)",
  muted: "rgba(219,227,255,0.06)",
  mutedFg: "#a3a6b8",
  border: "rgba(181,195,230,0.17)",
  success: "#2bd39d",
  successSoft: "rgba(43,211,157,0.14)",
  warning: "#f7b23b",
  warningSoft: "rgba(247,178,59,0.16)",
  destructive: "#f2555a",
  destructiveSoft: "rgba(242,85,90,0.16)",
  gradientPrimary: ["#8162ff", "#6355f6"] as readonly [string, string],
  gradientSuccess: ["#22c48f", "#2cc6c6"] as readonly [string, string],
  gradientWarm: ["#f2724b", "#f7a83a"] as readonly [string, string],
  // Backdrop colour mesh.
  mesh: ["rgba(99,88,255,0.30)", "rgba(40,120,220,0.24)", "rgba(140,70,220,0.22)", "rgba(20,160,170,0.16)"],
  meshBase: ["#070b1a", "#0b1230"],
};

type ThemeMode = "light" | "dark";

interface ThemeValue {
  mode: ThemeMode;
  colors: Colors;
  toggle: () => void;
  currency: string;
}

const ThemeContext = createContext<ThemeValue | null>(null);
const THEME_KEY = "theme";

export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const [chosen, setChosen] = useState<ThemeMode | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(THEME_KEY).then((v) => {
      if (v === "light" || v === "dark") setChosen(v);
    });
  }, []);

  const mode: ThemeMode = chosen ?? (system === "dark" ? "dark" : "light");

  const value = useMemo<ThemeValue>(
    () => ({
      mode,
      colors: mode === "dark" ? darkColors : lightColors,
      currency: " so'm",
      toggle: () => {
        const next = mode === "dark" ? "light" : "dark";
        setChosen(next);
        void AsyncStorage.setItem(THEME_KEY, next);
      },
    }),
    [mode],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used inside ThemeProvider");
  return ctx;
}

/** Tight corners, after the straight cuts of the DS mark. */
export const radius = { sm: 4, md: 6, lg: 8, xl: 10 };
