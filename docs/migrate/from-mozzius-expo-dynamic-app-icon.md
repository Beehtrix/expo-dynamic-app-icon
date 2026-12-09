# Migrate from `@mozzius/expo-dynamic-app-icon`

This guide is for apps that use [`@mozzius/expo-dynamic-app-icon`](https://github.com/mozzius/expo-dynamic-app-icon) (1.x), and for its fork `@bsky.app/expo-dynamic-app-icon`, which has the same plugin options and API. It is also the closest match to this package: ours grew from the same original project, so the config is almost the same.

## Why switch

- The package has had no release since January 2026. This one is maintained.
- iOS 18 dark and tinted variants, Android adaptive icons and an Android monochrome (themed) layer. <!-- VERIFY: option name (android.monochromeImage) -->
- On Android, `MainActivity` is never disabled, so deep links, notification taps and `expo run:android` keep working while an alternate icon is active.
- Android changes are applied when the user leaves the app and are saved to disk. The app is not moved to the back or killed.
- `setAppIcon` returns a promise that settles after the change, and rejects with a typed `IconError` instead of returning `false`.
- State and events (`getIconState()`, `addIconChangeListener()`), a `useAppIcon()` hook and a ready-made `<AppIconPicker />`.
- iOS 26 Liquid Glass `.icon` alternates, per-icon Android `label`, icon schedules, web favicon switching, a Jest mock and a `doctor` command. <!-- VERIFY: option name (ios.icon, android.label) -->

## 1. Config mapping

| `@mozzius/expo-dynamic-app-icon` | `@howincodes/expo-dynamic-app-icon` 4.0 |
| --- | --- |
| Plugin string (their README writes `"expo-dynamic-app-icon"`; use whatever string is in your config now) | `"@howincodes/expo-dynamic-app-icon"` |
| Options: an object, one key per icon | The same object works as it is. The 4.0 form wraps it as `{ icons: { ... } }`. <!-- VERIFY: option name (icons wrapper; a plain map of icons also works) --> |
| `"<name>": { "ios": "./a.png" }` | `"<name>": { "ios": "./a.png" }` (same; a 1024×1024 PNG) |
| `"<name>": { "android": "./a.png" }` | `"<name>": { "android": "./a.png" }` (same; legacy icon plus round icon) |
| `ios` only or `android` only (an icon for one platform) | Same. An icon with one entry does not exist on the other platform. |
| `"prerendered": true` | Not needed and not supported. Remove it. |
| (no dark or tinted) | `ios: { light, dark?, tinted? }` |
| (no adaptive icon) | `android: { foregroundImage, backgroundColor }`, plus optional `backgroundImage`, `monochromeImage`, `label` <!-- VERIFY: option name (android.backgroundImage, android.monochromeImage, android.label) --> |
| (none) | `ios.icon` (Liquid Glass), `ios.allowSilent`, `android.retiredIcons`, `typesFile` <!-- VERIFY: option name (ios.icon, ios.allowSilent, android.retiredIcons, typesFile) --> |

Before:

```json
["@mozzius/expo-dynamic-app-icon", {
  "red":  { "ios": "./assets/red.png",  "android": "./assets/red.png",  "prerendered": true },
  "gray": { "android": "./assets/gray.png" }
}]
```

After:

```json
["@howincodes/expo-dynamic-app-icon", { "icons": {
  "red":  { "ios": "./assets/red.png",  "android": "./assets/red.png" },
  "gray": { "android": "./assets/gray.png" }
} }]
```

## 2. API mapping

| `@mozzius/expo-dynamic-app-icon` | `@howincodes/expo-dynamic-app-icon` 4.0 |
| --- | --- |
| `setAppIcon(name \| null): IconName \| "DEFAULT" \| false` (synchronous) | `await setAppIcon(name \| null, options?): Promise<IconName \| "DEFAULT">`. Rejects with `IconError` instead of returning `false`. |
| `getAppIcon(): IconName \| "DEFAULT"` (synchronous) | `await getAppIcon()`: asynchronous, same values. |
| `IconName` | `IconName`. A union of your keys after prebuild. |
| (none) | `getIconState()`, `getAvailableIcons()`, `isSupported()`, `addIconChangeListener()`, `useAppIcon()`, `<AppIconPicker />`, `useIconSchedule()` |

Before:

```ts
import { setAppIcon, getAppIcon } from "@mozzius/expo-dynamic-app-icon";

const result = setAppIcon("red");   // "red", or false on failure
if (result === false) showError();
const current = getAppIcon();       // "red" or "DEFAULT"
```

After:

```ts
import { setAppIcon, getAppIcon } from "@howincodes/expo-dynamic-app-icon";

try {
  await setAppIcon("red");
} catch (error) {
  showError(error); // an IconError: error.code is UNKNOWN_ICON, NOT_SUPPORTED, APP_NOT_ACTIVE, ...
}
const current = await getAppIcon(); // "red" or "DEFAULT"
```

If your code reads `getAppIcon()` during render, move it to state: use `useAppIcon()` (it returns `current`, `selected`, `pending` and a `setIcon` that never rejects), or call `getAppIcon()` in an effect.

## 3. Steps

1. Make sure the app is on Expo SDK 53 or newer.
2. Remove the old package: `npm uninstall @mozzius/expo-dynamic-app-icon` (for the fork: `@bsky.app/expo-dynamic-app-icon`).
3. Install ours: `npx expo install @howincodes/expo-dynamic-app-icon`
4. In `app.json` / `app.config.*`, change the plugin string. Delete `prerendered`. Keep your icon keys as they are (see the next section).
5. Change the imports. Make `setAppIcon` and `getAppIcon` `await`ed calls and replace `=== false` checks with `try`/`catch`.
6. Check the setup: `npx expo-dynamic-app-icon doctor`
7. Regenerate the native projects: `npx expo prebuild --clean`, then build again (`npx expo run:ios`, `npx expo run:android` or an EAS build). A JavaScript reload is not enough.
8. Commit the generated `expo-dynamic-app-icon-env.d.ts` (the typed icon names) and make sure your `tsconfig.json` includes it. <!-- VERIFY: option name (typesFile default expo-dynamic-app-icon-env.d.ts) -->

## 4. Android alias names

Android remembers which launcher entry is enabled by its component name, so a changed name can reset the icon a user picked, or leave them with no launcher entry.

`@mozzius/expo-dynamic-app-icon` names its aliases `<package>.MainActivity<key>`, with the key exactly as written in your config. This package uses the same names for alternate icons, so **keep your keys unchanged and no one loses their icon.**

Differences to know about:

- 4.0 adds a primary-icon alias, `<package>.MainActivityDefault`, and moves the launcher entry there. Your old setup used `MainActivity` itself for the primary icon.
- The old package disables `MainActivity` the first time someone picks an alternate icon. On the first launch after the update, 4.0 re-enables it before the first screen, and removes a duplicate launcher entry the next time the user leaves the app (never while it is in the foreground). The app is not restarted. <!-- VERIFY: launcher repair also covers state left by this package, not only by 3.x -->
- Keys must follow the 4.0 rules: they start with a letter and use only letters, digits and `_`. Names that differ only by case are rejected, and `default` is reserved. If one of your keys breaks a rule (for example `dark-mode`), you must rename it. That renames its alias too: list the old key in `android.retiredIcons` so users who had it selected keep a launcher entry. <!-- VERIFY: option name (android.retiredIcons) -->

## 5. Gotchas

- **Everything is asynchronous now.** The old calls were synchronous and returned `false` on failure; a missing `await` or a leftover `=== false` check will not fail loudly.
- **The old package closed the app on Android** after `setAppIcon` (it sends the task to the back and kills the process shortly after). Ours does not. By default the change is applied when the user leaves the app, and you can use `{ apply: "now" }` or `{ apply: "nextLaunch" }`. Show the pending state if you want: `getIconState().pending`.
- **iOS alert.** The old package uses Apple's public API, so iOS already shows its alert. That does not change. Ours has an optional private-API path (`ios.allowSilent`), off by default, not reliable on iOS 26.1 and later and risky in App Review. <!-- VERIFY: option name (ios.allowSilent) -->
- **Android files.** Single-image icons are written as `ic_launcher_dynamic_<key>.png`. If you reference the old `@mipmap/<key>` resources by hand in your own native code, point them at the new names.
- **Committed native folders.** If you keep `ios/` and `android/` in git, run `prebuild --clean`. Otherwise the old `CFBundleAlternateIcons` entries in `Info.plist` and the old alias entries in `AndroidManifest.xml` can stay behind.
- **Expo Go.** The native module is missing there. Calls do nothing, log one warning, and `isSupported()` returns `false`.
- **Icon changes need a native build.** They cannot be added with an over-the-air update.
