import { Platform } from "react-native";

import NativeModule from "./ExpoDynamicAppIconModule";
import { toIconError } from "./errors";
import {
  DEFAULT_ICON,
  normalizeSetAppIconArgs,
  normalizeThemeIconsArg,
  toIconChangeEvent,
  toIconState,
  toThemeIcons,
  defaultState,
  warnOnce,
} from "./shared";
import type {
  AppIconName,
  IconChangeListener,
  IconChangeSubscription,
  IconName,
  IconState,
  SetAppIconOptions,
  SetThemeIconsInput,
  ThemeIcons,
  WebIconSource,
} from "./types";

export * from "./types";
export { IconError, isIconError } from "./errors";
export {
  addIconPreviewsListener,
  getIconPreview,
  getIconPreviews,
  registerIconPreviews,
} from "./previews";
export * from "./extras";

function warnUnavailable() {
  warnOnce(
    "unavailable",
    "The native module is not available, so the app icon cannot change. This happens in Expo Go and in builds made before the package was installed: create a development build (npx expo run:ios / run:android). Calls are ignored.",
  );
}

/**
 * Change the app icon. Pass `null` (or `"DEFAULT"`) for the primary icon.
 *
 * Resolves with the selected icon once the change is applied (iOS, Android
 * `apply: "now"`) or safely queued (Android `"background"` / `"nextLaunch"`).
 * Rejects with an {@link IconError}.
 *
 * Where the native module is missing (Expo Go) this does nothing, warns once
 * and resolves with `"DEFAULT"`. Check {@link isSupported} first to hide the UI.
 */
export async function setAppIcon(
  name: IconName | "DEFAULT" | null,
  options?: SetAppIconOptions,
): Promise<AppIconName>;
/**
 * @deprecated Pass an options object. The boolean no longer changes Android
 * timing; on iOS `false` keeps the public API.
 */
export async function setAppIcon(
  name: IconName | "DEFAULT" | null,
  isInBackground: boolean,
): Promise<AppIconName>;
export async function setAppIcon(
  name: IconName | "DEFAULT" | null,
  options?: SetAppIconOptions | boolean,
): Promise<AppIconName> {
  const request = normalizeSetAppIconArgs(name, options);
  if (!NativeModule) {
    warnUnavailable();
    return DEFAULT_ICON;
  }
  try {
    // The iOS function takes three arguments; theme following is Android only.
    const result = await (Platform.OS === "android"
      ? NativeModule.setAppIcon(
          request.name,
          request.apply,
          request.silent,
          request.keepFollowingTheme,
        )
      : NativeModule.setAppIcon(request.name, request.apply, request.silent));
    return (result || DEFAULT_ICON) as AppIconName;
  } catch (error) {
    throw toIconError(
      error,
      Platform.OS === "ios" ? "IOS_FAILED" : "ANDROID_FAILED",
    );
  }
}

/**
 * Android: show `dark` while the system theme is dark and `light` otherwise,
 * or stop following the theme with `null`. The setting is saved and wins
 * over the plugin's `android.followSystemTheme` default.
 *
 * Like `apply: "background"`, the icon changes when the user leaves the app,
 * never while it is in the foreground. While the app is fully closed nothing
 * runs: a theme change is picked up the next time the app is opened, and
 * applied when the user leaves it again. A later `setAppIcon` call turns
 * following off unless it passes `keepFollowingTheme: true`.
 *
 * Resolves with what is followed afterwards (`null` when off). On iOS and web
 * this does nothing and resolves `null`: iOS shows each icon's dark and
 * tinted variants by itself.
 */
export async function setThemeIcons(
  icons: SetThemeIconsInput | null,
): Promise<ThemeIcons | null> {
  const normalized = normalizeThemeIconsArg(icons);
  if (!NativeModule) {
    warnUnavailable();
    return null;
  }
  if (Platform.OS !== "android" || !NativeModule.setThemeIcons) {
    warnOnce(
      "theme-icons-platform",
      "setThemeIcons only works on Android. iOS switches each icon's dark and tinted variants by itself; give the icon { light, dark, tinted } images instead.",
    );
    return null;
  }
  try {
    return toThemeIcons(
      await NativeModule.setThemeIcons(
        normalized?.light ?? null,
        normalized?.dark ?? null,
      ),
    );
  } catch (error) {
    throw toIconError(error, "ANDROID_FAILED");
  }
}

/**
 * The icon the home screen shows now: a name or `"DEFAULT"`. On Android a
 * queued change is not reflected until it is applied; use
 * {@link getIconState} to see it.
 */
export async function getAppIcon(): Promise<AppIconName> {
  if (!NativeModule) {
    warnUnavailable();
    return DEFAULT_ICON;
  }
  return ((await NativeModule.getAppIcon()) || DEFAULT_ICON) as AppIconName;
}

/** Current, pending and selected icon. */
export async function getIconState(): Promise<IconState> {
  if (!NativeModule) {
    warnUnavailable();
    return defaultState();
  }
  return toIconState(await NativeModule.getIconState());
}

/**
 * Names of the alternate icons built into this app for the current platform,
 * in config order. Does not include `"DEFAULT"`.
 */
export function getAvailableIcons(): IconName[] {
  if (!NativeModule) return [];
  return NativeModule.getAvailableIcons() as IconName[];
}

/**
 * `true` when the app icon can be changed here: the native module is linked,
 * the plugin set up icons for this platform, and the OS allows it.
 */
export function isSupported(): boolean {
  if (!NativeModule) return false;
  return NativeModule.isSupported();
}

/**
 * Listen for icon changes made by this app: `"pending"` when a change is
 * queued, replaced or cancelled (Android), `"applied"` when the home screen
 * icon changed. Changes applied while the JS runtime was not running (for
 * example at the next launch) are not reported; read {@link getIconState}
 * when your screen mounts.
 */
export function addIconChangeListener(
  listener: IconChangeListener,
): IconChangeSubscription {
  if (!NativeModule) {
    return { remove() {} };
  }
  const subscription = NativeModule.addListener("onIconChange", (event) =>
    listener(toIconChangeEvent(event)),
  );
  return { remove: () => subscription.remove() };
}

/**
 * Web only: register the favicon (and optional apple-touch-icon) for each icon
 * name. Does nothing on iOS and Android, where icons come from the plugin.
 */
export function configureWebIcons(
  _icons: Partial<Record<IconName, WebIconSource>>,
): void {}
