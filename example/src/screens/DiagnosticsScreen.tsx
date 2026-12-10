import {
  getAvailableIcons,
  IconError,
  type IconName,
  isIconError,
  isSupported,
  setAppIcon,
} from "@howincodes/expo-dynamic-app-icon";
import { useState } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";

import {
  Button,
  Card,
  LogList,
  Pill,
  ScreenTitle,
  SectionLabel,
} from "../components/ui";
import { useShowcase } from "../store";
import { mono, useTheme } from "../theme";

const LINKS = [
  "edai://icon/<name>?apply=now|background|nextLaunch",
  "edai://reset?apply=now",
  "edai://state",
  "edai://theme/on|off",
];

export function DiagnosticsScreen() {
  const t = useTheme();
  const showcase = useShowcase();
  const [busy, setBusy] = useState(false);

  async function attempt(source: string, name: IconName | null) {
    setBusy(true);
    try {
      await setAppIcon(name, { apply: showcase.applyMode });
    } catch (error) {
      showcase.recordError(source, isIconError(error) ? error : new IconError("INVALID_ARGUMENT", String(error)));
    } finally {
      setBusy(false);
      showcase.bumpState();
    }
  }

  const available = getAvailableIcons();
  const supported = isSupported();
  const last = showcase.lastLink;

  return (
    <View>
      <ScreenTitle
        title="Diagnostics"
        subtitle="What the library reports: error codes, change events and handled deep links."
      />

      <SectionLabel title="Actions" />
      <Card style={styles.actions}>
        <Button
          title="Reset to default"
          testID="reset-default"
          disabled={busy}
          onPress={() => attempt("reset", null)}
        />
        <View style={styles.actionRow}>
          <View style={styles.flex}>
            <Button
              title="Set unknown icon"
              variant="secondary"
              testID="set-unknown"
              disabled={busy}
              onPress={() => attempt("unknown icon", "doesNotExist" as IconName)}
            />
          </View>
          <View style={styles.flex}>
            <Button title="Clear logs" variant="secondary" testID="clear-logs" onPress={showcase.clearLogs} />
          </View>
        </View>
        <Text style={[styles.hint, { color: t.faint }]}>
          Uses the apply mode from the Icons tab ({showcase.applyMode}). The unknown icon should fail with UNKNOWN_ICON.
        </Text>
      </Card>

      <SectionLabel
        title="Errors"
        aside={showcase.errors.length ? <Pill label={String(showcase.errors.length)} tone="danger" /> : null}
      />
      <Card>
        <LogList testID="errors-log" entries={showcase.errors} empty="No errors. IconError codes land here." />
      </Card>

      <SectionLabel title="Icon change events" />
      <Card>
        <LogList
          testID="events-log"
          entries={showcase.events}
          empty="Nothing yet. addIconChangeListener reports pending and applied changes."
        />
      </Card>

      <SectionLabel title="Deep links" />
      <Card>
        {LINKS.map((link) => (
          <Text key={link} selectable style={[styles.code, { color: t.text, backgroundColor: t.surfaceAlt }]}>
            {link}
          </Text>
        ))}
        <View style={[styles.divider, { backgroundColor: t.border }]} />
        <LogList testID="links-log" entries={showcase.links} empty="No links handled yet." />
        {last ? (
          <Text testID="last-result" selectable style={[styles.json, { color: t.muted, backgroundColor: t.surfaceAlt }]}>
            EDAI_RESULT {JSON.stringify(last)}
          </Text>
        ) : null}
      </Card>

      <SectionLabel title="Environment" />
      <Card style={styles.envCard}>
        <EnvRow label="Platform" value={`${Platform.OS} ${String(Platform.Version)}`} />
        <EnvRow label="Supported" value={String(supported)} />
        <EnvRow label="Built-in icons" value={available.length ? available.join(", ") : "none"} last />
      </Card>
    </View>
  );
}

function EnvRow({ label, value, last }: { label: string; value: string; last?: boolean }) {
  const t = useTheme();
  return (
    <View
      style={[
        styles.envRow,
        !last && { borderBottomColor: t.border, borderBottomWidth: StyleSheet.hairlineWidth },
      ]}
    >
      <Text style={[styles.envLabel, { color: t.muted }]}>{label}</Text>
      <Text selectable style={[styles.envValue, { color: t.text }]}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  actions: { gap: 10 },
  actionRow: { flexDirection: "row", gap: 10 },
  hint: { fontSize: 13, lineHeight: 18 },
  divider: { height: StyleSheet.hairlineWidth, marginVertical: 10 },
  code: {
    fontFamily: mono,
    fontSize: 12,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    overflow: "hidden",
    marginBottom: 6,
  },
  json: {
    fontFamily: mono,
    fontSize: 11,
    lineHeight: 16,
    padding: 10,
    borderRadius: 8,
    overflow: "hidden",
    marginTop: 8,
  },
  envCard: { paddingVertical: 4 },
  envRow: { flexDirection: "row", gap: 12, paddingVertical: 11 },
  envLabel: { width: 104, fontSize: 14 },
  envValue: { flex: 1, fontSize: 14, fontFamily: mono, textAlign: "right" },
});
