import {
  type AppIconPickerIcon,
  getAvailableIcons,
  humanizeIconName,
  type IconName,
} from "@howincodes/expo-dynamic-app-icon";
import { type ImageSourcePropType, Platform } from "react-native";

/**
 * Previews for the icons configured in app.json. Icons without an entry
 * (for example one added later) still show up, with the picker's neutral tile.
 */
const PREVIEWS: Record<string, ImageSourcePropType> =
  Platform.OS === "android"
    ? {
        light: require("../assets/android_icon_default_light.png"),
        dark: require("../assets/android_icon_default_dark.png"),
        androidOnly: require("../assets/android_icon_default_dark.png"),
      }
    : {
        light: require("../assets/ios_icon_light.png"),
        dark: require("../assets/ios_icon_dark.png"),
        iosOnly: require("../assets/ios_icon_light.png"),
      };

const LABELS: Record<string, string> = {
  light: "Daylight",
  dark: "Midnight",
  iosOnly: "iOS",
  androidOnly: "Android",
};

/** Names configured for this platform in example/app.json, used when the native module is missing. */
const CONFIGURED: string[] =
  Platform.OS === "android"
    ? ["light", "dark", "androidOnly"]
    : ["light", "dark", "iosOnly"];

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
  return PREVIEWS[name];
}

export function pickerIcons(): AppIconPickerIcon[] {
  return listIconNames().map((name) => ({
    name,
    label: iconLabel(name),
    preview: iconPreview(name),
  }));
}
