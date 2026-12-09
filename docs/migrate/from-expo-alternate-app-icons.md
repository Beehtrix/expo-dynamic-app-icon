# Migrate from `expo-alternate-app-icons`

This guide is for apps that use [`expo-alternate-app-icons`](https://github.com/pchalupa/expo-alternate-app-icons) (v9 to v11) and want to switch to `@howincodes/expo-dynamic-app-icon` 4.0.

Both packages use the same approach: a config plugin that writes the native files at prebuild, an asset catalog on iOS, and one `activity-alias` per icon on Android with `MainActivity` left enabled. Most of the config carries over as it is.

## Why switch

- State and events: `getIconState()` returns `current`, `pending` and `selected`, and `addIconChangeListener()` tells you when a change is queued or applied. There is also a `useAppIcon()` hook and a ready-made `<AppIconPicker />`.
- Android timing you can choose: `apply: "background"` (default), `"nextLaunch"` or `"now"`. A queued change is saved to disk, so it survives the app process being killed.
- Typed errors: `setAppIcon` rejects with an `IconError` that has a `code` (`UNKNOWN_ICON`, `NOT_SUPPORTED`, `APP_NOT_ACTIVE`, and so on). An unknown icon name is rejected on both platforms.
- iOS 26 Liquid Glass `.icon` files as alternates, and `getAvailableIcons()` to list the icons built into the app. <!-- VERIFY: option name (ios.icon) -->
- Per-icon Android `label`, icon schedules, a web favicon switcher, a Jest mock and a `doctor` command that checks your config.

Things that differ: `supportsAlternateIcons` is the function `isSupported()` here, and our minimum is Expo SDK 53 (theirs is SDK 51).

## 1. Config mapping

Their plugin takes an **array** of icons, each with a `name`. Ours takes an **object**, and the icon name is the key.

| `expo-alternate-app-icons` | `@howincodes/expo-dynamic-app-icon` 4.0 |
| --- | --- |
| Plugin string `"expo-alternate-app-icons"` | `"@howincodes/expo-dynamic-app-icon"` |
| Options: array of `{ name, ios, android }` | Options: `{ icons: { "<name>": { ios, android } } }`. <!-- VERIFY: option name (icons wrapper; a plain map of icons also works) --> |
| `name: "IconA"` (turned into PascalCase for you) | The key, used exactly as you write it: `"IconA"`. Letters, digits and `_` only. |
| `ios: "./a.png"` | `ios: "./a.png"` (same) |
| `ios: { light, dark, tinted }` (all three required) | `ios: { light, dark?, tinted? }` (only `light` is required) |
| `android: { foregroundImage, backgroundColor }` | `android: { foregroundImage, backgroundColor }` (same) |
| `android.backgroundImage`, `android.monochromeImage` (from Expo's `adaptiveIcon` type) | `android.backgroundImage`, `android.monochromeImage` <!-- VERIFY: option name (android.backgroundImage, android.monochromeImage) --> |
| Array of plain paths, such as `["./a.png", "./b.png"]` (name from file name) | Not supported. Write one object entry per icon. |
| (none) | `android.label`, `ios.icon` (Liquid Glass), `ios.allowSilent`, `android.retiredIcons`, `typesFile` <!-- VERIFY: option name (android.label, ios.icon, ios.allowSilent, android.retiredIcons, typesFile) --> |

Before:

```json
["expo-alternate-app-icons", [
  { "name": "IconA",
    "ios": { "light": "./a.png", "dark": "./a-dark.png", "tinted": "./a-tinted.png" },
    "android": { "foregroundImage": "./a-fg.png", "backgroundColor": "#001413" } },
  { "name": "IconB", "ios": "./b.png",
    "android": { "foregroundImage": "./b-fg.png", "backgroundColor": "#001413" } }
]]
```

After:

```json
["@howincodes/expo-dynamic-app-icon", { "icons": {
  "IconA": {
    "ios": { "light": "./a.png", "dark": "./a-dark.png", "tinted": "./a-tinted.png" },
    "android": { "foregroundImage": "./a-fg.png", "backgroundColor": "#001413" } },
  "IconB": {
    "ios": "./b.png",
    "android": { "foregroundImage": "./b-fg.png", "backgroundColor": "#001413" } }
} }]
```

Keep the PascalCase names (`IconA`, not `icon-a`). Hyphens and spaces are not allowed in our names, and the exact spelling decides the Android alias name (see below).

## 2. API mapping

| `expo-alternate-app-icons` | `@howincodes/expo-dynamic-app-icon` 4.0 |
| --- | --- |
| `import { supportsAlternateIcons }` (boolean) | `isSupported()` (a function, synchronous) |
| `setAlternateAppIcon(name \| null): Promise<string \| null>` | `setAppIcon(name \| null, options?): Promise<AppIconName>`. Resolves `"DEFAULT"` for the primary icon, not `null`. |
| `getAppIconName(): string \| null` (synchronous) | `await getAppIcon()`: asynchronous, returns `"DEFAULT"` for the primary icon, not `null`. |
| `resetAppIcon(): Promise<void>` | `setAppIcon(null)` |
| `AlternateAppIcons` type | `IconName` (a union of your keys after prebuild) |
| Throws a plain `Error` | Rejects with `IconError`; check `error.code` or `isIconError(error, "UNKNOWN_ICON")` |
| (none) | `getAvailableIcons()`, `getIconState()`, `addIconChangeListener()`, `useAppIcon()`, `<AppIconPicker />`, `useIconSchedule()` |

Before:

```ts
import { setAlternateAppIcon, getAppIconName, supportsAlternateIcons } from "expo-alternate-app-icons";

if (supportsAlternateIcons) {
  await setAlternateAppIcon("IconA");
}
const current = getAppIconName(); // "IconA" or null
```

After:

```ts
import { setAppIcon, getAppIcon, isSupported } from "@howincodes/expo-dynamic-app-icon";

if (isSupported()) {
  try {
    await setAppIcon("IconA");
  } catch (error) {
    // error.code: UNKNOWN_ICON, NOT_SUPPORTED, APP_NOT_ACTIVE, ...
  }
}
const name = await getAppIcon(); // "IconA" or "DEFAULT"
const current = name === "DEFAULT" ? null : name; // only if you need the old null
```

When the change happens on Android: `expo-alternate-app-icons` switches at once. Ours waits until the user leaves the app by default. To keep the old behaviour, pass `{ apply: "now" }`. Some launchers close the app or briefly show both icons when the switch happens in the foreground, which is why we default to `"background"`.

## 3. Steps

1. Make sure the app is on Expo SDK 53 or newer.
2. Remove the old package: `npm uninstall expo-alternate-app-icons` (or `yarn remove`, `pnpm remove`, `bun remove`).
3. Install ours: `npx expo install @howincodes/expo-dynamic-app-icon`
4. In `app.json` / `app.config.*`, replace the `expo-alternate-app-icons` plugin entry using the table above.
5. Change the imports and calls using the API table. Wrap `setAppIcon` in `try`/`catch`.
6. Check the setup: `npx expo-dynamic-app-icon doctor`
7. Regenerate the native projects: `npx expo prebuild --clean`, then build again (`npx expo run:ios`, `npx expo run:android` or an EAS build). A JavaScript reload is not enough.
8. Commit the generated `expo-dynamic-app-icon-env.d.ts` (the typed icon names) and make sure your `tsconfig.json` includes it. <!-- VERIFY: option name (typesFile default expo-dynamic-app-icon-env.d.ts) -->

## 4. Android alias names

Android remembers which launcher entry is enabled by its component name. If the name changes during an update, a user who had chosen an alternate icon can lose it, and in the worst case be left with no enabled launcher entry.

The two packages name their aliases the same way:

| | Primary icon | Alternate icon |
| --- | --- | --- |
| `expo-alternate-app-icons` | `.MainActivityDefault` | `.MainActivity<PascalCase name>` |
| `@howincodes/expo-dynamic-app-icon` 4.0 | `<package>.MainActivityDefault` | `<package>.MainActivity<key>` |

So if each key is spelled exactly like the PascalCase name your old config produced (`IconA` stays `IconA`, `icon-a` becomes `IconA`), the alias names are the same, and users keep their selected icon with no reset.

If you do have to rename an icon:

- List the old name in `android.retiredIcons`, so users who had it selected keep a launcher entry. The app moves them to the primary icon on the next launch. <!-- VERIFY: option name (android.retiredIcons) -->
- Otherwise those users may lose the icon until they reinstall.

Both packages leave `MainActivity` enabled, so deep links and notification taps keep working through the switch.

## 5. Gotchas

- **`getAppIcon()` is asynchronous and never returns `null`.** Search your code for `getAppIconName()` and for `=== null` checks on the result.
- **Names are stricter.** A name must start with a letter and contain only letters, digits and `_`. Two names that differ only by case are rejected, and `Default` (any case) is reserved. `expo-alternate-app-icons` also rejects `Default`.
- **Plain-path arrays are gone.** Each icon needs an entry with a key.
- **Do not use bare `expo prebuild` without `--clean`** if you keep `android/` and `ios/` in git. Old alias entries from the previous package can stay in the manifest. If you cannot clean, remove the old `.MainActivity<Name>` aliases and old alternate icon sets from `Images.xcassets` by hand.
- **Expo Go.** The native module is missing there. Calls do nothing, log one warning, and `isSupported()` returns `false`. Use a development build.
- **iOS system alert.** Both packages use Apple's public API, so iOS shows its alert on every change. Ours has an optional private-API path (`ios.allowSilent`). It is off by default, not reliable on iOS 26.1 and later, and can be rejected in App Review, so read the README before turning it on. <!-- VERIFY: option name (ios.allowSilent) -->
- **Icon changes need a native build.** Neither package can add icons with an over-the-air update.
