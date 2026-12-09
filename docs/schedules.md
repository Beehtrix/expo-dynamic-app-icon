# Icon schedules

Show a seasonal or event icon for a date range: a winter icon over the holidays, a launch-week
icon, a Halloween pumpkin every October. Schedules are declarative and local: a list of rules in
your JavaScript, checked on the device. There is no server and no background job.

```tsx
import { useIconSchedule } from "@howincodes/expo-dynamic-app-icon";

const SCHEDULE = [
  { icon: "christmas", from: "12-24", to: "12-26" }, // every year
  { icon: "winter", from: "12-01", to: "01-06" },    // every year, over the new year
  { icon: "launch", from: "2027-03-01", to: "2027-03-07" }, // once
];

export default function App() {
  useIconSchedule(SCHEDULE, { fallback: "DEFAULT" });
  return <Navigation />;
}
```

## Rules

Each rule is `{ icon, from, to, id? }`.

| Field | Value |
| --- | --- |
| `icon` | An icon name from your config, or `null` / `"DEFAULT"` for the primary icon. |
| `from`, `to` | `"MM-DD"`: a day that repeats every year. `"YYYY-MM-DD"`: one calendar day. A `Date` or an ISO date-time (`"2027-03-01T09:00"`): an exact instant. Both ends must be `"MM-DD"`, or both dated. |
| `id` | Optional name, shown in warnings. |

- **Both ends are inclusive.** `to: "12-26"` lasts until the end of 26 December. A `Date` or
  date-time `to` is the exact last instant.
- **Days are local time** on the device. `"2027-03-01"` starts at local midnight (not UTC, which is
  what `new Date("2027-03-01")` would give).
- **Year wrap**: in an `"MM-DD"` rule, a `to` before `from` runs over the new year:
  `{ from: "12-20", to: "01-06" }` is active from 20 December to 6 January.
- **First match wins.** Put narrow rules (Christmas) before wide ones (winter).
- `"02-29"` is allowed. In other years the rule simply starts on 1 March.
- **Invalid rules are skipped** with a one-time `console.warn`: a bad day (`"02-30"`, `"13-01"`), a
  mix of `"MM-DD"` and dated ends, a dated `from` after `to`, an unreadable string. Check a schedule
  in a unit test with `validateIconSchedule(rules)`, which returns `{ index, message }` per problem.

## `useIconSchedule(rules, options?)`

Applies the schedule when the component mounts and every time the app returns to the foreground
(`AppState` `"active"`). It only calls `setAppIcon` when the icon the schedule wants differs from
the **selected** icon, so on Android it does not queue the same change again and again.

| Option | Default | Notes |
| --- | --- | --- |
| `fallback` | none | Icon to use when no rule matches. Without it the schedule never undoes itself: after the season the icon stays. Pass `"DEFAULT"` (or `null`) to return to the primary icon. |
| `apply` | `"background"` | Android timing, passed to `setAppIcon`. |
| `enabled` | `true` | Set to `false` to stop, for example once the user picked an icon by hand. |
| `onResult` | | Called with each run's result. |
| `onError` | | Called with an `IconError` when a run fails. |

It returns `{ result, error, run }`. `rules` can be an inline array: each run uses the latest one,
and a new array alone does not trigger a run.

## `applyIconSchedule(rules, options?)`

The same as one run of the hook, as a plain async function, for code outside React:

```ts
import { applyIconSchedule } from "@howincodes/expo-dynamic-app-icon";

const result = await applyIconSchedule(SCHEDULE, { fallback: "DEFAULT" });
// result.status: "changed" | "unchanged" | "no-match" | "unsupported" | "unknown-icon"
```

Options: `now` (a `Date`, for tests), `fallback`, `apply`. It resolves with
`{ status, icon, rule }` and rejects with the `IconError` of `setAppIcon` when the change fails.
It does nothing (and says so in `status`) when the device cannot change the icon or the rule names
an icon that is not built for this platform.

`resolveIconSchedule(rules, now?)` returns the active rule (`{ rule, index, icon }`) or `null`
without touching the icon.

## Platform behaviour (read this before shipping)

**iOS shows an alert for every change.** The public API (`setAlternateIconName`) always shows the
system alert "You have changed the icon for ...". A schedule therefore shows that alert once when a
rule starts (the first time the app is opened in the range) and once when it ends, if you use a
`fallback`. Users did not tap anything, so the alert can be surprising: keep schedules to a few
changes a year, and say in your app what the seasonal icon is. The alert-free path is a build-time
opt-in that uses private API; see the README before you turn it on.

**iOS only changes the icon while the app is active.** The schedule runs when the app is opened,
never in the background. If iOS refuses because the app is still launching (`APP_NOT_ACTIVE`), the
hook ignores the error and tries again on the next `"active"`.

**Android applies the change when the user leaves the app** (with the default
`apply: "background"`). A rule that starts while the app is closed takes effect the next time the
app is opened and then left. With `apply: "nextLaunch"` the new icon is enabled the next time
the app starts instead.

**Nothing runs while the app is closed.** A schedule cannot switch the icon at midnight on
24 December if nobody opens the app; it switches the next time someone does.

**A schedule overrides the user's choice.** If your app also lets users pick an icon, decide which
wins. A common pattern: run the schedule only while the user has not picked one.

```tsx
const [userPicked, setUserPicked] = useStoredFlag("userPickedIcon"); // your own persisted flag
useIconSchedule(SCHEDULE, { fallback: "DEFAULT", enabled: !userPicked });
<AppIconPicker icons={ICONS} onChange={() => setUserPicked(true)} />;
```
