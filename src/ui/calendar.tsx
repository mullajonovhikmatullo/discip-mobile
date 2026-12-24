import { Icon } from "./icon";
import { addMonths, eachDayOfInterval, endOfMonth, endOfWeek, isSameMonth, startOfMonth, startOfWeek } from "date-fns";
import { ReactNode, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { dateKey, todayKey } from "../lib/date";
import { UZ_MONTHS_CAP, UZ_WEEKDAYS_SHORT } from "../lib/format";
import { Card, T, tap } from "./components";
import { useTheme } from "./theme";

/**
 * Month grid, Monday first. Future days are disabled. `renderDay` draws what sits
 * under the date number (a completion % or a spent amount).
 */
export function MonthCalendar({
  selected,
  onSelect,
  onMonthChange,
  renderDay,
}: {
  selected: Date;
  onSelect: (d: Date) => void;
  onMonthChange?: (month: Date) => void;
  renderDay?: (key: string, isSelected: boolean) => ReactNode;
}) {
  const { colors } = useTheme();
  const [month, setMonth] = useState(startOfMonth(selected));
  const today = todayKey();
  const selectedKey = dateKey(selected);
  const days = eachDayOfInterval({
    start: startOfWeek(startOfMonth(month), { weekStartsOn: 1 }),
    end: endOfWeek(endOfMonth(month), { weekStartsOn: 1 }),
  });
  const canGoNext = startOfMonth(addMonths(month, 1)) <= new Date();

  const go = (delta: number) => {
    tap();
    const next = startOfMonth(addMonths(month, delta));
    setMonth(next);
    onMonthChange?.(next);
  };

  return (
    <Card style={{ padding: 10 }}>
      <View style={styles.header}>
        <Pressable onPress={() => go(-1)} hitSlop={10} style={styles.nav}>
          <Icon name="chevron-back" size={20} color={colors.foreground} />
        </Pressable>
        <T size={15} weight="700">
          {UZ_MONTHS_CAP[month.getMonth()]} {month.getFullYear()}
        </T>
        <Pressable onPress={() => canGoNext && go(1)} hitSlop={10} style={[styles.nav, !canGoNext && { opacity: 0.25 }]}>
          <Icon name="chevron-forward" size={20} color={colors.foreground} />
        </Pressable>
      </View>
      <View style={styles.grid}>
        {UZ_WEEKDAYS_SHORT.map((d) => (
          <View key={d} style={styles.cell}>
            <T size={11} muted weight="600">
              {d}
            </T>
          </View>
        ))}
        {days.map((d) => {
          const key = dateKey(d);
          const inMonth = isSameMonth(d, month);
          const future = key > today;
          const isSelected = key === selectedKey;
          const isToday = key === today;
          return (
            <Pressable
              key={key}
              disabled={future || !inMonth}
              onPress={() => {
                tap();
                onSelect(d);
              }}
              style={[styles.cell, styles.day, isSelected && { backgroundColor: colors.primary }]}
            >
              <T
                size={14}
                weight={isToday || isSelected ? "700" : "500"}
                color={isSelected ? colors.primaryFg : !inMonth || future ? colors.border : isToday ? colors.foreground : undefined}
                style={isToday && !isSelected ? { textDecorationLine: "underline" } : undefined}
              >
                {d.getDate()}
              </T>
              <View style={{ height: 13, justifyContent: "center" }}>
                {inMonth && !future && renderDay?.(key, isSelected)}
              </View>
            </Pressable>
          );
        })}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 4, paddingBottom: 8 },
  nav: { padding: 4 },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  cell: { width: `${100 / 7}%`, alignItems: "center", paddingVertical: 4 },
  day: { borderRadius: 6, paddingVertical: 5 },
});
