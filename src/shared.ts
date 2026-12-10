import { IconError } from "./errors";
import type {
  AppIconName,
  ApplyMode,
  IconChangeEvent,
  IconState,
  SetAppIconOptions,
  SetThemeIconsInput,
  ThemeIcons,
} from "./types";

export const LOG_PREFIX = "[expo-dynamic-app-icon]";
export const DEFAULT_ICON = "DEFAULT";
export const APPLY_MODES: readonly ApplyMode[] = [
  "background",
  "nextLaunch",
  "now",
];

const warned = new Set<string>();

/** `console.warn` a message once per JS runtime. */
export function warnOnce(key: string, message: string) {
  if (warned.has(key)) return;
  warned.add(key);
  console.warn(`${LOG_PREFIX} ${message}`);
}

/** For tests only. */
export function resetWarnings() {
  warned.clear();
}

export type NormalizedRequest = {
  /** `null` for the primary icon. */
  name: string | null;
  apply: ApplyMode;
  /** iOS: allow the private alert-free path (only compiled in with `ios.allowSilent`). */
  silent: boolean;
  /** Android: keep following the system theme after this change. */
  keepFollowingTheme: boolean;
};

/**
 * Validate and normalise the arguments of `setAppIcon`. The 3.x boolean second
 * argument (`isInBackground`) still works, with a one-time deprecation warning:
 * it never changes the Android timing (3.x applied on pause either way), and
 * `false` keeps iOS on the public API.
 */
export function normalizeSetAppIconArgs(
  name: unknown,
  options: SetAppIconOptions | boolean | undefined,
): NormalizedRequest {
  let iconName: string | null;
  if (name === null || name === undefined || name === DEFAULT_ICON) {
    iconName = null;
  } else if (typeof name === "string" && name.length > 0) {
    iconName = name;
  } else {
    throw new IconError(
      "INVALID_ARGUMENT",
      `setAppIcon expects an icon name or null, received ${JSON.stringify(name)}.`,
    );
  }

  if (typeof options === "boolean") {
    warnOnce(
      "legacy-boolean",
      'setAppIcon(name, isInBackground) is deprecated. Pass an options object instead, for example setAppIcon(name, { apply: "background" }). The boolean no longer changes Android timing.',
    );
    return {
      name: iconName,
      apply: "background",
      silent: options,
      keepFollowingTheme: false,
    };
  }

  if (
    options !== undefined &&
    (options === null || typeof options !== "object")
  ) {
    throw new IconError(
      "INVALID_ARGUMENT",
      `setAppIcon options must be an object, received ${JSON.stringify(options)}.`,
    );
  }

  const apply = options?.apply ?? "background";
  if (!APPLY_MODES.includes(apply)) {
    throw new IconError(
      "INVALID_ARGUMENT",
      `Unknown apply mode ${JSON.stringify(apply)}. Use "background", "nextLaunch" or "now".`,
    );
  }
  const keep = options?.keepFollowingTheme;
  if (keep !== undefined && typeof keep !== "boolean") {
    throw new IconError(
      "INVALID_ARGUMENT",
      `keepFollowingTheme must be true or false, received ${JSON.stringify(keep)}.`,
    );
  }
  return { name: iconName, apply, silent: true, keepFollowingTheme: !!keep };
}

function themeIconName(value: unknown, key: string): AppIconName {
  if (value === undefined || value === null || value === DEFAULT_ICON) {
    return DEFAULT_ICON;
  }
  if (typeof value === "string" && value.length > 0) {
    return value as AppIconName;
  }
  throw new IconError(
    "INVALID_ARGUMENT",
    `setThemeIcons: "${key}" must be an icon name, "DEFAULT" or null, received ${JSON.stringify(value)}.`,
  );
}

/**
 * Validate the argument of `setThemeIcons`: `null` (stop following) or
 * `{ light?, dark }`. Missing or `null` names mean the primary icon.
 */
export function normalizeThemeIconsArg(input: unknown): ThemeIcons | null {
  if (input === null) return null;
  if (!input || typeof input !== "object" || !("dark" in input)) {
    throw new IconError(
      "INVALID_ARGUMENT",
      `setThemeIcons expects { light?, dark } or null, received ${JSON.stringify(input)}.`,
    );
  }
  const { light, dark } = input as SetThemeIconsInput;
  const icons = {
    light: themeIconName(light, "light"),
    dark: themeIconName(dark, "dark"),
  };
  if (icons.light === icons.dark) {
    throw new IconError(
      "INVALID_ARGUMENT",
      `setThemeIcons: "light" and "dark" are both "${icons.light}", so the icon would never change. Use null to stop following the theme.`,
    );
  }
  return icons;
}

/** Coerce a native `{ light, dark }` map (or anything else) into `ThemeIcons | null`. */
export function toThemeIcons(raw: unknown): ThemeIcons | null {
  if (!raw || typeof raw !== "object") return null;
  const { light, dark } = raw as { light?: unknown; dark?: unknown };
  if (typeof light !== "string" || typeof dark !== "string") return null;
  return { light: light as AppIconName, dark: dark as AppIconName };
}

export function defaultState(): IconState {
  return {
    current: DEFAULT_ICON,
    pending: null,
    pendingApply: null,
    selected: DEFAULT_ICON,
    followingTheme: null,
  };
}

/** Coerce a native state object into the public shape. */
type RawState =
  | {
      current?: string | null;
      pending?: string | null;
      pendingApply?: ApplyMode | null;
      selected?: string | null;
      followingTheme?: unknown;
      type?: string;
    }
  | null
  | undefined;

export function toIconState(raw: RawState): IconState {
  const current = (raw?.current || DEFAULT_ICON) as AppIconName;
  const pending = (raw?.pending || null) as AppIconName | null;
  const pendingApply = pending ? (raw?.pendingApply ?? "background") : null;
  return {
    current,
    pending,
    pendingApply,
    selected: (raw?.selected || pending || current) as AppIconName,
    followingTheme: toThemeIcons(raw?.followingTheme),
  };
}

export function toIconChangeEvent(raw: RawState): IconChangeEvent {
  return {
    ...toIconState(raw),
    type: raw?.type === "pending" ? "pending" : "applied",
  };
}
