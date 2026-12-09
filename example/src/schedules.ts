import type { IconName, IconScheduleRule } from "@howincodes/expo-dynamic-app-icon";

import { listIconNames } from "./icons";

/** `YYYY-MM-DD` in local time (toISOString would shift the day in UTC). */
export function localDay(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

function pick(names: IconName[], preferred: string, fallbackIndex: number): IconName {
  return (
    names.find((name) => name === preferred) ??
    names[Math.min(fallbackIndex, names.length - 1)] ??
    ("DEFAULT" as IconName)
  );
}

/**
 * Demo rules built around today, so the schedule is always demonstrable:
 * one rule active now, one that ended last month, one yearly rule for
 * New Year. Icons come from what this platform's build really has.
 */
export function buildDemoRules(today: Date): IconScheduleRule[] {
  const names = listIconNames();
  return [
    {
      id: "holiday",
      icon: pick(names, "holiday", 0),
      from: localDay(addDays(today, -2)),
      to: localDay(addDays(today, 3)),
    },
    {
      id: "launch-week",
      icon: pick(names, "light", 1),
      from: localDay(addDays(today, -30)),
      to: localDay(addDays(today, -24)),
    },
    {
      id: "new-year",
      icon: pick(names, "holiday", 1),
      from: "12-31",
      to: "01-02",
    },
  ];
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** `"2026-12-07"` -> `"7 Dec"`, `"12-31"` -> `"31 Dec, yearly"`. */
export function formatRuleDate(value: IconScheduleRule["from"]): string {
  if (value instanceof Date) return `${value.getDate()} ${MONTHS[value.getMonth()]}`;
  const yearly = /^(\d{2})-(\d{2})$/.exec(value);
  if (yearly) return `${Number(yearly[2])} ${MONTHS[Number(yearly[1]) - 1]}`;
  const dated = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (dated) return `${Number(dated[3])} ${MONTHS[Number(dated[2]) - 1]}`;
  return value;
}

export function isYearly(rule: IconScheduleRule): boolean {
  return typeof rule.from === "string" && /^\d{2}-\d{2}$/.test(rule.from);
}
