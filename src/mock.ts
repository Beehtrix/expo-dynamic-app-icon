/**
 * In-memory stand-in for `@howincodes/expo-dynamic-app-icon`, for Jest:
 *
 * ```js
 * jest.mock("@howincodes/expo-dynamic-app-icon", () =>
 *   require("@howincodes/expo-dynamic-app-icon/jest"),
 * );
 * ```
 *
 * It behaves like iOS: changes apply at once and emit an `"applied"` event.
 * Every function is a `jest.fn` (when Jest is present), so you can assert calls
 * or override results. Use `mockAppIconState` to set up and reset the state.
 */
import { IconError, isIconError } from "./errors";
import { DEFAULT_ICON, normalizeSetAppIconArgs } from "./shared";
import type {
  AppIconName,
  IconChangeEvent,
  IconChangeListener,
  IconChangeSubscription,
  IconName,
  IconState,
  SetAppIconOptions,
  WebIconSource,
} from "./types";

export * from "./types";
export { IconError, isIconError };

type MockState = {
  available: string[];
  current: string;
  supported: boolean;
};

const initial = (): MockState => ({
  available: [],
  current: DEFAULT_ICON,
  supported: true,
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
  return { current, pending: null, pendingApply: null, selected: current };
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
    if (
      target !== DEFAULT_ICON &&
      mock.available.length > 0 &&
      !mock.available.includes(target)
    ) {
      throw new IconError("UNKNOWN_ICON", `No icon named "${target}" (mock).`);
    }
    if (target !== mock.current) {
      mock.current = target;
      const event: IconChangeEvent = { ...snapshot(), type: "applied" };
      for (const listener of [...listeners]) listener(event);
    }
    return mock.current as AppIconName;
  },
);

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
