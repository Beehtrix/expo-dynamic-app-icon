import {
  AppIconPicker,
  type ApplyMode,
  useAppIcon,
} from "@howincodes/expo-dynamic-app-icon";
import { useEffect, useMemo } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";

import { ThemeFollowCard } from "../components/ThemeFollowCard";
import {
  Button,
  Card,
  Pill,
  ScreenTitle,
  SectionLabel,
  Segmented,
  type SegmentOption,
} from "../components/ui";
import { defaultIcon, iconLabel, pickerIcons } from "../icons";
import { useShowcase } from "../store";
import { mono, useTheme } from "../theme";

const APPLY_OPTIONS: SegmentOption<ApplyMode>[] = [
  { value: "background", label: "Background" },
  { value: "nextLaunch", label: "Next launch" },
  { value: "now", label: "Now" },
];

const APPLY_NOTES: Record<ApplyMode, string> = {
  background:
    "Default. The icon switches when you leave the app, so nothing jumps while you look at it. Survives the app being killed.",
  nextLaunch:
    "Nothing happens while the app runs. The new icon is turned on the next time it starts, and the old one goes the next time you leave.",
  now: "Switches at once, in the foreground. Some launchers close the app or show both icons for a moment.",
};

export function HomeScreen() {
  const t = useTheme();
  const showcase = useShowcase();
  const icon = useAppIcon();
  const icons = useMemo(() => pickerIcons(), []);
  const { refresh } = icon;
  const pickerTheme = useMemo(
    () => ({
      text: t.text,
      mutedText: t.muted,
      surface: t.surfaceAlt,
      border: t.border,
      accent: t.accent,
      onAccent: t.onAccent,
      accentText: t.accentText,
      accentSoft: t.accentSoft,
      placeholder: t.scheme === "dark" ? "#2A3450" : "#141B2D",
      placeholderMark: t.accent,
    }),
    [t],
  );

  useEffect(() => {
    if (showcase.stateTick > 0) refresh();
  }, [showcase.stateTick, refresh]);

  const isAndroid = Platform.OS === "android";

  return (
    <View>
      <ScreenTitle
        title="App icon"
        subtitle="Pick one. It changes on the home screen, not only in here."
      />

      <SectionLabel
        title="Icons"
        aside={
          icon.changing ? (
            <Pill label="Changing" tone="accent" />
          ) : icon.pending ? (
            <Pill label="Pending" tone="accent" />
          ) : null
        }
      />
      <Card style={styles.pickerCard}>
        <AppIconPicker
          icons={icons}
          defaultIcon={defaultIcon}
          columns={4}
          previewSize={58}
          apply={showcase.applyMode}
          theme={pickerTheme}
          colorScheme={t.scheme}
          onChange={() => showcase.bumpState()}
          onError={(error) => showcase.recordError("picker", error)}
          testID="picker"
        />
      </Card>

      <SectionLabel
        title="When it applies"
        aside={isAndroid ? null : <Pill label="Android only" />}
      />
      <Card>
        <Segmented
          testID="apply-mode"
          options={APPLY_OPTIONS}
          value={showcase.applyMode}
          onChange={showcase.setApplyMode}
        />
        <Text testID="apply-note" style={[styles.note, { color: t.muted }]}>
          {isAndroid
            ? APPLY_NOTES[showcase.applyMode]
            : "iOS ignores this. The icon changes right away and iOS shows its own alert. The setting is kept so the same code runs on Android."}
        </Text>
      </Card>

      <ThemeFollowCard />

      <SectionLabel
        title="Live state"
        aside={
          <Button
            title="Refresh"
            variant="ghost"
            testID="state-refresh"
            onPress={() => refresh()}
          />
        }
      />
      <Card testID="state-panel" style={styles.stateCard}>
        <StateRow label="Current" hint="what the home screen shows" value={iconLabel(icon.current)} raw={icon.current} id="current" />
        <StateRow
          label="Pending"
          hint="queued, Android only"
          value={icon.pending ? iconLabel(icon.pending) : "None"}
          raw={icon.pending ?? "null"}
          id="pending"
          tone={icon.pending ? "accent" : undefined}
        />
        <StateRow
          label="Applies"
          hint="when pending runs"
          value={icon.pendingApply ?? "None"}
          raw={icon.pendingApply ?? "null"}
          id="pendingApply"
        />
        <StateRow label="Selected" hint="what the user chose" value={iconLabel(icon.selected)} raw={icon.selected} id="selected" />
        <StateRow
          label="Supported"
          hint={icon.supported ? `${icon.available.length} alternate icons built in` : "Expo Go, Mac Catalyst or no prebuild"}
          value={icon.supported ? "Yes" : "No"}
          raw={String(icon.supported)}
          id="supported"
          tone={icon.supported ? "success" : "danger"}
          last
        />
      </Card>
      {icon.error ? (
        <Text style={[styles.error, { color: t.danger }]}>
          {icon.error.code}: {icon.error.message}
        </Text>
      ) : null}
    </View>
  );
}

function StateRow({
  label,
  hint,
  value,
  raw,
  id,
  tone,
  last,
}: {
  label: string;
  hint: string;
  value: string;
  raw: string;
  id: string;
  tone?: "accent" | "success" | "danger";
  last?: boolean;
}) {
  const t = useTheme();
  const valueColor =
    tone === "accent"
      ? t.accentText
      : tone === "success"
        ? t.success
        : tone === "danger"
          ? t.danger
          : t.text;
  return (
    <View
      style={[
        styles.stateRow,
        !last && { borderBottomColor: t.border, borderBottomWidth: StyleSheet.hairlineWidth },
      ]}
    >
      <View style={styles.flex}>
        <Text style={[styles.stateLabel, { color: t.text }]}>{label}</Text>
        <Text style={[styles.stateHint, { color: t.faint }]} numberOfLines={1}>
          {hint}
        </Text>
      </View>
      <View style={styles.stateValueBox}>
        <Text style={[styles.stateValue, { color: valueColor }]} numberOfLines={1}>
          {value}
        </Text>
        <Text testID={`state-${id}`} style={[styles.stateRaw, { color: t.faint }]} numberOfLines={1}>
          {raw}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  pickerCard: { paddingHorizontal: 8, paddingVertical: 14 },
  note: { fontSize: 14, lineHeight: 20, marginTop: 12 },
  stateCard: { paddingVertical: 4 },
  stateRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 11,
    gap: 12,
  },
  stateLabel: { fontSize: 15, fontWeight: "600", letterSpacing: -0.2 },
  stateHint: { fontSize: 12, marginTop: 1 },
  stateValueBox: { alignItems: "flex-end", maxWidth: "50%" },
  stateValue: { fontSize: 15, fontWeight: "600" },
  stateRaw: { fontSize: 11, fontFamily: mono, marginTop: 1 },
  error: { fontSize: 13, marginTop: 8, paddingHorizontal: 4 },
});
