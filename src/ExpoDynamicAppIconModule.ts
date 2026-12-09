import { NativeModule, requireOptionalNativeModule } from "expo-modules-core";

import type { ApplyMode } from "./types";

/** State as the native modules report it (names are plain strings). */
export type NativeIconState = {
  current: string;
  pending: string | null;
  pendingApply: ApplyMode | null;
  selected: string;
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
  ): Promise<string>;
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
