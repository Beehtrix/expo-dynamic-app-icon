import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";

import { isIconError, toIconError } from "../errors";
import type { IconError } from "../errors";
import type {
  ApplyIconScheduleOptions,
  IconScheduleResult,
  IconScheduleRule,
} from "../schedule";

export interface UseIconScheduleOptions extends Omit<
  ApplyIconScheduleOptions,
  "now"
> {
  /**
   * Set to `false` to stop applying the schedule, for example after the user
   * picked an icon by hand. Default: `true`.
   */
  enabled?: boolean;
  /** Called after every run with its result. */
  onResult?(result: IconScheduleResult): void;
  /** Called when a run fails (except iOS `APP_NOT_ACTIVE`, which is retried on the next foreground). */
  onError?(error: IconError): void;
}

export interface UseIconScheduleResult {
  /** The result of the last finished run, or `null` before the first one. */
  result: IconScheduleResult | null;
  /** The error of the last failed run, cleared by the next successful one. */
  error: IconError | null;
  /** Run the schedule now. */
  run(): Promise<IconScheduleResult | null>;
}

type ApplyIconSchedule = (
  rules: readonly IconScheduleRule[],
  options?: ApplyIconScheduleOptions,
) => Promise<IconScheduleResult>;

/** Build `useIconSchedule` on top of `applyIconSchedule`. */
export function createUseIconSchedule(applyIconSchedule: ApplyIconSchedule) {
  /**
   * Apply an icon schedule when the component mounts and every time the app
   * returns to the foreground. The icon only changes when the active rule
   * differs from the selected icon. `rules` may be an inline array: the
   * latest value is used on each run, and a new array does not re-run it.
   */
  return function useIconSchedule(
    rules: readonly IconScheduleRule[],
    options: UseIconScheduleOptions = {},
  ): UseIconScheduleResult {
    const enabled = options.enabled ?? true;
    const [result, setResult] = useState<IconScheduleResult | null>(null);
    const [error, setError] = useState<IconError | null>(null);

    const latest = useRef({ rules, options });
    latest.current = { rules, options };
    const mounted = useRef(true);
    const running = useRef<Promise<IconScheduleResult | null> | null>(null);
    const again = useRef(false);

    const runOnce =
      useCallback(async (): Promise<IconScheduleResult | null> => {
        const { rules: current, options: opts } = latest.current;
        try {
          const next = await applyIconSchedule(current, {
            fallback: opts.fallback,
            apply: opts.apply,
          });
          if (mounted.current) {
            setResult(next);
            setError(null);
          }
          opts.onResult?.(next);
          return next;
        } catch (cause) {
          // iOS refuses changes while the app is not active (for example during
          // launch). The next "active" event runs the schedule again.
          if (isIconError(cause, "APP_NOT_ACTIVE")) return null;
          const iconError = toIconError(cause, "INVALID_ARGUMENT");
          if (mounted.current) setError(iconError);
          opts.onError?.(iconError);
          return null;
        }
      }, []);

    const run = useCallback((): Promise<IconScheduleResult | null> => {
      if (running.current) {
        // A run is in progress: run once more after it, with the latest rules.
        again.current = true;
        return running.current;
      }
      const loop = async () => {
        let last: IconScheduleResult | null;
        do {
          again.current = false;
          last = await runOnce();
        } while (again.current && mounted.current);
        running.current = null;
        return last;
      };
      running.current = loop();
      return running.current;
    }, [runOnce]);

    useEffect(() => {
      mounted.current = true;
      return () => {
        mounted.current = false;
      };
    }, []);

    useEffect(() => {
      if (!enabled) return;
      run();
      const subscription = AppState.addEventListener("change", (status) => {
        if (status === "active") run();
      });
      return () => subscription.remove();
    }, [enabled, run]);

    return { result, error, run };
  };
}
