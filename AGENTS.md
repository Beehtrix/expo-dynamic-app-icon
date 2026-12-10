# AGENTS.md: @howincodes/expo-dynamic-app-icon

Guidance for AI coding agents (Claude Code, Cursor, Copilot, Codex...) adding alternate app icons
to an Expo app with this package, or working on the package itself.

## What it is
A config plugin plus a small native module that lets an Expo app switch its home-screen icon at
runtime on iOS and Android. The plugin generates every native file at `npx expo prebuild`; the JS
API switches and reads the icon. It also ships a React layer (`useAppIcon`, `<AppIconPicker />`,
icon schedules), a CLI (`doctor`, `generate`) and a Jest mock.

## Decision tree: the user says X → do Y

| The user says / asks | Do this |
|---|---|
| "Let users choose the app icon", "alternate icons", "dynamic app icon" in an Expo app | Set up the plugin (steps below), then `<AppIconPicker />` on a settings screen. |
| Wants their own design for the icon screen | Restyle `<AppIconPicker />` (`theme`, `styles`, `render*` slots, `previewShape`), compose `AppIconPicker.Root`/`.Item`/`.Preview`/`.Label`, or go headless with `useAppIconPicker()`. `useAppIcon()` for the raw state. |
| Locked / premium / paid icons | Not a built-in feature: `meta: { premium: true }` + `renderBadge` (lock) + `onBeforeChange` that opens the paywall and resolves `true` after purchase. See docs/picker.md recipes. |
| "Holiday / seasonal / event icon", "change the icon on a date" | `useIconSchedule(rules, { fallback: "DEFAULT" })` in the root component. Read "Schedules" below first. |
| "Change the icon from the server / remotely / with a push" | Not possible without the app running. Ship the icons in the build; pick one in JS (for example from a remote config value) when the app is opened. |
| "Add a new icon with an OTA update / EAS Update" | Not possible: icons are native resources. Add it to the plugin config, prebuild, ship a new build. |
| "It does nothing in Expo Go" | Expected: native module. Use a development build (`npx expo run:ios` / `run:android`). `isSupported()` is `false` there. |
| "The icon does not change on Android" | It changes when the user leaves the app (default `apply: "background"`). Check `getIconState().pending`. |
| "iOS shows an alert when the icon changes" | That is iOS. The alert-free path is a build-time opt-in using private API (App Review risk); explain before enabling, see the README. |
| "Prebuild fails with an icon name error" | Names: letters, digits, `_`, starting with a letter; no `default`; no two names that differ only by case. |
| "Check my icon setup", CI check | `npx expo-dynamic-app-icon doctor` (`--json` for CI). |
| "Make the icon images" from one picture | `npx expo-dynamic-app-icon generate art.png --name <key> --write`. |
| Jest error about the native module | `jest.mock("@howincodes/expo-dynamic-app-icon", () => require("@howincodes/expo-dynamic-app-icon/jest"))`. |

## Setting it up (do exactly this)
1. `npx expo install @howincodes/expo-dynamic-app-icon`
2. Add the plugin with one key per icon to `app.json` / `app.config.*` `plugins`. Each key has an
   `ios` entry (a 1024×1024 PNG, or `{ light, dark?, tinted? }`), an `android` entry (a PNG, or
   `{ foregroundImage, backgroundColor }`), or both. Copy the shape from the README; do not invent
   option names.
3. Run `npx expo-dynamic-app-icon doctor` and fix every error.
4. `npx expo prebuild --clean`, then rebuild the native app (`npx expo run:ios` / `run:android` or
   an EAS build). A JS reload is not enough.
5. Add UI: `<AppIconPicker icons={[{ name, label, preview: getIconPreview(name) }]} />`. Prebuild
   generates the previews and `expo-dynamic-app-icon-previews.ts`; import that module once (for
   example at the top of `App.tsx`) and commit it with `.expo-dynamic-app-icon/previews/`.
   Your own bundled images work too.
6. Android dark-mode icon: `android: { followSystemTheme: { dark: "<icon>" } }` in the plugin options,
   or `setThemeIcons({ light, dark })` / `setThemeIcons(null)` at runtime. Do not build this with
   `Appearance` listeners and `setAppIcon`. On iOS give the icon `{ light, dark, tinted }` images instead.

## Rules for code you write
- Import from `@howincodes/expo-dynamic-app-icon` only; never from `build/` or `src/`.
- `setAppIcon(name, { apply })` takes an options object. The old boolean second argument is
  deprecated; do not write it.
- Use `null` or `"DEFAULT"` for the primary icon. `IconName` is a union of the configured names
  after prebuild; do not cast arbitrary strings to it.
- `setAppIcon` **rejects** with an `IconError` (it no longer resolves `false`). Catch it and branch
  on `error.code`. `useAppIcon().setIcon` never rejects: it resolves `true`/`false` and fills `error`.
- Hide or disable icon UI when `isSupported()` is `false` (Expo Go, Mac Catalyst, missing setup).
- `getAvailableIcons()` and `isSupported()` are synchronous. `getAppIcon()` and `getIconState()`
  are async.
- Do not rely on `addIconChangeListener` alone: changes applied while JS was not running (Android
  background or next launch) are not emitted. Read `getIconState()` on mount and on `AppState`
  `"active"`, or use `useAppIcon()`, which does both.
- On Android, show the pending state (`pending` / `pendingApply`) so users know when the icon will
  change. The picker does this.
- Never call `setAppIcon` on a timer or in a loop. On iOS each change shows an alert; on Android
  each change re-enables a launcher entry.
- Schedules override the user's choice. If the app also has a picker, stop the schedule once the
  user picked (`enabled: false`).
- Do not enable the iOS alert-free option without telling the developer it uses private API.

## Errors (`IconError.code`)
- `UNKNOWN_ICON`: the name is not configured for this platform (an icon with only an `ios` entry
  does not exist on Android).
- `NOT_SUPPORTED`: the device or OS cannot change the icon.
- `NOT_CONFIGURED`: the native project has no icon setup from the plugin: prebuild and rebuild.
- `INVALID_ARGUMENT`: bad name or `apply` value.
- `APP_NOT_ACTIVE`: iOS refused because the app was not in the foreground. Retry when it is.
- `IOS_FAILED`, `ANDROID_FAILED`: the OS reported an error; the message has the details.
- `WEB_FAILED`: web without `configureWebIcons`, or no `document`.

## Schedules
`{ icon, from, to }` rules, first match wins. `"MM-DD"` repeats yearly (a `to` before `from` wraps
over the new year); `"YYYY-MM-DD"` is one local day; `Date` / ISO date-time is an exact instant.
Both ends inclusive. Without `fallback` the icon stays after the season. iOS shows its alert for
every scheduled change, so keep schedules to a few changes a year. Nothing runs while the app is
closed. Details: `docs/schedules.md`.

## Working on this repository
- `npm ci`, then `npm run lint`, `npm run typecheck`, `npm test` (plugin), `npm run test:cli`,
  `npm run test:ui` (hooks, picker, schedules).
- The React layer is built from an API object (`src/createExtras.ts`), bound to the native module
  in `src/extras.ts` and to the Jest mock in `src/mockExtras.ts`. Never read the API at module top
  level: the entry and the extras import each other.
- Docs: `README.md`, `docs/cli.md`, `docs/picker.md`, `docs/schedules.md`.
