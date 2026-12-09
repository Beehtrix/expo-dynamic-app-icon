import {
  addIconChangeListener,
  type ApplyMode,
  type IconError,
  type IconScheduleResult,
  type IconScheduleRule,
  useIconSchedule,
} from "@howincodes/expo-dynamic-app-icon";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AppState, Linking } from "react-native";

import { type LinkResult, printResult, runLink } from "./deepLinks";
import { buildDemoRules } from "./schedules";

export type Tone = "neutral" | "accent" | "success" | "danger";

export interface LogEntry {
  id: number;
  at: Date;
  title: string;
  detail?: string;
  tone: Tone;
}

export type SchemePref = "system" | "light" | "dark";

const MAX_LOG = 60;

interface Showcase {
  applyMode: ApplyMode;
  setApplyMode(mode: ApplyMode): void;
  schemePref: SchemePref;
  setSchemePref(pref: SchemePref): void;

  /** addIconChangeListener events. */
  events: LogEntry[];
  /** IconError codes from any screen. */
  errors: LogEntry[];
  /** Handled deep links. */
  links: LogEntry[];
  /** Number of edai:// links received. */
  linkCount: number;
  lastLink: LinkResult | null;
  recordError(source: string, error: IconError): void;
  clearLogs(): void;

  /** Bumped when the icon changed outside a useAppIcon hook (deep links). */
  stateTick: number;
  bumpState(): void;

  schedule: {
    rules: IconScheduleRule[];
    enabled: boolean;
    setEnabled(on: boolean): void;
    fallbackToDefault: boolean;
    setFallbackToDefault(on: boolean): void;
    log: LogEntry[];
    result: IconScheduleResult | null;
    run(): Promise<IconScheduleResult | null>;
  };
}

const ShowcaseContext = createContext<Showcase | null>(null);

export function useShowcase(): Showcase {
  const value = useContext(ShowcaseContext);
  if (!value) throw new Error("useShowcase outside ShowcaseProvider");
  return value;
}

let nextId = 1;
function entry(title: string, tone: Tone, detail?: string): LogEntry {
  return { id: nextId++, at: new Date(), title, detail, tone };
}

/**
 * Resolve once the app is active (or after a timeout). With `next`, wait for
 * the next change to active even if it is active now.
 */
function waitUntilActive(next = false, timeoutMs = 4000): Promise<void> {
  if (!next && AppState.currentState === "active") return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      subscription.remove();
      resolve();
    };
    const timer = setTimeout(done, timeoutMs);
    const subscription = AppState.addEventListener("change", (status) => {
      if (status === "active") done();
    });
  });
}

function push(list: LogEntry[], item: LogEntry): LogEntry[] {
  return [item, ...list].slice(0, MAX_LOG);
}

