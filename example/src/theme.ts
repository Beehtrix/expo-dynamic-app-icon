import { createContext, useContext } from "react";
import { Platform } from "react-native";

/** Brand palette: ink + amber, shared with push-doctor and bg-timer-plus. */
export interface Palette {
  scheme: "light" | "dark";
  bg: string;
  surface: string;
  surfaceAlt: string;
  text: string;
  muted: string;
  faint: string;
  border: string;
  accent: string;
  onAccent: string;
  accentText: string;
  accentSoft: string;
  ink: string;
  success: string;
  successSoft: string;
  danger: string;
  dangerSoft: string;
}

export const light: Palette = {
  scheme: "light",
  bg: "#F3F5F9",
  surface: "#FFFFFF",
  surfaceAlt: "#EAEEF4",
  text: "#141B2D",
  muted: "#5B657A",
  faint: "#8A93A6",
  border: "#DCE3EC",
  accent: "#E8950F",
  onAccent: "#FFFFFF",
  accentText: "#9A5700",
  accentSoft: "rgba(232, 149, 15, 0.12)",
  ink: "#141B2D",
  success: "#1F7A52",
  successSoft: "rgba(31, 122, 82, 0.10)",
  danger: "#B73A26",
  dangerSoft: "rgba(183, 58, 38, 0.09)",
};

export const dark: Palette = {
  scheme: "dark",
  bg: "#0F1524",
  surface: "#161C2C",
  surfaceAlt: "#1D2538",
  text: "#EDF1F8",
  muted: "#A3AFC0",
  faint: "#6F7B90",
  border: "#2A3349",
  accent: "#F2A93B",
  onAccent: "#141B2D",
  accentText: "#F5B44A",
  accentSoft: "rgba(242, 169, 59, 0.14)",
  ink: "#0A0F1B",
  success: "#4CC38A",
  successSoft: "rgba(76, 195, 138, 0.12)",
  danger: "#F07A65",
  dangerSoft: "rgba(240, 122, 101, 0.12)",
};

export const mono = Platform.select({
  ios: "Menlo",
  android: "monospace",
  default: "monospace",
});

export const radius = { card: 18, control: 12, pill: 999 };

export const ThemeContext = createContext<Palette>(light);

export function useTheme(): Palette {
  return useContext(ThemeContext);
}
