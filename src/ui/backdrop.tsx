import { memo } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from "react-native-svg";
import { useTheme } from "./theme";

/** "rgba(r,g,b,a)" → colour and opacity, which SVG gradient stops take separately. */
function split(rgba: string) {
  const m = rgba.match(/rgba?\(([^)]+)\)/);
  if (!m) return { color: rgba, opacity: 1 };
  const [r, g, b, a = "1"] = m[1].split(",").map((x) => x.trim());
  return { color: `rgb(${r},${g},${b})`, opacity: Number(a) };
}

/** Two gradient stops, as an array: gradients take Stop elements, not a fragment. */
function stops(from: string, to: string, at = 1) {
  const a = split(from);
  const b = split(to);
  return [
    <Stop key="a" offset="0" stopColor={a.color} stopOpacity={a.opacity} />,
    <Stop key="b" offset={String(at)} stopColor={b.color} stopOpacity={b.opacity} />,
  ];
}

/**
 * The canvas behind every screen, as the web client's html colour mesh in
 * styles/glass.css: four soft colour glows over a pale (or deep navy) base, which
 * the glass cards frost. No picture on top of it.
 */
export const Backdrop = memo(function Backdrop() {
  const { colors } = useTheme();
  const { width: w, height: h } = useWindowDimensions();
  const [m1, m2, m3, m4] = colors.mesh;
  const clear = "rgba(0,0,0,0)";
  const glows = [
    { id: "m1", c: m1, cx: 0, cy: 0, rx: 0.6, ry: 0.5 },
    { id: "m2", c: m2, cx: w, cy: h * 0.1, rx: 0.5, ry: 0.45 },
    { id: "m3", c: m3, cx: w * 0.85, cy: h, rx: 0.55, ry: 0.5 },
    { id: "m4", c: m4, cx: w * 0.1, cy: h * 0.95, rx: 0.45, ry: 0.4 },
  ];

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width={w} height={h} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id="base" x1="0.33" y1="0" x2="0.67" y2="1">
            <Stop offset="0" stopColor={colors.meshBase[0]} />
            <Stop offset="1" stopColor={colors.meshBase[1]} />
          </LinearGradient>
          {glows.map((g) => (
            <RadialGradient
              key={g.id}
              id={g.id}
              cx={g.cx}
              cy={g.cy}
              rx={Math.max(w, h) * g.rx}
              ry={h * g.ry}
              fx={g.cx}
              fy={g.cy}
              gradientUnits="userSpaceOnUse"
            >
              {stops(g.c, clear, 0.7)}
            </RadialGradient>
          ))}
        </Defs>
        <Rect width={w} height={h} fill="url(#base)" />
        {glows.map((g) => (
          <Rect key={g.id} width={w} height={h} fill={`url(#${g.id})`} />
        ))}
      </Svg>
    </View>
  );
});
