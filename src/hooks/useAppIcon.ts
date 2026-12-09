import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";

import type { DynamicAppIconApi } from "../api";
import { toIconError } from "../errors";
import type { IconError } from "../errors";
import { DEFAULT_ICON } from "../shared";
import type {
  AppIconName,
  IconName,
  IconState,
  SetAppIconOptions,
} from "../types";

export interface UseAppIconResult extends IconState {
  /** Alternate icons built into this app for this platform (without `"DEFAULT"`). */
  available: IconName[];
  /** `false` where the icon cannot change (Expo Go, Mac Catalyst, no plugin setup). */
  supported: boolean;
  /** `true` until the first icon state has been read. */
  loading: boolean;
  /** `true` while a `setIcon` call is running. */
  changing: boolean;
  /** The error of the last failed `setIcon` or state read, cleared by the next success. */
  error: IconError | null;
  /**
   * Change the icon. `selected` updates at once (optimistic) and rolls back
   * when the change fails. Resolves `true` on success and `false` on failure
   * (the error is in `error`); it never rejects.
   */
  setIcon(
    name: IconName | "DEFAULT" | null,
    options?: SetAppIconOptions,
  ): Promise<boolean>;
  /** Back to the primary icon: `setIcon(null, options)`. */
  reset(options?: SetAppIconOptions): Promise<boolean>;
  /** Read the icon state again. Runs on mount and when the app becomes active. */
  refresh(): Promise<void>;
}

const INITIAL_STATE: IconState = {
  current: DEFAULT_ICON,
  pending: null,
  pendingApply: null,
  selected: DEFAULT_ICON,
};

/** Build `useAppIcon` on top of an icon API. */
export function createUseAppIcon(api: DynamicAppIconApi) {
  /**
   * The app icon as React state: current, pending and selected icon, the
   * icons built into the app, and `setIcon` with an optimistic update.
   *
   * Listens for icon change events and reads the state again when the app
   * returns to the foreground, so a change applied while the app was in the
   * background (Android) or at the next launch shows up.
   */
  return function useAppIcon(): UseAppIconResult {
    const [state, setState] = useState<IconState>(INITIAL_STATE);
    const [loading, setLoading] = useState(true);
    const [changing, setChanging] = useState(false);
    const [error, setError] = useState<IconError | null>(null);
    const [optimistic, setOptimistic] = useState<AppIconName | null>(null);
    const [supported, setSupported] = useState(() => api.isSupported());
    const [available, setAvailable] = useState<IconName[]>(() =>
      api.getAvailableIcons(),
    );

    const mounted = useRef(true);
    /** Id of the newest `setIcon` call; older calls must not touch state. */
    const requestId = useRef(0);
    /** Bumped on every state write, so a slow read cannot overwrite a newer one. */
    const stateVersion = useRef(0);

    const writeState = useCallback((next: IconState) => {
      stateVersion.current += 1;
      setState(next);
    }, []);

    const refresh = useCallback(async () => {
      const version = stateVersion.current;
      setSupported(api.isSupported());
      setAvailable(api.getAvailableIcons());
      try {
        const next = await api.getIconState();
        if (!mounted.current) return;
        if (stateVersion.current === version) writeState(next);
      } catch (cause) {
        if (mounted.current) setError(toIconError(cause, "NOT_SUPPORTED"));
      } finally {
        if (mounted.current) setLoading(false);
      }
    }, [writeState]);

    useEffect(() => {
      mounted.current = true;
      const subscription = api.addIconChangeListener((event) => {
        if (!mounted.current) return;
        const { type: _type, ...next } = event;
        writeState(next);
      });
      const appState = AppState.addEventListener("change", (status) => {
        if (status === "active") refresh();
      });
      refresh();
      return () => {
        mounted.current = false;
        subscription.remove();
        appState.remove();
      };
    }, [refresh, writeState]);

    const setIcon = useCallback(
      async (
        name: IconName | "DEFAULT" | null,
        options?: SetAppIconOptions,
      ): Promise<boolean> => {
        const id = ++requestId.current;
        const target = (name ?? DEFAULT_ICON) as AppIconName;
        setOptimistic(target);
        setChanging(true);
        try {
          await api.setAppIcon(name, options);
          // Read the real state: the change may be queued (Android) or
          // ignored (Expo Go resolves without changing anything).
          const next = await api.getIconState();
          if (!mounted.current) return true;
          if (id === requestId.current) {
            writeState(next);
            setError(null);
          }
          return true;
        } catch (cause) {
          if (mounted.current && id === requestId.current) {
            setError(toIconError(cause, "INVALID_ARGUMENT"));
            // Roll back to what the device really has.
            await refresh();
          }
          return false;
        } finally {
          if (mounted.current && id === requestId.current) {
            setOptimistic(null);
            setChanging(false);
          }
        }
      },
      [refresh, writeState],
    );

    const reset = useCallback(
      (options?: SetAppIconOptions) => setIcon(null, options),
      [setIcon],
    );

    return {
      ...state,
      selected: optimistic ?? state.selected,
      available,
      supported,
      loading,
      changing,
      error,
      setIcon,
      reset,
      refresh,
    };
  };
}

export type UseAppIcon = ReturnType<typeof createUseAppIcon>;
