import type { ReactNode } from "react";
import {
  Pressable,
  type StyleProp,
  StyleSheet,
  Switch,
  Text,
  View,
  type ViewStyle,
} from "react-native";

import type { LogEntry, Tone } from "../store";
import { mono, type Palette, radius, useTheme } from "../theme";

export function Card({
  children,
  style,
  testID,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const t = useTheme();
  return (
    <View
      testID={testID}
      style={[
        styles.card,
        { backgroundColor: t.surface, borderColor: t.border },
        style,
      ]}
    >
      {children}
    </View>
  );
}

/** Small caps label above a card, with an optional note on the right. */
export function SectionLabel({ title, aside }: { title: string; aside?: ReactNode }) {
  const t = useTheme();
  return (
    <View style={styles.sectionRow}>
      <Text style={[styles.sectionLabel, { color: t.muted }]}>{title}</Text>
      {aside}
    </View>
  );
}

export function ScreenTitle({ title, subtitle }: { title: string; subtitle: string }) {
  const t = useTheme();
  return (
    <View style={styles.titleBlock}>
      <Text style={[styles.title, { color: t.text }]} accessibilityRole="header">
        {title}
      </Text>
      <Text style={[styles.subtitle, { color: t.muted }]}>{subtitle}</Text>
    </View>
  );
}

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  testID,
  compact,
}: {
  options: readonly SegmentOption<T>[];
  value: T;
  onChange(value: T): void;
  testID?: string;
  compact?: boolean;
}) {
  const t = useTheme();
  return (
    <View
      testID={testID}
      accessibilityRole="tablist"
      style={[
        styles.segmented,
        compact && styles.segmentedCompact,
        { backgroundColor: t.surfaceAlt },
      ]}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <Pressable
            key={option.value}
            testID={testID ? `${testID}-${option.value}` : undefined}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(option.value)}
            style={[
              styles.segment,
              compact && styles.segmentCompact,
              active && [
                styles.segmentActive,
                { backgroundColor: t.surface, shadowColor: t.ink },
              ],
            ]}
          >
            <Text
              numberOfLines={1}
              style={[
                styles.segmentText,
                compact && styles.segmentTextCompact,
                { color: active ? t.text : t.muted },
              ]}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Button({
  title,
  onPress,
  variant = "primary",
  testID,
  disabled,
}: {
  title: string;
  onPress(): void;
  variant?: "primary" | "secondary" | "ghost";
  testID?: string;
  disabled?: boolean;
}) {
  const t = useTheme();
  const bg =
    variant === "primary" ? t.text : variant === "secondary" ? t.surfaceAlt : "transparent";
  const fg = variant === "primary" ? t.bg : variant === "secondary" ? t.text : t.accentText;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        variant === "ghost" && styles.buttonGhost,
        { backgroundColor: bg, opacity: disabled ? 0.4 : pressed ? 0.75 : 1 },
      ]}
    >
      <Text style={[styles.buttonText, { color: fg }]}>{title}</Text>
    </Pressable>
  );
}

export function ToggleRow({
  title,
  note,
  value,
  onChange,
  testID,
  disabled,
}: {
  title: string;
  note?: string;
  value: boolean;
  onChange(value: boolean): void;
  testID?: string;
  disabled?: boolean;
}) {
  const t = useTheme();
  return (
    <View style={styles.toggleRow}>
      <View style={styles.flex}>
        <Text style={[styles.rowTitle, { color: t.text }]}>{title}</Text>
        {note ? <Text style={[styles.rowNote, { color: t.muted }]}>{note}</Text> : null}
      </View>
      <Switch
        testID={testID}
        value={value}
        disabled={disabled}
        onValueChange={onChange}
        trackColor={{ true: t.accent, false: t.border }}
        thumbColor="#FFFFFF"
        ios_backgroundColor={t.border}
      />
    </View>
  );
}

export function toneColors(t: Palette, tone: Tone): { fg: string; bg: string } {
  switch (tone) {
    case "success":
      return { fg: t.success, bg: t.successSoft };
    case "danger":
      return { fg: t.danger, bg: t.dangerSoft };
    case "accent":
      return { fg: t.accentText, bg: t.accentSoft };
    default:
      return { fg: t.muted, bg: t.surfaceAlt };
  }
}

