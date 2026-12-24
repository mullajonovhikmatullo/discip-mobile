import { Icon } from "./icon";
import * as Haptics from "expo-haptics";
import { ReactNode, useCallback } from "react";
import { LayoutChangeEvent, View } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, { SharedValue, useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { useTheme } from "./theme";

/**
 * A vertical list whose rows are reordered by dragging a grip handle. Rows only move
 * within their own group (e.g. pinned habits stay above the rest). The handle is
 * handed to renderItem so the row decides where it sits.
 */
export function DragList<T>({
  items,
  keyOf,
  groupOf,
  gap = 8,
  onReorder,
  onDragging,
  renderItem,
}: {
  items: T[];
  keyOf: (item: T) => string;
  groupOf?: (item: T) => string | number | boolean;
  gap?: number;
  onReorder: (next: T[]) => void;
  onDragging?: (dragging: boolean) => void;
  renderItem: (item: T, handle: ReactNode) => ReactNode;
}) {
  const tops = useSharedValue<number[]>([]);
  const heights = useSharedValue<number[]>([]);
  const active = useSharedValue(-1);
  const hover = useSharedValue(-1);
  const dragY = useSharedValue(0);

  const commit = useCallback(
    (from: number, to: number) => {
      if (from !== to) {
        const next = [...items];
        const [moved] = next.splice(from, 1);
        next.splice(to, 0, moved);
        onReorder(next);
      }
      active.value = -1;
      hover.value = -1;
      dragY.value = 0;
      onDragging?.(false);
    },
    [items, onReorder, onDragging, active, hover, dragY],
  );

  // The first and last index each row may move to: the span of its group.
  const bounds = items.map((item) => {
    if (!groupOf) return [0, items.length - 1] as const;
    const g = groupOf(item);
    const first = items.findIndex((x) => groupOf(x) === g);
    let last = first;
    while (last + 1 < items.length && groupOf(items[last + 1]) === g) last++;
    return [first, last] as const;
  });

  return (
    <View style={{ gap }}>
      {items.map((item, index) => (
        <DragRow
          key={keyOf(item)}
          index={index}
          min={bounds[index][0]}
          max={bounds[index][1]}
          gap={gap}
          tops={tops}
          heights={heights}
          active={active}
          hover={hover}
          dragY={dragY}
          onStart={() => {
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
            onDragging?.(true);
          }}
          onStep={() => void Haptics.selectionAsync().catch(() => undefined)}
          onDrop={commit}
          render={(handle) => renderItem(item, handle)}
        />
      ))}
    </View>
  );
}

function DragRow({
  index,
  min,
  max,
  gap,
  tops,
  heights,
  active,
  hover,
  dragY,
  onStart,
  onStep,
  onDrop,
  render,
}: {
  index: number;
  min: number;
  max: number;
  gap: number;
  tops: SharedValue<number[]>;
  heights: SharedValue<number[]>;
  active: SharedValue<number>;
  hover: SharedValue<number>;
  dragY: SharedValue<number>;
  onStart: () => void;
  onStep: () => void;
  onDrop: (from: number, to: number) => void;
  render: (handle: ReactNode) => ReactNode;
}) {
  const { colors } = useTheme();

  const onLayout = (e: LayoutChangeEvent) => {
    const { y, height } = e.nativeEvent.layout;
    tops.modify((v) => {
      "worklet";
      v[index] = y;
      return v;
    });
    heights.modify((v) => {
      "worklet";
      v[index] = height;
      return v;
    });
  };

  const pan = usePanGesture({
    minDistance: 2,
    onActivate: () => {
      "worklet";
      active.value = index;
      hover.value = index;
      dragY.value = 0;
      scheduleOnRN(onStart);
    },
    onUpdate: (e) => {
      "worklet";
      dragY.value = e.translationY;
      const centre = tops.value[index] + heights.value[index] / 2 + e.translationY;
      let target = index;
      for (let i = min; i <= max; i++) {
        const top = tops.value[i];
        const bottom = top + heights.value[i];
        if (centre >= top - gap / 2 && centre <= bottom + gap / 2) target = i;
      }
      if (centre < tops.value[min]) target = min;
      if (centre > tops.value[max] + heights.value[max]) target = max;
      if (target !== hover.value) {
        hover.value = target;
        scheduleOnRN(onStep);
      }
    },
    onDeactivate: () => {
      "worklet";
      const to = hover.value;
      // Settle the card into its new slot, then let React reorder the list.
      const landing =
        to > index
          ? tops.value[to] + heights.value[to] - (tops.value[index] + heights.value[index])
          : tops.value[to] - tops.value[index];
      dragY.value = withTiming(landing, { duration: 140 }, () => {
        scheduleOnRN(onDrop, index, to);
      });
    },
  });

  const style = useAnimatedStyle(() => {
    const a = active.value;
    if (a === index) {
      return {
        zIndex: 10,
        transform: [{ translateY: dragY.value }, { scale: withSpring(1.02) }],
        shadowOpacity: withTiming(0.18),
      };
    }
    let shift = 0;
    if (a >= 0) {
      const step = heights.value[a] + gap;
      const h = hover.value;
      if (a < index && index <= h) shift = -step;
      else if (h <= index && index < a) shift = step;
    }
    return {
      zIndex: 0,
      // Rows snap back without animating once the drop is committed.
      transform: [{ translateY: a >= 0 ? withTiming(shift, { duration: 160 }) : 0 }, { scale: 1 }],
      shadowOpacity: 0,
    };
  });

  const handle = (
    <GestureDetector gesture={pan}>
      <View hitSlop={10} style={{ width: 28, height: 40, marginLeft: -6, alignItems: "center", justifyContent: "center", opacity: 0.6 }} accessibilityLabel="Sudrab joyini o'zgartirish">
        <Icon name="grip" size={18} color={colors.mutedFg} />
      </View>
    </GestureDetector>
  );

  return (
    <Animated.View
      onLayout={onLayout}
      style={[{ shadowColor: "#1c1f3a", shadowRadius: 14, shadowOffset: { width: 0, height: 8 } }, style]}
    >
      {render(handle)}
    </Animated.View>
  );
}
