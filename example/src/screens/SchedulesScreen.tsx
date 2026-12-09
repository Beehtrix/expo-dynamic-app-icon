import {
  type IconScheduleRule,
  resolveIconSchedule,
  validateIconSchedule,
} from "@howincodes/expo-dynamic-app-icon";
import { useMemo } from "react";
import { Image, StyleSheet, Text, View } from "react-native";

import {
  Button,
  Card,
  LogList,
  Pill,
  ScreenTitle,
  SectionLabel,
  ToggleRow,
} from "../components/ui";
import { iconLabel, iconPreview } from "../icons";
import { formatRuleDate, isYearly, localDay } from "../schedules";
import { type Tone, useShowcase } from "../store";
import { mono, useTheme } from "../theme";

const STATUS_TEXT: Record<string, string> = {
  changed: "Switched the icon",
  unchanged: "Already on the right icon",
  "no-match": "No rule active, nothing to do",
  unsupported: "This device can't change the icon",
  "unknown-icon": "That icon isn't built into this app",
};

function ruleState(rule: IconScheduleRule, index: number, activeIndex: number | null): { label: string; tone: Tone } {
  if (index === activeIndex) return { label: "Active now", tone: "success" };
  if (isYearly(rule)) return { label: "Yearly", tone: "neutral" };
  const today = localDay(new Date());
  const to = typeof rule.to === "string" ? rule.to.slice(0, 10) : localDay(rule.to);
  return to < today ? { label: "Ended", tone: "neutral" } : { label: "Upcoming", tone: "accent" };
}

export function SchedulesScreen() {
  const t = useTheme();
  const { schedule } = useShowcase();
  const match = useMemo(() => resolveIconSchedule(schedule.rules), [schedule.rules]);
  const issues = useMemo(() => validateIconSchedule(schedule.rules), [schedule.rules]);
  const result = schedule.result;

  return (
    <View>
      <ScreenTitle
        title="Schedules"
        subtitle="Seasonal icons by date. The schedule runs at launch and every time the app comes back."
      />

      <SectionLabel title="Run" />
      <Card style={styles.gapCard}>
        <ToggleRow
          testID="schedule-switch"
          title="Apply schedule"
          note="Off by default here, so it never fights a manual pick."
          value={schedule.enabled}
          onChange={schedule.setEnabled}
        />
        <View style={[styles.divider, { backgroundColor: t.border }]} />
        <ToggleRow
          testID="schedule-fallback"
          title="Back to default when nothing matches"
          note="Without it, the last seasonal icon stays."
          value={schedule.fallbackToDefault}
          onChange={schedule.setFallbackToDefault}
        />
        <Button title="Run now" variant="secondary" testID="schedule-run" onPress={() => schedule.run()} />
      </Card>

      <SectionLabel title="Rules" aside={<Text style={[styles.aside, { color: t.faint }]}>first match wins</Text>} />
      <Card style={styles.rulesCard}>
        {schedule.rules.map((rule, index) => {
          const state = ruleState(rule, index, match?.index ?? null);
          const name = rule.icon ?? "DEFAULT";
          const preview = iconPreview(name);
          return (
            <View
              key={rule.id ?? index}
              testID={`rule-${rule.id ?? index}`}
              style={[
                styles.ruleRow,
                index > 0 && { borderTopColor: t.border, borderTopWidth: StyleSheet.hairlineWidth },
              ]}
            >
              {preview ? (
                <Image source={preview} style={styles.rulePreview} />
              ) : (
                <View style={[styles.rulePreview, styles.placeholder, { backgroundColor: t.ink }]}>
                  <View style={[styles.placeholderDot, { backgroundColor: t.accent }]} />
                </View>
              )}
              <View style={styles.flex}>
                <Text style={[styles.ruleId, { color: t.text }]} numberOfLines={1}>
                  {rule.id}
                </Text>
                <Text style={[styles.ruleMeta, { color: t.muted }]} numberOfLines={1}>
                  {iconLabel(name)} · {formatRuleDate(rule.from)} to {formatRuleDate(rule.to)}
                </Text>
              </View>
              <Pill label={state.label} tone={state.tone} />
            </View>
          );
        })}
      </Card>
      {issues.length > 0 ? (
        <Text style={[styles.issue, { color: t.danger }]}>
          {issues.map((issue) => `Rule ${issue.index}: ${issue.message}`).join("\n")}
        </Text>
      ) : null}

      <SectionLabel title="Last run" />
      <Card testID="schedule-result">
        {result ? (
          <View style={styles.resultRow}>
            <View style={styles.flex}>
              <Text style={[styles.resultTitle, { color: t.text }]}>{STATUS_TEXT[result.status] ?? result.status}</Text>
              <Text style={[styles.resultMeta, { color: t.muted }]}>
                {result.rule?.id ? `Rule "${result.rule.id}"` : result.icon ? "Fallback" : "No rule"}
                {result.icon ? ` wants ${iconLabel(result.icon)}` : ""}
              </Text>
            </View>
            <Text style={[styles.status, { color: t.accentText, backgroundColor: t.accentSoft }]}>{result.status}</Text>
          </View>
        ) : (
          <Text style={[styles.resultMeta, { color: t.faint }]}>
            Not run yet. Turn the schedule on or tap Run now.
          </Text>
        )}
      </Card>

      <SectionLabel title="Log" />
      <Card>
        <LogList testID="schedule-log" entries={schedule.log} empty="Runs show up here with the time." />
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  gapCard: { gap: 14 },
  divider: { height: StyleSheet.hairlineWidth },
  aside: { fontSize: 12 },
  rulesCard: { paddingVertical: 4 },
  ruleRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12 },
  rulePreview: { width: 40, height: 40, borderRadius: 10 },
  placeholder: { alignItems: "center", justifyContent: "center" },
  placeholderDot: { width: 14, height: 14, borderRadius: 7 },
  ruleId: { fontSize: 15, fontWeight: "600", letterSpacing: -0.2 },
  ruleMeta: { fontSize: 13, marginTop: 2 },
  issue: { fontSize: 13, marginTop: 8, paddingHorizontal: 4 },
  resultRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  resultTitle: { fontSize: 16, fontWeight: "600", letterSpacing: -0.2 },
  resultMeta: { fontSize: 14, lineHeight: 20, marginTop: 2 },
  status: {
    fontFamily: mono,
    fontSize: 12,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    overflow: "hidden",
  },
});
