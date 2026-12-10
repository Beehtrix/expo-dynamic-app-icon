---
name: expo-dynamic-app-icon
description: Add runtime-switchable app icons to an Expo / React Native app with @howincodes/expo-dynamic-app-icon, and use it correctly (config plugin + prebuild, setAppIcon with { apply }, IconError codes, getIconState pending changes on Android, useAppIcon hook, <AppIconPicker /> settings screen, seasonal/holiday icon schedules with useIconSchedule, doctor/generate CLI, Jest mock). Use when the user wants users to choose the app icon, alternate icons, a dynamic/seasonal/holiday app icon, an app icon picker, mentions setAlternateIconName or activity-alias icons in Expo, migrates from expo-alternate-app-icons or @mozzius/expo-dynamic-app-icon or 3.x of this package (setAppIcon(name, true), resolves false), or reports "icon does not change on Android", "alert when icon changes on iOS", or "does nothing in Expo Go".
---

# @howincodes/expo-dynamic-app-icon

Config plugin + native module: switch the home-screen icon at runtime on iOS and Android.
Icons are native resources, so every icon change in the config needs prebuild and a new build.

## Set up

1. `npx expo install @howincodes/expo-dynamic-app-icon`
2. Add the plugin to `app.json` with one key per icon (letters, digits, `_`; not `default`):
   ```json
   ["@howincodes/expo-dynamic-app-icon", {
     "sunset": {
       "ios": "./assets/icons/sunset.png",
       "android": { "foregroundImage": "./assets/icons/sunset-fg.png", "backgroundColor": "#FF7A45" }
     }
   }]
   ```
   No images yet? `npx expo-dynamic-app-icon generate art.png --name sunset --write`.
3. `npx expo-dynamic-app-icon doctor` and fix every error.
4. `npx expo prebuild --clean`, then rebuild (`npx expo run:ios` / `run:android` / EAS). Not Expo Go.

## Settings screen

```tsx
import { AppIconPicker } from "@howincodes/expo-dynamic-app-icon";

<AppIconPicker
  icons={[{ name: "sunset", label: "Sunset", preview: require("./assets/icons/sunset.png") }]}
  defaultIcon={{ preview: require("./assets/icon.png") }}
  onError={(e) => report(e.code)}
/>
```

Custom design: restyle the picker (`theme={{ accent, radii, fonts, light: {...}, dark: {...} }}`, `styles`, `renderBadge`/`renderLabel`/`renderPreview`/`renderItem`, `layout="horizontal"`, `previewShape`), compose `AppIconPicker.Root` + `.Item` + `.Preview` + `.Label`, or go headless: `const { items, getGroupProps } = useAppIconPicker({ icons })` and spread `item.getItemProps()` on your `Pressable`. Raw state: `const { selected, pending, available, supported, error, setIcon, reset } = useAppIcon();`

Locked/premium icons are not a switch: `meta: { premium: true }` on the icon, a lock via `renderBadge`, and `onBeforeChange={async (name, { meta }) => !meta?.premium || isPro || (await openPaywall())}` (resolve `false` to cancel).
(`setIcon` is optimistic, rolls back on failure, resolves `true`/`false`, never rejects).

## Seasonal icons

```tsx
useIconSchedule(
  [
    { icon: "christmas", from: "12-24", to: "12-26" },
    { icon: "winter", from: "12-01", to: "01-06" },
  ],
  { fallback: "DEFAULT", enabled: !userPickedAnIcon },
);
```

First match wins; ends inclusive; `"MM-DD"` repeats yearly and wraps over the new year;
`"YYYY-MM-DD"` is one local day. Without `fallback` the icon stays after the season.

## Migrate from 3.x or another package

- `setAppIcon(name, true | false)` becomes `setAppIcon(name)` or `setAppIcon(name, { apply: "now" })`.
- `if (result === false)` becomes `try { await setAppIcon(name) } catch (e) { if (isIconError(e, "UNKNOWN_ICON")) ... }`.
- From expo-alternate-app-icons or @mozzius/expo-dynamic-app-icon: move each icon into this
  plugin's config (same keys), remove the old plugin, `npx expo prebuild --clean`, rebuild.

## Rules

- `setAppIcon(name | null, { apply: "background" | "nextLaunch" | "now" })`. Never the old boolean.
- `setAppIcon` rejects with `IconError`; branch on `error.code` (`UNKNOWN_ICON`, `NOT_SUPPORTED`,
  `NOT_CONFIGURED`, `INVALID_ARGUMENT`, `APP_NOT_ACTIVE`, `IOS_FAILED`, `ANDROID_FAILED`, `WEB_FAILED`).
- Hide icon UI when `isSupported()` is `false`.
- Android applies on leaving the app by default: show `getIconState().pending`. Events do not cover
  changes applied while JS was not running; read state on mount and on `AppState` `"active"`
  (`useAppIcon` does).
- Picker previews: prebuild writes `expo-dynamic-app-icon-previews.ts`; import it once and use
  `getIconPreview(name)`. Commit it with `.expo-dynamic-app-icon/previews/`.
- Android dark-mode icon: `android.followSystemTheme` or `setThemeIcons({ light, dark } | null)`;
  `setAppIcon` turns following off unless `{ keepFollowingTheme: true }`. iOS uses the icon's own
  dark and tinted variants; `setThemeIcons` resolves `null` there.
- Jest: `jest.mock("@howincodes/expo-dynamic-app-icon", () => require("@howincodes/expo-dynamic-app-icon/jest"))`.

## Be honest about limits

iOS shows a system alert on every change (including scheduled ones); the alert-free option is a
build-time opt-in that uses private API, so explain the App Review risk before enabling it. iOS
changes only while the app is active. No change happens while the app is closed, and no icon can be
added over the air. Some Android launchers move the home-screen shortcut when the icon switches.
