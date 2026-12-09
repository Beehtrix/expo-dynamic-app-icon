import { IconError } from "./errors";
import type {
  AppIconName,
  ApplyMode,
  IconChangeEvent,
  IconState,
  SetAppIconOptions,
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
    return { name: iconName, apply: "background", silent: options };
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
  return { name: iconName, apply, silent: true };
}

export function defaultState(): IconState {
  return {
    current: DEFAULT_ICON,
    pending: null,
    pendingApply: null,
    selected: DEFAULT_ICON,
  };
}

/** Coerce a native state object into the public shape. */
type RawState =
  | {
      current?: string | null;
      pending?: string | null;
      pendingApply?: ApplyMode | null;
      selected?: string | null;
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
  };
}

export function toIconChangeEvent(raw: RawState): IconChangeEvent {
  return {
    ...toIconState(raw),
    type: raw?.type === "pending" ? "pending" : "applied",
  };
}
