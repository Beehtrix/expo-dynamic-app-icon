import type { DynamicAppIconApi } from "./api";
import { DEFAULT_ICON, warnOnce } from "./shared";
import type { AppIconName, ApplyMode, IconName } from "./types";

/**
 * A point in time for a schedule rule:
 *
 * - `"MM-DD"`: a day that repeats every year (`"12-24"`). Local time.
 * - `"YYYY-MM-DD"`: one calendar day (`"2026-12-24"`). Local time.
 * - A `Date`, or an ISO date-time string (`"2026-12-24T18:00"`): an exact instant.
 *
 * A rule's `from` and `to` must both be `"MM-DD"`, or both be dated.
 */
export type IconScheduleDate = Date | string;

export interface IconScheduleRule {
  /** The icon to show while the rule is active. `null` or `"DEFAULT"` for the primary icon. */
  icon: IconName | "DEFAULT" | null;
  /** First day (or instant) of the rule, inclusive. */
  from: IconScheduleDate;
  /**
   * Last day (or instant) of the rule, inclusive: `"12-26"` lasts until the
   * end of 26 December. For `"MM-DD"` rules, a `to` before `from` wraps over
   * the new year (`from: "12-20", to: "01-06"`).
   */
  to: IconScheduleDate;
  /** Optional name for logs and results. */
  id?: string;
}

export interface IconScheduleIssue {
  /** Position of the rule in the array. */
  index: number;
  message: string;
}

export interface IconScheduleMatch {
  rule: IconScheduleRule;
  index: number;
  /** The rule's icon, `"DEFAULT"` for `null`. */
  icon: AppIconName;
}

export interface ApplyIconScheduleOptions {
  /** The time to check the rules against. Default: now. */
  now?: Date;
  /**
   * The icon to use when no rule matches. Leave it out to keep whatever icon
   * is set (the schedule then never undoes itself); pass `null` or
   * `"DEFAULT"` to go back to the primary icon when a season ends.
   */
  fallback?: IconName | "DEFAULT" | null;
  /** Passed to `setAppIcon` (Android only). Default: `"background"`. */
  apply?: ApplyMode;
}

export type IconScheduleStatus =
  /** `setAppIcon` was called with `icon`. */
  | "changed"
  /** The selected icon already is `icon`; nothing was called. */
  | "unchanged"
  /** No rule matched and there is no `fallback`; nothing was called. */
  | "no-match"
  /** This device cannot change the icon (`isSupported()` is `false`). */
  | "unsupported"
  /** `icon` is not an icon built into this app for this platform; nothing was called. */
  | "unknown-icon";

export interface IconScheduleResult {
  status: IconScheduleStatus;
  /** The icon the schedule wants now, or `null` when it wants nothing. */
  icon: AppIconName | null;
  /** The matching rule, or `null` (no match, or the fallback was used). */
  rule: IconScheduleRule | null;
}

type ParsedRule =
  | { kind: "yearly"; from: number; to: number }
  | { kind: "dated"; from: number; to: number };

const MONTH_DAY = /^(\d{2})-(\d{2})$/;
const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/** `MMDD` as a number (`1224`), or `null` when invalid. Feb 29 is allowed. */
function parseMonthDay(value: string): number | null {
  const match = MONTH_DAY.exec(value);
  if (!match) return null;
  const month = Number(match[1]);
  const day = Number(match[2]);
  if (month < 1 || month > 12 || day < 1 || day > DAYS_IN_MONTH[month - 1]) {
    return null;
  }
  return month * 100 + day;
}

/** Epoch ms for a dated value; `endOfDay` makes `"YYYY-MM-DD"` inclusive. */
function parseDated(value: IconScheduleDate, endOfDay: boolean): number | null {
  if (value instanceof Date) {
    const time = value.getTime();
    return Number.isNaN(time) ? null : time;
  }
  const day = DAY.exec(value);
  if (day) {
    const year = Number(day[1]);
    const month = Number(day[2]) - 1;
    const date = Number(day[3]);
    // Parse by hand: `new Date("2026-12-24")` is UTC midnight, not local.
    const start = new Date(year, month, date);
    if (
      start.getFullYear() !== year ||
      start.getMonth() !== month ||
      start.getDate() !== date
    ) {
      return null;
    }
    return endOfDay
      ? new Date(year, month, date + 1).getTime() - 1
      : start.getTime();
  }
  // A full ISO date-time. Without a zone it is local time (ECMAScript).
  if (!/^\d{4}-\d{2}-\d{2}T/.test(value)) return null;
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? null : time;
}

function describe(value: unknown): string {
  return value instanceof Date ? value.toString() : JSON.stringify(value);
}

