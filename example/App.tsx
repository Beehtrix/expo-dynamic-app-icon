import {
  addIconChangeListener,
  AppIconName,
  ApplyMode,
  getAvailableIcons,
  getIconState,
  IconName,
  IconState,
  isIconError,
  isSupported,
  setAppIcon,
} from "@howincodes/expo-dynamic-app-icon";
import { useCallback, useEffect, useState } from "react";
import {
  AppState,
  Button,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

const MODES: ApplyMode[] = ["background", "nextLaunch", "now"];

export default function App() {
  const [state, setState] = useState<IconState | null>(null);
  const [mode, setMode] = useState<ApplyMode>("background");
  const [log, setLog] = useState<string[]>([]);
  const available = getAvailableIcons();

  const note = (line: string) =>
    setLog((lines) => [`${new Date().toLocaleTimeString()} ${line}`, ...lines].slice(0, 12));

  const refresh = useCallback(async () => setState(await getIconState()), []);

  useEffect(() => {
    refresh();
    const subscription = addIconChangeListener((event) => {
      note(`event ${event.type}: current=${event.current} pending=${event.pending}`);
      setState(event);
    });
    const appState = AppState.addEventListener("change", (next) => {
      if (next === "active") refresh();
    });
    return () => {
      subscription.remove();
      appState.remove();
    };
  }, [refresh]);

  const choose = async (name: AppIconName | null) => {
    try {
      const selected = await setAppIcon(name, { apply: mode });
      note(`setAppIcon(${name ?? "null"}, ${mode}) -> ${selected}`);
    } catch (error) {
      note(isIconError(error) ? `rejected ${error.code}: ${error.message}` : `error ${String(error)}`);
    }
    refresh();
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>expo-dynamic-app-icon 4.0</Text>
      <Text testID="supported">isSupported: {String(isSupported())}</Text>
      <Text testID="state">
        current: {state?.current ?? "…"} · pending: {String(state?.pending ?? null)}
        {state?.pendingApply ? ` (${state.pendingApply})` : ""} · selected: {state?.selected ?? "…"}
      </Text>

      <View style={styles.row}>
        {MODES.map((m) => (
          <Pressable
            key={m}
            onPress={() => setMode(m)}
            style={[styles.chip, m === mode && styles.chipOn]}
          >
            <Text style={m === mode ? styles.chipTextOn : undefined}>{m}</Text>
          </Pressable>
        ))}
      </View>

      <Button title="Default icon" onPress={() => choose(null)} />
      {available.map((name) => (
        <Button key={name} title={`Use "${name}"`} onPress={() => choose(name)} />
      ))}
      <Button
        title="Unknown icon (rejects UNKNOWN_ICON)"
        onPress={() => choose("doesNotExist" as IconName)}
      />
      <Button title="Refresh state" onPress={refresh} />

      <Text style={styles.subtitle}>Log</Text>
      {log.map((line, i) => (
        <Text key={i} style={styles.log}>
          {line}
        </Text>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 24, paddingTop: 72, gap: 10, backgroundColor: "white" },
  title: { fontSize: 20, fontWeight: "600" },
  subtitle: { marginTop: 12, fontWeight: "600" },
  row: { flexDirection: "row", gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, borderWidth: 1, borderColor: "#999" },
  chipOn: { backgroundColor: "#141B2D", borderColor: "#141B2D" },
  chipTextOn: { color: "white" },
  log: { fontFamily: "Courier", fontSize: 12 },
});
