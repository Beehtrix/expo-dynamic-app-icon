import {
  type AppIconName,
  type AppIconPickerIcon,
  getAvailableIcons,
  getIconPreview,
  humanizeIconName,
  type IconName,
} from "@howincodes/expo-dynamic-app-icon";
import { type ImageSourcePropType, Platform } from "react-native";

// Registers the previews the plugin rendered at prebuild (getIconPreview).
import "../expo-dynamic-app-icon-previews";

/**
 * Fallback previews, used when the generated module has no entry: the `preview.png` that
 * `expo-dynamic-app-icon generate` wrote next to each icon, plus flat renders
 * of the primary icon and the Liquid Glass (.icon) alternates. Icons without
 * an entry (for example one added later) still show up, with the picker's
 * neutral tile.
 */
const PREVIEWS: Record<string, ImageSourcePropType> = {
  DEFAULT: require("../assets/icons/default/preview.png"),
  light: require("../assets/icons/light/preview.png"),
  dark: require("../assets/icons/dark/preview.png"),
  themed: require("../assets/icons/themed/preview.png"),
  holiday: require("../assets/icons/holiday/preview.png"),
  sun: require("../assets/icons/previews/sun.png"),
  moon: require("../assets/icons/previews/moon.png"),
  iosOnly: require("../assets/icons/iosOnly/preview.png"),
  androidOnly: require("../assets/icons/androidOnly/preview.png"),
};

const LABELS: Record<string, string> = {
  light: "Daylight",
  dark: "Midnight",
  themed: "Themed",
  holiday: "Holiday",
  sun: "Sun",
  moon: "Moon",
  iosOnly: "Graphite",
  androidOnly: "Tide",
};

/** Names configured for this platform in example/app.json, used when the native module is missing. */
const CONFIGURED: string[] =
  Platform.OS === "android"
    ? ["light", "dark", "themed", "holiday", "androidOnly"]
    : ["light", "dark", "themed", "holiday", "sun", "moon", "iosOnly"];

/** Icon names built into this binary, or the configured ones when the module is missing (Expo Go, web). */
export function listIconNames(): IconName[] {
  const available = getAvailableIcons();
  return (available.length > 0 ? available : CONFIGURED) as IconName[];
}

export function iconLabel(name: string): string {
  if (name === "DEFAULT") return "Default";
  return LABELS[name] ?? humanizeIconName(name);
}

export function iconPreview(name: string): ImageSourcePropType | undefined {
  return getIconPreview(name as AppIconName) ?? PREVIEWS[name];
}

/** The primary icon's tile in the picker. */
export const defaultIcon = { label: "Default", preview: iconPreview("DEFAULT") };

export function pickerIcons(): AppIconPickerIcon[] {
  return listIconNames().map((name) => ({
    name,
    label: iconLabel(name),
    preview: iconPreview(name),
  }));
}