export function ShowcaseProvider({ children }: { children: ReactNode }) {
  const [applyMode, setApplyMode] = useState<ApplyMode>("background");
  const [schemePref, setSchemePref] = useState<SchemePref>("system");
  const [events, setEvents] = useState<LogEntry[]>([]);
  const [errors, setErrors] = useState<LogEntry[]>([]);
  const [links, setLinks] = useState<LogEntry[]>([]);
  const [lastLink, setLastLink] = useState<LinkResult | null>(null);
  const [stateTick, setStateTick] = useState(0);
  const bumpState = useCallback(() => setStateTick((n) => n + 1), []);

  const recordError = useCallback((source: string, error: IconError) => {
    setErrors((list) =>
      push(list, entry(error.code, "danger", `${source}: ${error.message}`)),
    );
  }, []);

  const clearLogs = useCallback(() => {
    setEvents([]);
    setErrors([]);
    setLinks([]);
  }, []);

  // Icon change events, kept here so they survive tab switches.
  useEffect(() => {
    const subscription = addIconChangeListener((event) => {
      const detail =
        event.type === "pending"
          ? event.pending
            ? `${event.pending} waits for ${event.pendingApply}`
            : "pending change cancelled"
          : `home screen shows ${event.current}`;
      setEvents((list) =>
        push(list, entry(event.type, event.type === "applied" ? "success" : "accent", detail)),
      );
      console.log(`EDAI_EVENT ${JSON.stringify({ ...event, ts: new Date().toISOString() })}`);
    });
    return () => subscription.remove();
  }, []);

  // Deep links: the cold-start URL once, then every url event.
  const handledInitial = useRef(false);
  const [linkCount, setLinkCount] = useState(0);
  const handleUrl = useCallback(
    async (url: string) => {
      // Other launch URLs (dev client, OS) are not ours: ignore them quietly.
      if (!/^edai:\/\//i.test(url)) return;
      console.log(`EDAI_LINK ${JSON.stringify({ url, ts: new Date().toISOString() })}`);
      setLinkCount((n) => n + 1);
      setLinks((list) => push(list, entry("received", "neutral", url)));
      // iOS refuses icon changes until the app is active (cold start).
      await waitUntilActive();
      let result = await runLink(url);
      if (result.code === "APP_NOT_ACTIVE") {
        await waitUntilActive(true);
        result = await runLink(url);
      }
      printResult(result);
      setLastLink(result);
      setLinks((list) =>
        push(
          list,
          entry(
            result.ok ? "handled" : result.code ?? "failed",
            result.ok ? "success" : "danger",
            result.ok
              ? `${result.action}${result.name ? ` ${result.name}` : ""}${result.apply ? ` (apply ${result.apply})` : ""}`
              : `${url}: ${result.message ?? ""}`,
          ),
        ),
      );
      if (!result.ok && result.code && result.code !== "BAD_LINK") {
        setErrors((list) =>
          push(list, entry(result.code!, "danger", `deep link: ${result.message ?? ""}`)),
        );
      }
      bumpState();
    },
    [bumpState],
  );

  useEffect(() => {
    if (!handledInitial.current) {
      handledInitial.current = true;
      Linking.getInitialURL().then((url) => {
        if (url) handleUrl(url);
      });
    }
    const subscription = Linking.addEventListener("url", ({ url }) =>
      handleUrl(url),
    );
    return () => subscription.remove();
  }, [handleUrl]);

  // Schedule demo. Off by default so it never fights the test harness.
  const [scheduleEnabled, setScheduleEnabled] = useState(false);
  const [fallbackToDefault, setFallbackToDefault] = useState(false);
  const [scheduleLog, setScheduleLog] = useState<LogEntry[]>([]);
  const rules = useMemo(() => buildDemoRules(new Date()), []);
  const schedule = useIconSchedule(rules, {
    enabled: scheduleEnabled,
    apply: applyMode,
    fallback: fallbackToDefault ? "DEFAULT" : undefined,
    onResult(result) {
      const tone: Tone =
        result.status === "changed"
          ? "success"
          : result.status === "unchanged" || result.status === "no-match"
            ? "neutral"
            : "danger";
      const why = result.rule?.id
        ? `rule "${result.rule.id}"`
        : result.icon
          ? "fallback"
          : "no rule active";
      setScheduleLog((list) =>
        push(list, entry(result.status, tone, `${why}${result.icon ? ` -> ${result.icon}` : ""}`)),
      );
      console.log(`EDAI_SCHEDULE ${JSON.stringify({ ...result, ts: new Date().toISOString() })}`);
      if (result.status === "changed") bumpState();
    },
    onError(error) {
      setScheduleLog((list) => push(list, entry(error.code, "danger", error.message)));
      recordError("schedule", error);
    },
  });

  const value: Showcase = {
    applyMode,
    setApplyMode,
    schemePref,
    setSchemePref,
    events,
    errors,
    links,
    linkCount,
    lastLink,
    recordError,
    clearLogs,
    stateTick,
    bumpState,
    schedule: {
      rules,
      enabled: scheduleEnabled,
      setEnabled: setScheduleEnabled,
      fallbackToDefault,
      setFallbackToDefault,
      log: scheduleLog,
      result: schedule.result,
      run: schedule.run,
    },
  };

  return (
    <ShowcaseContext.Provider value={value}>{children}</ShowcaseContext.Provider>
  );
}