export function Pill({ label, tone = "neutral", testID }: { label: string; tone?: Tone; testID?: string }) {
  const t = useTheme();
  const c = toneColors(t, tone);
  return (
    <View testID={testID} style={[styles.pill, { backgroundColor: c.bg }]}>
      <Text style={[styles.pillText, { color: c.fg }]}>{label}</Text>
    </View>
  );
}

export function timeOf(date: Date): string {
  const p = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${p(date.getHours())}:${p(date.getMinutes())}:${p(date.getSeconds())}.${p(date.getMilliseconds(), 3)}`;
}

export function LogList({
  entries,
  empty,
  testID,
  limit = 12,
}: {
  entries: LogEntry[];
  empty: string;
  testID?: string;
  limit?: number;
}) {
  const t = useTheme();
  if (entries.length === 0) {
    return (
      <Text testID={testID} style={[styles.empty, { color: t.faint }]}>
        {empty}
      </Text>
    );
  }
  return (
    <View testID={testID}>
      {entries.slice(0, limit).map((item, index) => {
        const c = toneColors(t, item.tone);
        return (
          <View
            key={item.id}
            style={[
              styles.logRow,
              index > 0 && { borderTopColor: t.border, borderTopWidth: StyleSheet.hairlineWidth },
            ]}
          >
            <View style={[styles.logDot, { backgroundColor: c.fg }]} />
            <View style={styles.flex}>
              <View style={styles.logHead}>
                <Text style={[styles.logTitle, { color: c.fg }]} numberOfLines={1}>
                  {item.title}
                </Text>
                <Text style={[styles.logTime, { color: t.faint }]}>{timeOf(item.at)}</Text>
              </View>
              {item.detail ? (
                <Text style={[styles.logDetail, { color: t.muted }]}>{item.detail}</Text>
              ) : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

export const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  card: {
    borderRadius: radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
  },
  sectionRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 24,
    marginBottom: 8,
    paddingHorizontal: 4,
    gap: 8,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: "600",
    letterSpacing: 0.8,
    textTransform: "uppercase",
  },
  titleBlock: { paddingHorizontal: 4, paddingTop: 4 },
  title: { fontSize: 30, fontWeight: "700", letterSpacing: -0.8 },
  subtitle: { fontSize: 15, lineHeight: 21, marginTop: 4 },
  segmented: {
    flexDirection: "row",
    borderRadius: radius.control,
    padding: 3,
  },
  segmentedCompact: { borderRadius: 10, padding: 2 },
  segment: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 9,
    paddingHorizontal: 4,
    borderRadius: 9,
  },
  segmentCompact: { paddingVertical: 5, paddingHorizontal: 9, borderRadius: 8 },
  segmentActive: {
    shadowOpacity: 0.08,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  segmentText: { fontSize: 13.5, fontWeight: "600", letterSpacing: -0.1 },
  segmentTextCompact: { fontSize: 12 },
  button: {
    borderRadius: radius.control,
    paddingVertical: 13,
    paddingHorizontal: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonGhost: { paddingVertical: 8, paddingHorizontal: 8 },
  buttonText: { fontSize: 15, fontWeight: "600", letterSpacing: -0.1 },
  toggleRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  rowTitle: { fontSize: 16, fontWeight: "600", letterSpacing: -0.2 },
  rowNote: { fontSize: 13, lineHeight: 18, marginTop: 2 },
  pill: {
    borderRadius: radius.pill,
    paddingHorizontal: 9,
    paddingVertical: 3,
    alignSelf: "flex-start",
  },
  pillText: { fontSize: 12, fontWeight: "600" },
  empty: { fontSize: 14, lineHeight: 20, paddingVertical: 6 },
  logRow: { flexDirection: "row", gap: 10, paddingVertical: 10 },
  logDot: { width: 7, height: 7, borderRadius: 4, marginTop: 6 },
  logHead: { flexDirection: "row", alignItems: "baseline", gap: 8 },
  logTitle: { flex: 1, fontSize: 14, fontWeight: "600", fontFamily: mono },
  logTime: { fontSize: 12, fontFamily: mono },
  logDetail: { fontSize: 13, lineHeight: 18, marginTop: 2 },
});
