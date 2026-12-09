/**
 * Registry of the icon names configured in the plugin.
 *
 * At prebuild the config plugin writes a declaration file into your project
 * (`expo-dynamic-app-icon-env.d.ts` by default) that adds
 * `IconName: "sunset" | "midnight"` to this interface. Until then `IconName`
 * is `string`.
 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface DynamicAppIconRegistry {}

/** A configured alternate icon name (a string union after prebuild). */
export type IconName = DynamicAppIconRegistry extends {
  IconName: infer T extends string;
}
  ? T
  : string;

/** An alternate icon name, or `"DEFAULT"` for the app's primary icon. */
export type AppIconName = IconName | "DEFAULT";

/**
 * When an Android icon change is applied. iOS always applies the change
 * immediately and ignores this option.
 *
 * - `"background"` (default): when the user leaves the app (no activity of the
 *   app is visible any more). Survives the app process being killed.
 * - `"nextLaunch"`: not while this process runs; the next time the app starts,
 *   the new icon is enabled, and the old one is removed when the user next
 *   leaves the app.
 * - `"now"`: immediately, while the app is in the foreground. Some launchers
 *   close the app's task or briefly show both icons when this happens.
 */
export type ApplyMode = "background" | "nextLaunch" | "now";

export interface SetAppIconOptions {
  /** Android only. Default: `"background"`. */
  apply?: ApplyMode;
}

export interface IconState {
  /** The icon the home screen shows now. */
  current: AppIconName;
  /**
   * The icon waiting to be applied (Android), or `null` when nothing is
   * waiting. Always `null` on iOS and web.
   */
  pending: AppIconName | null;
  /** When the pending icon will be applied, or `null` when nothing is waiting. */
  pendingApply: ApplyMode | null;
  /** What the user chose: `pending` when set, otherwise `current`. */
  selected: AppIconName;
}

/**
 * - `"pending"`: a change was queued, replaced or cancelled (Android).
 * - `"applied"`: the icon the home screen shows changed.
 */
export type IconChangeType = "pending" | "applied";

export interface IconChangeEvent extends IconState {
  type: IconChangeType;
}

export type IconChangeListener = (event: IconChangeEvent) => void;

export interface IconChangeSubscription {
  remove(): void;
}

/** Codes carried by {@link IconError}. */
export type IconErrorCode =
  /** The name is not one of the icons configured for this platform. */
  | "UNKNOWN_ICON"
  /** The device or OS cannot change the app icon (for example Mac Catalyst). */
  | "NOT_SUPPORTED"
  /** The native project has no icon setup from this plugin: run prebuild and rebuild. */
  | "NOT_CONFIGURED"
  /** An argument was invalid (for example an unknown `apply` mode). */
  | "INVALID_ARGUMENT"
  /** iOS refused the change because the app was not in the foreground. */
  | "APP_NOT_ACTIVE"
  /** iOS is still busy with an earlier change (its alert is pending). Retry later. */
  | "ICON_CHANGE_IN_PROGRESS"
  /** iOS reported an error while changing the icon. */
  | "IOS_FAILED"
  /** Android could not enable the icon's launcher entry. */
  | "ANDROID_FAILED"
  /** Web: no icons were registered with `configureWebIcons`, or there is no document. */
  | "WEB_FAILED";

/**
 * Web favicon for an icon: a URL, or an object with the favicon and an
 * optional `apple-touch-icon` URL.
 */
export type WebIconSource =
  | string
  | { favicon: string; appleTouchIcon?: string };
