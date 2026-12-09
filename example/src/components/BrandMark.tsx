import { StyleSheet, View } from "react-native";

import { useTheme } from "../theme";

type Quad = [string, string, string, string];

/** The "four states" logo: one tile split into default, dark, tinted and clear, with one glyph through all four. */
export function BrandMark({ size = 36 }: { size?: number }) {
  const t = useTheme();
  const tiles: Quad =
    t.scheme === "dark"
      ? ["#F2A93B", "#273049", "#3A4562", "#57657F"]
      : ["#E8950F", "#141B2D", "#232B40", "#C9D3E0"];
  const glyph: Quad =
    t.scheme === "dark"
      ? ["#FFF4E0", "#F2A93B", "#BFCDEB", "#E2E8F2"]
      : ["#FFFFFF", "#E8950F", "#B4C3E6", "#EEF2F8"];
  const dot = size * 0.4;
  return (
    <View
      accessibilityLabel="expo-dynamic-app-icon logo"
      style={{ width: size, height: size, borderRadius: size * 0.24, overflow: "hidden" }}
    >
      <Grid colors={tiles} />
      <View
        style={{
          position: "absolute",
          width: dot,
          height: dot,
          left: (size - dot) / 2,
          top: (size - dot) / 2,
          borderRadius: dot / 2,
          overflow: "hidden",
        }}
      >
        <Grid colors={glyph} />
      </View>
    </View>
  );
}

function Grid({ colors }: { colors: Quad }) {
  return (
    <View style={StyleSheet.absoluteFill}>
      <View style={styles.row}>
        <View style={[styles.cell, { backgroundColor: colors[0] }]} />
        <View style={[styles.cell, { backgroundColor: colors[1] }]} />
      </View>
      <View style={styles.row}>
        <View style={[styles.cell, { backgroundColor: colors[2] }]} />
        <View style={[styles.cell, { backgroundColor: colors[3] }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flex: 1, flexDirection: "row" },
  cell: { flex: 1 },
});
