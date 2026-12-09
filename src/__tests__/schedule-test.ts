import * as mock from "../mock";
import { mockAppIconState } from "../mock";
import { applyIconSchedule } from "../mockExtras";
import {
  resolveIconSchedule,
  validateIconSchedule,
  type IconScheduleRule,
} from "../schedule";
import { resetWarnings } from "../shared";

const asMock = (fn: unknown) => fn as jest.Mock;
/** Local date (month is 1-based here). */
const at = (y: number, m: number, d: number, h = 12, min = 0) =>
  new Date(y, m - 1, d, h, min);

const winter: IconScheduleRule = { icon: "snow", from: "12-20", to: "01-06" };

let warn: jest.SpyInstance;
beforeEach(() => {
  resetWarnings();
  warn = jest.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => warn.mockRestore());

describe("resolveIconSchedule: yearly MM-DD rules", () => {
  it.each([
    ["first day, morning", at(2026, 12, 20, 0, 0), true],
    ["New Year's Eve", at(2026, 12, 31, 23, 59), true],
    ["New Year's Day", at(2027, 1, 1, 0, 0), true],
    ["last day, late evening", at(2027, 1, 6, 23, 59), true],
    ["day after the end", at(2027, 1, 7, 0, 0), false],
    ["day before the start", at(2026, 12, 19, 23, 59), false],
    ["mid-year", at(2026, 7, 1), false],
  ])("wraps over the new year: %s", (_name, now, active) => {
    const match = resolveIconSchedule([winter], now);
    expect(match !== null).toBe(active);
    if (match) expect(match).toMatchObject({ icon: "snow", index: 0 });
  });

  it("repeats every year", () => {
    const rule = { icon: "pumpkin", from: "10-25", to: "10-31" } as const;
    for (const year of [2026, 2030, 2041]) {
      expect(resolveIconSchedule([rule], at(year, 10, 31))?.icon).toBe(
        "pumpkin",
      );
      expect(resolveIconSchedule([rule], at(year, 11, 1))).toBeNull();
    }
  });

  it("supports a single day", () => {
    const rule = { icon: "heart", from: "02-14", to: "02-14" } as const;
    expect(resolveIconSchedule([rule], at(2027, 2, 14, 0, 0))).not.toBeNull();
    expect(resolveIconSchedule([rule], at(2027, 2, 15, 0, 0))).toBeNull();
  });

  it("accepts Feb 29 and still ends on time in other years", () => {
    const rule = { icon: "leap", from: "02-29", to: "03-02" } as const;
    expect(resolveIconSchedule([rule], at(2028, 2, 29))).not.toBeNull();
    expect(resolveIconSchedule([rule], at(2027, 3, 1))).not.toBeNull();
    expect(resolveIconSchedule([rule], at(2027, 2, 28))).toBeNull();
  });
});

describe("resolveIconSchedule: dated rules", () => {
  it("treats YYYY-MM-DD as whole local days, end day included", () => {
    const rule = { icon: "launch", from: "2026-12-24", to: "2026-12-26" };
    expect(resolveIconSchedule([rule], at(2026, 12, 23, 23, 59))).toBeNull();
    expect(resolveIconSchedule([rule], at(2026, 12, 24, 0, 0))).not.toBeNull();
    expect(
      resolveIconSchedule([rule], new Date(2026, 11, 26, 23, 59, 59, 999)),
    ).not.toBeNull();
    expect(resolveIconSchedule([rule], at(2026, 12, 27, 0, 0))).toBeNull();
    // Not repeated the next year.
    expect(resolveIconSchedule([rule], at(2027, 12, 25))).toBeNull();
  });

  it("treats Date objects and ISO date-times as exact instants", () => {
    const rule = {
      icon: "live",
      from: new Date(2026, 11, 24, 18, 0),
      to: "2026-12-24T20:00",
    };
    expect(resolveIconSchedule([rule], at(2026, 12, 24, 17, 59))).toBeNull();
    expect(resolveIconSchedule([rule], at(2026, 12, 24, 18, 0))).not.toBeNull();
    expect(resolveIconSchedule([rule], at(2026, 12, 24, 20, 0))).not.toBeNull();
    expect(resolveIconSchedule([rule], at(2026, 12, 24, 20, 1))).toBeNull();
  });
});

describe("resolveIconSchedule: order and invalid rules", () => {
  it("returns the first matching rule when rules overlap", () => {
    const rules: IconScheduleRule[] = [
      { icon: "christmas", from: "12-24", to: "12-26", id: "xmas" },
      winter,
    ];
    expect(resolveIconSchedule(rules, at(2026, 12, 25))).toMatchObject({
      icon: "christmas",
      index: 0,
    });
    expect(resolveIconSchedule(rules, at(2026, 12, 28))).toMatchObject({
      icon: "snow",
      index: 1,
    });
    // Reversed order: the wider rule wins.
    expect(
      resolveIconSchedule([...rules].reverse(), at(2026, 12, 25))?.icon,
    ).toBe("snow");
  });

  it("maps a null icon to DEFAULT", () => {
    const match = resolveIconSchedule(
      [{ icon: null, from: "01-01", to: "12-31" }],
      at(2026, 6, 1),
    );
    expect(match?.icon).toBe("DEFAULT");
  });

  it("skips invalid rules with one warning each and keeps looking", () => {
    const rules = [
      { icon: "bad", from: "13-01", to: "01-05" },
      { icon: "bad", from: "02-30", to: "03-01" },
      { icon: "bad", from: "12-01", to: "2026-12-31" },
      { icon: "bad", from: "2026-12-31", to: "2026-12-01" },
      { icon: "bad", from: "next week", to: "later" },
      { icon: 42, from: "01-01", to: "12-31" },
      { icon: "good", from: "01-01", to: "12-31" },
    ] as unknown as IconScheduleRule[];
    expect(resolveIconSchedule(rules, at(2026, 12, 15))?.icon).toBe("good");
    resolveIconSchedule(rules, at(2026, 12, 15));
    expect(warn).toHaveBeenCalledTimes(6);
    expect(warn.mock.calls[0][0]).toContain("rule 0");
  });

  it("returns null for an empty schedule", () => {
    expect(resolveIconSchedule([], at(2026, 1, 1))).toBeNull();
  });
});

describe("validateIconSchedule", () => {
  it("lists every invalid rule with a reason", () => {
    const issues = validateIconSchedule([
      winter,
      { icon: "a", from: "12-01", to: new Date(2026, 0, 1) },
      { icon: "b", from: "2026-02-30", to: "2026-03-01" },
      { icon: "c", from: new Date(Number.NaN), to: new Date() },
      { icon: "", from: "01-01", to: "01-02" },
    ] as IconScheduleRule[]);
    expect(issues.map((issue) => issue.index)).toEqual([1, 2, 3, 4]);
    expect(issues[0].message).toMatch(/both be "MM-DD"/);
    expect(issues[1].message).toMatch(/invalid date/);
    expect(issues[3].message).toMatch(/"icon"/);
  });

  it("returns nothing for valid rules", () => {
    expect(
      validateIconSchedule([
        winter,
        { icon: "x", from: "2026-01-01", to: "2026-01-31" },
        { icon: null, from: new Date(0), to: new Date(1) },
      ]),
    ).toEqual([]);
  });
});

describe("applyIconSchedule", () => {
  beforeEach(() => {
    mockAppIconState.reset({ available: ["snow", "christmas"] });
  });

  it("changes the icon when the active rule differs", async () => {
    const result = await applyIconSchedule([winter], { now: at(2026, 12, 30) });
    expect(result).toEqual({ status: "changed", icon: "snow", rule: winter });
    expect(mock.setAppIcon).toHaveBeenCalledWith("snow", undefined);
    expect(mockAppIconState.get().current).toBe("snow");
  });

  it("does nothing when the selected icon already matches", async () => {
    mockAppIconState.reset({ available: ["snow"], current: "snow" });
    const result = await applyIconSchedule([winter], { now: at(2026, 12, 30) });
    expect(result.status).toBe("unchanged");
    expect(mock.setAppIcon).not.toHaveBeenCalled();
  });

  it("compares with the selected (pending) icon, not the current one", async () => {
    asMock(mock.getIconState).mockResolvedValueOnce({
      current: "DEFAULT",
      pending: "snow",
      pendingApply: "background",
      selected: "snow",
    });
    const result = await applyIconSchedule([winter], { now: at(2026, 12, 30) });
    expect(result.status).toBe("unchanged");
    expect(mock.setAppIcon).not.toHaveBeenCalled();
  });

  it("leaves the icon alone when nothing matches and there is no fallback", async () => {
    mockAppIconState.reset({ available: ["snow"], current: "snow" });
    const result = await applyIconSchedule([winter], { now: at(2027, 3, 1) });
    expect(result).toEqual({ status: "no-match", icon: null, rule: null });
    expect(mock.setAppIcon).not.toHaveBeenCalled();
  });

  it("goes back to the fallback when the season ends", async () => {
    mockAppIconState.reset({ available: ["snow"], current: "snow" });
    const result = await applyIconSchedule([winter], {
      now: at(2027, 3, 1),
      fallback: null,
      apply: "nextLaunch",
    });
    expect(result).toEqual({ status: "changed", icon: "DEFAULT", rule: null });
    expect(mock.setAppIcon).toHaveBeenCalledWith("DEFAULT", {
      apply: "nextLaunch",
    });
  });

  it("does not call setAppIcon for an icon this platform does not have", async () => {
    const result = await applyIconSchedule(
      [{ icon: "pumpkin", from: "10-01", to: "10-31" }],
      { now: at(2026, 10, 15) },
    );
    expect(result.status).toBe("unknown-icon");
    expect(mock.setAppIcon).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("does nothing where the icon cannot change", async () => {
    mockAppIconState.reset({ supported: false });
    const result = await applyIconSchedule([winter], { now: at(2026, 12, 30) });
    expect(result.status).toBe("unsupported");
    expect(mock.getIconState).not.toHaveBeenCalled();
  });

  it("rejects with the IconError of setAppIcon", async () => {
    asMock(mock.setAppIcon).mockRejectedValueOnce(
      new mock.IconError("APP_NOT_ACTIVE", "not active"),
    );
    await expect(
      applyIconSchedule([winter], { now: at(2026, 12, 30) }),
    ).rejects.toMatchObject({ code: "APP_NOT_ACTIVE" });
  });
});
