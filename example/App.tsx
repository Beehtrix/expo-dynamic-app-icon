import { useEffect, useRef, useState } from "react";
import {
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from "react-native";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";

import { BrandMark } from "./src/components/BrandMark";
import { type TabKey, TabBar } from "./src/components/TabBar";
import { DiagnosticsScreen } from "./src/screens/DiagnosticsScreen";
import { HomeScreen } from "./src/screens/HomeScreen";
import { SchedulesScreen } from "./src/screens/SchedulesScreen";
import { type SchemePref, ShowcaseProvider, useShowcase } from "./src/store";
import { dark, light, ThemeContext } from "./src/theme";

export default function App() {
  return (
    <SafeAreaProvider>
      <ShowcaseProvider>
        <Shell />
      </ShowcaseProvider>
    </SafeAreaProvider>
  );
}

const SCHEME_LABEL: Record<SchemePref, string> = {
  system: "Auto",
  light: "Light",
  dark: "Dark",
};

const NEXT_SCHEME: Record<SchemePref, SchemePref> = {
  system: "light",
  light: "dark",
  dark: "system",
};

function Shell() {
  const showcase = useShowcase();
  const system = useColorScheme();
  const scheme =
    showcase.schemePref === "system"
      ? system === "dark"
        ? "dark"
        : "light"
      : showcase.schemePref;
  const t = scheme === "dark" ? dark : light;
  // Edge-to-edge: the app draws behind the status bar, the Android navigation bar
  // (3-button or gesture) and the iOS home indicator, so every edge is padded by its
  // real inset. The tab bar takes the bottom inset itself so its surface fills it.
  const insets = useSafeAreaInsets();

  const [tab, setTab] = useState<TabKey>("home");
  const scroll = useRef<ScrollView>(null);

  // Errors seen on the Diagnostics tab; the rest shows as a badge.
  const [seenErrors, setSeenErrors] = useState(0);
  const errorCount = showcase.errors.length;
  useEffect(() => {
    if (tab === "diagnostics") setSeenErrors(errorCount);
    else if (errorCount < seenErrors) setSeenErrors(errorCount);
  }, [tab, errorCount, seenErrors]);

  // A handled deep link brings Diagnostics forward so it is visible on screen recordings.
  const linkCount = showcase.linkCount;
  useEffect(() => {
    if (linkCount > 0) setTab("diagnostics");
  }, [linkCount]);

  useEffect(() => {
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, [tab]);

  return (
    <ThemeContext.Provider value={t}>
      <StatusBar
        barStyle={scheme === "dark" ? "light-content" : "dark-content"}
        backgroundColor="transparent"
        translucent
      />
      <View
        style={[
          styles.root,
          {
            backgroundColor: t.bg,
            paddingTop: insets.top,
            paddingLeft: insets.left,
            paddingRight: insets.right,
          },
        ]}
      >
        <View style={styles.header}>
          <BrandMark size={34} />
          <View style={styles.headerText}>
            <Text style={[styles.scope, { color: t.faint }]}>@howincodes/</Text>
            <Text style={[styles.pkg, { color: t.text }]} numberOfLines={1}>
              expo-dynamic-app-icon
            </Text>
          </View>
          <Pressable
            testID="scheme"
            accessibilityRole="button"
            accessibilityLabel={`Appearance: ${SCHEME_LABEL[showcase.schemePref]}. Tap to change.`}
            onPress={() => showcase.setSchemePref(NEXT_SCHEME[showcase.schemePref])}
            hitSlop={8}
            style={({ pressed }) => [
              styles.schemeButton,
              { backgroundColor: t.surfaceAlt, opacity: pressed ? 0.7 : 1 },
            ]}
          >
            <View style={[styles.schemeDot, { borderColor: t.text }]}>
              <View style={[styles.schemeHalf, { backgroundColor: t.text }]} />
            </View>
            <Text style={[styles.schemeText, { color: t.text }]}>
              {SCHEME_LABEL[showcase.schemePref]}
            </Text>
          </Pressable>
        </View>

        <ScrollView
          ref={scroll}
          style={styles.flex}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          {tab === "home" ? <HomeScreen /> : null}
          {tab === "schedules" ? <SchedulesScreen /> : null}
          {tab === "diagnostics" ? <DiagnosticsScreen /> : null}
        </ScrollView>

        <TabBar
          value={tab}
          onChange={setTab}
          badges={{ diagnostics: Math.max(0, errorCount - seenErrors) }}
          bottomInset={insets.bottom}
        />
      </View>
    </ThemeContext.Provider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 6,
  },
  headerText: { flex: 1, minWidth: 0 },
  scope: { fontSize: 12, fontWeight: "500" },
  pkg: { fontSize: 15, fontWeight: "700", letterSpacing: -0.3 },
  schemeButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  schemeDot: {
    width: 13,
    height: 13,
    borderRadius: 7,
    borderWidth: 1.5,
    overflow: "hidden",
    alignItems: "flex-end",
  },
  schemeHalf: { width: "50%", height: "100%" },
  schemeText: { fontSize: 12, fontWeight: "600" },
  content: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 32 },
});
