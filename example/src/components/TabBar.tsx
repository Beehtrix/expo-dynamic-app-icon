import { Pressable, StyleSheet, Text, View } from "react-native";

import { useTheme } from "../theme";

export type TabKey = "home" | "schedules" | "diagnostics";

/** Space under the labels, on top of the safe-area bottom inset. */
const BAR_BOTTOM_GAP = 6;

const TABS: { key: TabKey; label: string }[] = [
  { key: "home", label: "Icons" },
  { key: "schedules", label: "Schedules" },
  { key: "diagnostics", label: "Diagnostics" },
];

export function TabBar({
  value,
  onChange,
  badges,
  bottomInset = 0,
}: {
  value: TabKey;
  onChange(tab: TabKey): void;
  badges?: Partial<Record<TabKey, number>>;
  /** Safe-area bottom inset (Android navigation bar, iOS home indicator). */
  bottomInset?: number;
}) {
  const t = useTheme();
  return (
    <View
      accessibilityRole="tablist"
      style={[
        styles.bar,
        {
          backgroundColor: t.surface,
          borderTopColor: t.border,
          paddingBottom: BAR_BOTTOM_GAP + bottomInset,
        },
      ]}
    >
      {TABS.map((tab) => {
        const active = tab.key === value;
        const color = active ? t.text : t.faint;
        const badge = badges?.[tab.key] ?? 0;
        return (
          <Pressable
            key={tab.key}
            testID={`tab-${tab.key}`}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={tab.label}
            onPress={() => onChange(tab.key)}
            style={styles.tab}
          >
            <View style={styles.glyphWrap}>
              <Glyph tab={tab.key} color={color} accent={active ? t.accent : color} />
              {badge > 0 ? (
                <View style={[styles.badge, { backgroundColor: t.danger, borderColor: t.surface }]}>
                  <Text style={styles.badgeText}>{badge > 9 ? "9+" : badge}</Text>
                </View>
              ) : null}
            </View>
            <Text style={[styles.label, { color }]}>{tab.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Tiny icons drawn with views, so the example needs no icon font. */
function Glyph({ tab, color, accent }: { tab: TabKey; color: string; accent: string }) {
  if (tab === "home") {
    return (
      <View style={styles.glyph}>
        <View style={styles.gridRow}>
          <View style={[styles.gridCell, { backgroundColor: accent }]} />
          <View style={[styles.gridCell, { borderColor: color, borderWidth: 1.6 }]} />
        </View>
        <View style={styles.gridRow}>
          <View style={[styles.gridCell, { borderColor: color, borderWidth: 1.6 }]} />
          <View style={[styles.gridCell, { borderColor: color, borderWidth: 1.6 }]} />
        </View>
      </View>
    );
  }
  if (tab === "schedules") {
    return (
      <View style={[styles.glyph, styles.calendar, { borderColor: color }]}>
        <View style={[styles.calendarTop, { backgroundColor: color }]} />
        <View style={[styles.calendarDot, { backgroundColor: accent }]} />
      </View>
    );
  }
  return (
    <View style={[styles.glyph, styles.bars]}>
      <View style={[styles.barLine, { height: 9, backgroundColor: color }]} />
      <View style={[styles.barLine, { height: 18, backgroundColor: accent }]} />
      <View style={[styles.barLine, { height: 13, backgroundColor: color }]} />
      <View style={[styles.barLine, { height: 6, backgroundColor: color }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 8,
  },
  tab: { flex: 1, alignItems: "center", gap: 4, paddingVertical: 2 },
  glyphWrap: { width: 26, height: 22, alignItems: "center", justifyContent: "center" },
  glyph: { width: 20, height: 20 },
  gridRow: { flex: 1, flexDirection: "row", gap: 3, marginBottom: 1.5 },
  gridCell: { flex: 1, borderRadius: 2.5 },
  calendar: { borderWidth: 1.6, borderRadius: 5, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  calendarTop: { position: "absolute", top: 0, left: 0, right: 0, height: 5 },
  calendarDot: { width: 6, height: 6, borderRadius: 3, marginTop: 4 },
  bars: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between" },
  barLine: { width: 3, borderRadius: 1.5 },
  label: { fontSize: 11, fontWeight: "600", letterSpacing: 0.1 },
  badge: {
    position: "absolute",
    top: -4,
    right: -6,
    minWidth: 16,
    height: 16,
    paddingHorizontal: 3,
    borderRadius: 8,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: { color: "#FFFFFF", fontSize: 9, fontWeight: "700" },
});
