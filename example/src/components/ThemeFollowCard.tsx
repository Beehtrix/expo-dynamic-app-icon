import {
  getIconState,
  IconError,
  isIconError,
  setThemeIcons,
  type ThemeIcons,
} from "@howincodes/expo-dynamic-app-icon";
import { useCallback, useEffect, useState } from "react";
import {
  AppState,
  Image,
  Platform,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from "react-native";

import { THEME_ICONS } from "../deepLinks";
import { iconLabel, iconPreview } from "../icons";
import { useShowcase } from "../store";
import { mono, radius, useTheme } from "../theme";
import { Card, Pill, SectionLabel, ToggleRow } from "./ui";

/**
 * Android "follow system theme" demo: setThemeIcons({ light, dark }) to turn
 * it on, setThemeIcons(null) to turn it off, getIconState().followingTheme
 * to show what is followed. Off by default (no plugin default) so a fresh
 * install starts on DEFAULT, like the device harness expects.
 */
export function ThemeFollowCard() {
  const isAndroid = Platform.OS === "android";
  return (
    <>
      <SectionLabel
        title="Follow system theme"
        aside={isAndroid ? null : <Pill label="Android only" />}
      />
      {isAndroid ? <AndroidThemeFollow /> : <IosThemeNote />}
    </>
  );
}

function IosThemeNote() {
  const t = useTheme();
  return (
    <Card testID="theme-card">
      <Text testID="theme-note" style={[styles.note, styles.noteFirst, { color: t.muted }]}>
        Nothing to turn on here. On iOS 18 and later the home screen switches
        each icon's dark and tinted variants by itself when the appearance
        changes.
      </Text>
    </Card>
  );
}

function AndroidThemeFollow() {
  const t = useTheme();
  const showcase = useShowcase();
  const system = useColorScheme() === "dark" ? "dark" : "light";
  const [following, setFollowing] = useState<ThemeIcons | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const state = await getIconState();
      setFollowing(state.followingTheme ?? null);
    } catch {
      // The Live state card reports errors; keep the last value here.
    }
  }, []);

  // Re-read on mount, after any icon change in the app (picking an icon
  // turns following off) and when the app comes back to the foreground.
  useEffect(() => {
    refresh();
  }, [refresh, showcase.stateTick]);
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (status) => {
      if (status === "active") refresh();
    });
    return () => subscription.remove();
  }, [refresh]);

  async function toggle(on: boolean) {
    setBusy(true);
    try {
      setFollowing(await setThemeIcons(on ? THEME_ICONS : null));
    } catch (error) {
      showcase.recordError(
        "theme",
        isIconError(error) ? error : new IconError("INVALID_ARGUMENT", String(error)),
      );
    } finally {
      setBusy(false);
      showcase.bumpState();
    }
  }

  const pair = following ?? THEME_ICONS;
  const on = following !== null;

  return (
    <Card testID="theme-card">
      <ToggleRow
        title="Follow system theme"
        note={`${iconLabel(pair.light)} in light mode, ${iconLabel(pair.dark)} in dark mode.`}
        value={on}
        disabled={busy}
        onChange={toggle}
        testID="theme-follow"
      />

      <View style={styles.pair} accessibilityRole="summary">
        <ThemeTile mode="light" name={pair.light} active={on && system === "light"} />
        <ThemeTile mode="dark" name={pair.dark} active={on && system === "dark"} />
      </View>

      <View style={[styles.rawRow, { borderTopColor: t.border }]}>
        <Text style={[styles.rawLabel, { color: t.faint }]}>followingTheme</Text>
        <Text
          testID="state-followingTheme"
          style={[styles.raw, { color: on ? t.accentText : t.faint }]}
          numberOfLines={1}
        >
          {JSON.stringify(following)}
        </Text>
      </View>

      <Text testID="theme-note" style={[styles.note, { color: t.muted }]}>
        Like background apply, the icon switches when you leave the app. A
        theme change while the app is closed is picked up the next time it
        opens. Picking an icon above turns following off.
      </Text>
    </Card>
  );
}

function ThemeTile({
  mode,
  name,
  active,
}: {
  mode: "light" | "dark";
  name: string;
  active: boolean;
}) {
  const t = useTheme();
  const preview = iconPreview(name);
  const label = iconLabel(name);
  return (
    <View
      testID={`theme-tile-${mode}`}
      accessible
      accessibilityLabel={`${mode === "light" ? "Light" : "Dark"} mode: ${label}${active ? ", showing now" : ""}`}
      style={[
        styles.tile,
        {
          backgroundColor: active ? t.accentSoft : t.surfaceAlt,
          borderColor: active ? t.accent : "transparent",
        },
      ]}
    >
      {preview ? (
        <Image source={preview} style={styles.preview} />
      ) : (
        <View style={[styles.preview, { backgroundColor: t.border }]} />
      )}
      <View style={styles.flex}>
        <Text style={[styles.tileMode, { color: t.faint }]}>
          {mode === "light" ? "Light mode" : "Dark mode"}
        </Text>
        <Text style={[styles.tileName, { color: t.text }]} numberOfLines={1}>
          {label}
        </Text>
      </View>
      {active ? <View style={[styles.dot, { backgroundColor: t.accent }]} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  pair: { flexDirection: "row", gap: 10, marginTop: 14 },
  tile: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 10,
    borderRadius: radius.control,
    borderWidth: 1.5,
  },
  preview: { width: 40, height: 40, borderRadius: 10 },
  tileMode: { fontSize: 11, fontWeight: "600", letterSpacing: 0.4, textTransform: "uppercase" },
  tileName: { fontSize: 15, fontWeight: "600", letterSpacing: -0.2, marginTop: 1 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  rawRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    marginTop: 14,
    paddingTop: 11,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  rawLabel: { fontSize: 12, fontFamily: mono },
  raw: { flexShrink: 1, fontSize: 12, fontFamily: mono },
  note: { fontSize: 14, lineHeight: 20, marginTop: 12 },
  noteFirst: { marginTop: 0 },
});
