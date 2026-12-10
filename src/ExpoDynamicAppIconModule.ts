import { NativeModule, requireOptionalNativeModule } from "expo-modules-core";

import type { ApplyMode } from "./types";

/** State as the native modules report it (names are plain strings). */
export type NativeIconState = {
  current: string;
  pending: string | null;
  pendingApply: ApplyMode | null;
  selected: string;
  /** Android only; iOS leaves it out. */
  followingTheme?: { light: string; dark: string } | null;
};

export type NativeIconChangeEvent = NativeIconState & {
  type: "pending" | "applied";
};

type Events = {
  onIconChange(event: NativeIconChangeEvent): void;
};

export declare class ExpoDynamicAppIconNativeModule extends NativeModule<Events> {
  /** Resolves with the selected name (`"DEFAULT"` for the primary icon). */
  setAppIcon(
    name: string | null,
    apply: ApplyMode,
    silent: boolean,
    /** Android only: the iOS function takes three arguments. */
    keepFollowingTheme?: boolean,
  ): Promise<string>;
  /** Android only. Both `null` stops following. Resolves with what is followed afterwards. */
  setThemeIcons?(
    light: string | null,
    dark: string | null,
  ): Promise<{ light: string; dark: string } | null>;
  getAppIcon(): Promise<string>;
  getIconState(): Promise<NativeIconState>;
  getAvailableIcons(): string[];
  isSupported(): boolean;
}

/**
 * The native module, or `null` where it is not linked (Expo Go, a build made
 * before the package was installed, or an unsupported platform).
 */
export default requireOptionalNativeModule<ExpoDynamicAppIconNativeModule>(
  "ExpoDynamicAppIcon",
);
