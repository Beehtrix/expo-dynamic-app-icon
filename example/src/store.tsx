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

/** How long a deep link may wait for the app to become active (system prompts included). */
const ACTIVE_DEADLINE_MS = 30000;
/** Pause after "active" so UIKit has finished activating the scene before the icon call. */
const SETTLE_MS = 300;

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Resolve `true` once the app is active, or `false` after the timeout.
 *
 * Listens for the change event and also polls: React Native drops
 * repeated states, so an "active" that was never preceded by a visible
 * "inactive" sends no event at all.
 */
function waitUntilActive(timeoutMs: number): Promise<boolean> {
  if (AppState.currentState === "active") return Promise.resolve(true);
  return new Promise((resolve) => {
    let settled = false;
    const finish = (active: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearInterval(poll);
      subscription.remove();
      resolve(active);
    };
    const timer = setTimeout(() => finish(false), timeoutMs);
    const poll = setInterval(() => {
      if (AppState.currentState === "active") finish(true);
    }, 250);
    const subscription = AppState.addEventListener("change", (status) => {
      if (status === "active") finish(true);
    });
  });
}

/**
 * Run a link once the app is active. iOS refuses icon changes while the app
 * is inactive, which is the case right after the "Open in ...?" prompt and
 * under any system alert. When iOS still says APP_NOT_ACTIVE, wait for the
 * app to come back and retry once.
 */
async function runLinkWhenActive(url: string): Promise<LinkResult> {
  const deadline = Date.now() + ACTIVE_DEADLINE_MS;
  await waitUntilActive(ACTIVE_DEADLINE_MS);
  await delay(SETTLE_MS);
  const first = await runLink(url);
  if (first.code !== "APP_NOT_ACTIVE") return first;
  console.log(
    `EDAI_RETRY ${JSON.stringify({ url, appState: AppState.currentState, ts: new Date().toISOString() })}`,
  );
  // JS may still report "active" for a moment after UIKit resigned it:
  // give the state a beat to catch up before waiting on it.
  await delay(SETTLE_MS);
  await waitUntilActive(Math.max(0, deadline - Date.now()));
  await delay(SETTLE_MS);
  return runLink(url);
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
      const result = await runLinkWhenActive(url);
      printResult(result);
      setLastLink(result);
      setLinks((list) =>
        push(
          list,
          entry(
            result.ok ? "handled" : result.code ?? "failed",
            result.ok ? "success" : "danger",
            result.ok
              ? `${result.action}${result.name ? ` ${result.name}` : ""}${result.theme ? ` ${result.theme}` : ""}${result.apply ? ` (apply ${result.apply})` : ""}`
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
