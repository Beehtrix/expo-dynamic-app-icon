/**
 * In-memory stand-in for `@howincodes/expo-dynamic-app-icon`, for Jest:
 *
 * ```js
 * jest.mock("@howincodes/expo-dynamic-app-icon", () =>
 *   require("@howincodes/expo-dynamic-app-icon/jest"),
 * );
 * ```
 *
 * By default it behaves like iOS: changes apply at once and emit an
 * `"applied"` event. With `mockAppIconState.reset({ platform: "android" })`
 * changes (except `apply: "now"`) stay pending until you call
 * `mockAppIconState.applyPending()`, like an app going to the background.
 * Android mode also follows the system theme like the native module:
 * `setThemeIcons` turns it on, `mockAppIconState.setSystemTheme("dark")`
 * flips the theme and queues that theme's icon.
 * Every function is a `jest.fn` (when Jest is present), so you can assert calls
 * or override results. Use `mockAppIconState` to set up and reset the state.
 */
import { IconError, isIconError } from "./errors";
import * as previews from "./previews";
import {
  DEFAULT_ICON,
  normalizeSetAppIconArgs,
  normalizeThemeIconsArg,
} from "./shared";
import type {
  AppIconName,
  ApplyMode,
  IconChangeEvent,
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
export * from "./mockExtras";
export { IconError, isIconError };

type MockState = {
  available: string[];
  current: string;
  pending: string | null;
  pendingApply: ApplyMode | null;
  supported: boolean;
  /** `"android"` keeps changes pending; `"ios"` (default) applies them at once. */
  platform: "ios" | "android";
  /** Android mode: the icons followed for the system theme, or `null`. */
  followingTheme: ThemeIcons | null;
  /** The system theme the mock pretends to have. Default: `"light"`. */
  systemTheme: "light" | "dark";
};

const initial = (): MockState => ({
  available: [],
  current: DEFAULT_ICON,
  pending: null,
  pendingApply: null,
  supported: true,
  platform: "ios",
  followingTheme: null,
  systemTheme: "light",
});

let mock: MockState = initial();
const listeners = new Set<IconChangeListener>();

declare const jest:
  | { fn<T extends (...args: any[]) => any>(impl: T): T }
  | undefined;

function fn<T extends (...args: any[]) => any>(impl: T): T {
  return typeof jest !== "undefined" && jest?.fn ? jest.fn(impl) : impl;
}

function snapshot(): IconState {
  const current = mock.current as AppIconName;
  const pending = mock.pending as AppIconName | null;
  return {
    current,
    pending,
    pendingApply: pending ? mock.pendingApply : null,
    selected: pending ?? current,
    followingTheme:
      mock.platform === "android" && mock.followingTheme
        ? { ...mock.followingTheme }
        : null,
  };
}

/** Queue the followed theme's icon (Android mode), like the native module does. */
function followTheme() {
  if (mock.platform !== "android" || !mock.followingTheme) return;
  const target = mock.followingTheme[mock.systemTheme];
  if (mock.pending === target) return;
  if (target === mock.current) {
    if (mock.pending === null) return;
    mock.pending = null;
    mock.pendingApply = null;
  } else {
    mock.pending = target;
    mock.pendingApply = "background";
  }
  emit("pending");
}

function emit(type: "pending" | "applied") {
  const event: IconChangeEvent = { ...snapshot(), type };
  for (const listener of [...listeners]) listener(event);
}

export const mockAppIconState = {
  /**
   * Reset the mock. `available` defaults to no icons (any name is then
   * accepted), `current` to `"DEFAULT"`, `supported` to `true`.
   */
  reset(state: Partial<MockState> = {}) {
    mock = { ...initial(), ...state };
    listeners.clear();
  },
  get(): Readonly<MockState> {
    return mock;
  },
  /**
   * Change the system theme. In Android mode with theme following on, the
   * theme's icon is queued (apply it with `applyPending()`).
   */
  setSystemTheme(theme: "light" | "dark") {
    if (mock.systemTheme === theme) return;
    mock.systemTheme = theme;
    followTheme();
  },
  /** Android mode: apply the pending change, as if the user left the app. */
  applyPending() {
    if (mock.pending === null) return;
    mock.current = mock.pending;
    mock.pending = null;
    mock.pendingApply = null;
    emit("applied");
  },
};

export const setAppIcon = fn(
  async (
    name: IconName | "DEFAULT" | null,
    options?: SetAppIconOptions | boolean,
  ): Promise<AppIconName> => {
    const request = normalizeSetAppIconArgs(name, options);
    if (!mock.supported) {
      throw new IconError(
        "NOT_SUPPORTED",
        "Alternate icons are not supported (mock).",
      );
    }
    const target = request.name ?? DEFAULT_ICON;
    assertKnown(target);
    if (!request.keepFollowingTheme) mock.followingTheme = null;
    if (mock.platform === "android" && request.apply !== "now") {
      const hadPending = mock.pending !== null;
      if (target === mock.current) {
        mock.pending = null;
        mock.pendingApply = null;
        if (hadPending) emit("pending");
      } else {
        mock.pending = target;
        mock.pendingApply = request.apply;
        emit("pending");
      }
      return target as AppIconName;
    }
    mock.pending = null;
    mock.pendingApply = null;
    if (target !== mock.current) {
      mock.current = target;
      emit("applied");
    }
    return mock.current as AppIconName;
  },
);

function assertKnown(target: string) {
  if (
    target !== DEFAULT_ICON &&
    mock.available.length > 0 &&
    !mock.available.includes(target)
  ) {
    throw new IconError("UNKNOWN_ICON", `No icon named "${target}" (mock).`);
  }
}

/**
 * Android mode: follow the system theme (see `mockAppIconState.setSystemTheme`).
 * iOS mode: does nothing and resolves `null`, like the native module.
 */
export const setThemeIcons = fn(
  async (icons: SetThemeIconsInput | null): Promise<ThemeIcons | null> => {
    const normalized = normalizeThemeIconsArg(icons);
    if (mock.platform !== "android") return null;
    if (!mock.supported) {
      throw new IconError(
        "NOT_SUPPORTED",
        "Alternate icons are not supported (mock).",
      );
    }
    if (normalized) {
      assertKnown(normalized.light);
      assertKnown(normalized.dark);
    }
    mock.followingTheme = normalized;
    followTheme();
    return normalized ? { ...normalized } : null;
  },
);

export const registerIconPreviews = fn(previews.registerIconPreviews);
export const getIconPreview = fn(previews.getIconPreview);
export const getIconPreviews = fn(previews.getIconPreviews);
export const addIconPreviewsListener = fn(previews.addIconPreviewsListener);

export const getAppIcon = fn(
  async (): Promise<AppIconName> => mock.current as AppIconName,
);

export const getIconState = fn(async (): Promise<IconState> => snapshot());

export const getAvailableIcons = fn(
  (): IconName[] => [...mock.available] as IconName[],
);

export const isSupported = fn((): boolean => mock.supported);

export const addIconChangeListener = fn(
  (listener: IconChangeListener): IconChangeSubscription => {
    listeners.add(listener);
    return {
      remove: () => {
        listeners.delete(listener);
      },
    };
  },
);

export const configureWebIcons = fn(
  (_icons: Partial<Record<IconName, WebIconSource>>): void => {},
);