function parseRule(
  rule: IconScheduleRule,
): { ok: true; parsed: ParsedRule } | { ok: false; message: string } {
  if (!rule || typeof rule !== "object") {
    return { ok: false, message: "a rule must be an object" };
  }
  const { icon, from, to } = rule;
  if (icon !== null && (typeof icon !== "string" || icon.length === 0)) {
    return {
      ok: false,
      message: `"icon" must be an icon name, "DEFAULT" or null, received ${describe(icon)}`,
    };
  }
  const isYearly = (value: unknown) =>
    typeof value === "string" && MONTH_DAY.test(value);
  if (isYearly(from) || isYearly(to)) {
    if (!isYearly(from) || !isYearly(to)) {
      return {
        ok: false,
        message: `"from" and "to" must both be "MM-DD" or both be dates, received ${describe(from)} and ${describe(to)}`,
      };
    }
    const start = parseMonthDay(from as string);
    const end = parseMonthDay(to as string);
    if (start === null || end === null) {
      return {
        ok: false,
        message: `invalid "MM-DD" day in ${describe(from)} to ${describe(to)}`,
      };
    }
    return { ok: true, parsed: { kind: "yearly", from: start, to: end } };
  }
  const isDateLike = (value: unknown) =>
    value instanceof Date || typeof value === "string";
  if (!isDateLike(from) || !isDateLike(to)) {
    return {
      ok: false,
      message: `"from" and "to" must be "MM-DD", "YYYY-MM-DD", an ISO date-time or a Date, received ${describe(from)} and ${describe(to)}`,
    };
  }
  const start = parseDated(from, false);
  const end = parseDated(to, true);
  if (start === null || end === null) {
    return {
      ok: false,
      message: `invalid date in ${describe(from)} to ${describe(to)}`,
    };
  }
  if (start > end) {
    return {
      ok: false,
      message: `"from" (${describe(from)}) is after "to" (${describe(to)})`,
    };
  }
  return { ok: true, parsed: { kind: "dated", from: start, to: end } };
}

function matches(parsed: ParsedRule, now: Date): boolean {
  if (parsed.kind === "dated") {
    const time = now.getTime();
    return time >= parsed.from && time <= parsed.to;
  }
  const today = (now.getMonth() + 1) * 100 + now.getDate();
  if (parsed.from <= parsed.to) {
    return today >= parsed.from && today <= parsed.to;
  }
  // Wraps over the new year, for example 12-20 to 01-06.
  return today >= parsed.from || today <= parsed.to;
}

/**
 * Check rules without applying them. Returns one entry per invalid rule;
 * an empty array means every rule is valid. Useful in a unit test of your
 * own schedule.
 */
export function validateIconSchedule(
  rules: readonly IconScheduleRule[],
): IconScheduleIssue[] {
  const issues: IconScheduleIssue[] = [];
  rules.forEach((rule, index) => {
    const result = parseRule(rule);
    if (!result.ok) issues.push({ index, message: result.message });
  });
  return issues;
}

/**
 * The first rule that is active at `now`, or `null`. Pure: it does not read
 * or change the app icon. Invalid rules are skipped with a one-time warning.
 */
export function resolveIconSchedule(
  rules: readonly IconScheduleRule[],
  now: Date = new Date(),
): IconScheduleMatch | null {
  for (let index = 0; index < rules.length; index++) {
    const rule = rules[index];
    const result = parseRule(rule);
    if (!result.ok) {
      warnOnce(
        `schedule:${index}:${result.message}`,
        `Icon schedule rule ${index}${rule && rule.id ? ` ("${rule.id}")` : ""} is ignored: ${result.message}.`,
      );
      continue;
    }
    if (matches(result.parsed, now)) {
      return { rule, index, icon: (rule.icon ?? DEFAULT_ICON) as AppIconName };
    }
  }
  return null;
}

/** Build `applyIconSchedule` on top of an icon API. */
export function createApplyIconSchedule(api: DynamicAppIconApi) {
  /**
   * Switch to the icon of the first active rule, if it differs from the
   * selected icon. Call it at launch and when the app returns to the
   * foreground (`useIconSchedule` does both).
   *
   * Rejects with an `IconError` when `setAppIcon` fails.
   */
  return async function applyIconSchedule(
    rules: readonly IconScheduleRule[],
    options: ApplyIconScheduleOptions = {},
  ): Promise<IconScheduleResult> {
    if (!api.isSupported()) {
      return { status: "unsupported", icon: null, rule: null };
    }
    const match = resolveIconSchedule(rules, options.now ?? new Date());
    let icon: AppIconName | null = null;
    if (match) {
      icon = match.icon;
    } else if (options.fallback !== undefined) {
      icon = (options.fallback ?? DEFAULT_ICON) as AppIconName;
    }
    const rule = match ? match.rule : null;
    if (icon === null) {
      return { status: "no-match", icon: null, rule: null };
    }
    const available = api.getAvailableIcons() as string[];
    if (
      icon !== DEFAULT_ICON &&
      available.length > 0 &&
      !available.includes(icon)
    ) {
      warnOnce(
        `schedule-unknown:${icon}`,
        `Icon schedule wants "${icon}", which is not built into this app for this platform (available: ${available.join(", ")}). Nothing was changed.`,
      );
      return { status: "unknown-icon", icon, rule };
    }
    const state = await api.getIconState();
    if (state.selected === icon) {
      return { status: "unchanged", icon, rule };
    }
    await api.setAppIcon(
      icon,
      options.apply ? { apply: options.apply } : undefined,
    );
    return { status: "changed", icon, rule };
  };
}
