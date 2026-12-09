# Migrate from `expo-dynamic-app-icon` (outsung)

This guide is for apps that use the original [`expo-dynamic-app-icon`](https://github.com/outsung/expo-dynamic-app-icon) (1.x, last published in 2023). This package grew from that project, so the Android alias names are the same and the move is short.

If you use a fork of it (`@mozzius/expo-dynamic-app-icon`, `@bsky.app/expo-dynamic-app-icon` and others), read [from-mozzius-expo-dynamic-app-icon.md](./from-mozzius-expo-dynamic-app-icon.md) as well: the config is close to that one.

## Why switch

- The original package has not been updated since 2023 (last release July 2023, last commit March 2024). This one is maintained and supports Expo SDK 53 and newer.
- On Android, the original disables the real `MainActivity` the first time an alternate icon is picked, which can break deep links and notification taps. In 4.0 `MainActivity` is never disabled.
- iOS 18 dark and tinted variants, Android adaptive icons, and a separate icon image per platform.
- Typed errors: `setAppIcon` rejects with an `IconError` instead of returning `false`.
- A way to go back to the primary icon (`setAppIcon(null)`), state and events (`getIconState()`, `addIconChangeListener()`), a `useAppIcon()` hook and a ready-made `<AppIconPicker />`.

## 1. Config mapping

The original takes one `image` per icon for both platforms. Ours takes an `ios` entry and an `android` entry (either or both).

| `expo-dynamic-app-icon` (outsung) | `@howincodes/expo-dynamic-app-icon` 4.0 |
| --- | --- |
| Plugin string `"expo-dynamic-app-icon"` | `"@howincodes/expo-dynamic-app-icon"` |
| Options: an object, one key per icon | The same shape works. The 4.0 form wraps it as `{ icons: { ... } }`. <!-- VERIFY: option name (icons wrapper; a plain map of icons also works) --> |
| `"image": "./a.png"` | `"ios": "./a.png", "android": "./a.png"` (use the same file for both, or a different one for each) |
| `"prerendered": true` | Not needed and not supported. Remove it. |
| (no dark or tinted) | `ios: { light, dark?, tinted? }` |
| (no adaptive icon) | `android: { foregroundImage, backgroundColor }`, plus optional `backgroundImage`, `monochromeImage`, `label` <!-- VERIFY: option name (android.backgroundImage, android.monochromeImage, android.label) --> |
| (none) | `ios.icon` (Liquid Glass), `ios.allowSilent`, `android.retiredIcons`, `typesFile` <!-- VERIFY: option name (ios.icon, ios.allowSilent, android.retiredIcons, typesFile) --> |

Before:

```json
["expo-dynamic-app-icon", {
  "red":  { "image": "./assets/icon1.png", "prerendered": true },
  "gray": { "image": "./assets/icon2.png", "prerendered": true }
}]
```

After:

```json
["@howincodes/expo-dynamic-app-icon", { "icons": {
  "red":  { "ios": "./assets/icon1.png", "android": "./assets/icon1.png" },
  "gray": { "ios": "./assets/icon2.png", "android": "./assets/icon2.png" }
} }]
```

Without an `android` entry (or without an `ios` entry) the icon does not exist on that platform.

## 2. API mapping

| `expo-dynamic-app-icon` (outsung) | `@howincodes/expo-dynamic-app-icon` 4.0 |
| --- | --- |
| `setAppIcon(name: string): string \| false` (synchronous) | `await setAppIcon(name \| null, options?): Promise<IconName \| "DEFAULT">`. Rejects with `IconError` instead of returning `false`. Pass `null` to go back to the primary icon. |
| `getAppIcon(): string` (synchronous; `"DEFAULT"` for the primary icon) | `await getAppIcon()`: asynchronous, same values. |
| (none) | `getIconState()`, `getAvailableIcons()`, `isSupported()`, `addIconChangeListener()`, `useAppIcon()`, `<AppIconPicker />`, `useIconSchedule()` |

Before:

```ts
import { setAppIcon, getAppIcon } from "expo-dynamic-app-icon";

const ok = setAppIcon("red"); // "red" or false
const current = getAppIcon();
```

After:

```ts
import { setAppIcon, getAppIcon } from "@howincodes/expo-dynamic-app-icon";

try {
  await setAppIcon("red");
} catch (error) {
  // an IconError: error.code is UNKNOWN_ICON, NOT_SUPPORTED, APP_NOT_ACTIVE, ...
}
const current = await getAppIcon(); // "red" or "DEFAULT"
```

## 3. Steps

1. Make sure the app is on Expo SDK 53 or newer.
2. Remove the old package: `npm uninstall expo-dynamic-app-icon`
3. Install ours: `npx expo install @howincodes/expo-dynamic-app-icon`
4. In `app.json` / `app.config.*`, replace the plugin entry using the table above. Delete `prerendered`.
5. Change the imports. Make `setAppIcon` and `getAppIcon` `await`ed calls and replace `=== false` checks with `try`/`catch`.
6. Check the setup: `npx expo-dynamic-app-icon doctor`
7. Regenerate the native projects: `npx expo prebuild --clean`, then build again (`npx expo run:ios`, `npx expo run:android` or an EAS build). A JavaScript reload is not enough.
8. Commit the generated `expo-dynamic-app-icon-env.d.ts` (the typed icon names) and make sure your `tsconfig.json` includes it. <!-- VERIFY: option name (typesFile default expo-dynamic-app-icon-env.d.ts) -->

## 4. Android alias names

The original names its aliases `<package>.MainActivity<key>`, with the key as written. Ours uses the same names for alternate icons, so **keep your keys unchanged and users keep the icon they picked.**

- 4.0 adds a primary-icon alias, `<package>.MainActivityDefault`, and moves the launcher entry to it. The original used `MainActivity` itself.
- The original disables `MainActivity` on the first icon change, so some of your users have it disabled right now. On the first launch after the update, 4.0 re-enables it before the first screen, and removes a duplicate launcher entry the next time the user leaves the app. <!-- VERIFY: launcher repair also covers state left by the original package, not only by 3.x -->
- Keys must start with a letter and use only letters, digits and `_`. Names that differ only by case are rejected, and `default` is reserved. If a key breaks a rule, you have to rename it, which renames its alias. List the old key in `android.retiredIcons`, so users who had it selected keep a launcher entry. <!-- VERIFY: option name (android.retiredIcons) -->

## 5. Gotchas

- **Everything is asynchronous now.** The old calls were synchronous and returned `false` on failure; a missing `await` or a leftover `=== false` check will not fail loudly.
- **Switching back.** The original `setAppIcon` took a name only. Use `setAppIcon(null)` (or `"DEFAULT"`) for the primary icon.
- **Android timing.** By default the icon changes when the user leaves the app and the change is saved to disk. Use `{ apply: "now" }` for an immediate change (some launchers then close the app or briefly show both icons), or `{ apply: "nextLaunch" }`.
- **iOS alert.** iOS shows its own alert when the icon changes. Ours has an optional private-API path (`ios.allowSilent`), off by default, not reliable on iOS 26.1 and later and risky in App Review. <!-- VERIFY: option name (ios.allowSilent) -->
- **Committed native folders.** If you keep `ios/` and `android/` in git, run `prebuild --clean`. Otherwise old alias entries in `AndroidManifest.xml` and old icon entries in `Info.plist` can stay behind.
- **Expo Go.** The native module is missing there. Calls do nothing, log one warning, and `isSupported()` returns `false`.
- **Icon changes need a native build.** They cannot be added with an over-the-air update.
