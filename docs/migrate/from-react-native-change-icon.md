# Migrate from `react-native-change-icon`

This guide is for apps that use [`react-native-change-icon`](https://github.com/skb1129/react-native-change-icon) (5.x). That package has no config plugin: you export the icons by hand, edit `Info.plist`, add `activity-alias` entries to `AndroidManifest.xml`, and call three functions. `@howincodes/expo-dynamic-app-icon` replaces all of the manual setup with a config plugin that writes the same native files for you.

## Requirements

Our config plugin runs at `npx expo prebuild`, so the app needs Expo's tooling:

- **Expo app (managed or with prebuild):** you are ready.
- **Bare React Native app:** first add Expo modules (`npx install-expo-modules@latest`) and let `expo prebuild` generate `ios/` and `android/` (continuous native generation). If you want to keep hand-edited native folders, this package is not a fit, because it relies on the plugin to create the aliases and the asset catalogs. Expo SDK 53 or newer is required.

## Why switch

- No manual native setup: no `appicon.co` export, no `Contents.json` edits, no manifest edits, no `Info.plist` edits. One 1024×1024 PNG per icon is enough.
- iOS 18 dark and tinted variants and Android adaptive icons are generated from your config. <!-- VERIFY: option name (android.monochromeImage for the themed layer) -->
- On Android, the change is applied when the user leaves the app and is saved to disk, and `MainActivity` is never disabled. The old package's own issue tracker lists the process shutting down after a change and notification taps that do not open the app. Neither applies here.
- Notifee-style notification taps work without per-alias Java classes.
- The promise rejects with a typed `IconError` that has a `code`, instead of string messages like `ANDROID:ICON_INVALID`.
- Built as an Expo module, with typed icon names, a `useAppIcon()` hook, a ready-made `<AppIconPicker />`, state and events, a Jest mock and a `doctor` command.

## 1. Setup mapping: manual steps to config

| `react-native-change-icon` (by hand) | `@howincodes/expo-dynamic-app-icon` 4.0 |
| --- | --- |
| Export icons with appicon.co, rename folders, edit `Contents.json` | One PNG per platform in the config. The plugin writes every size. |
| iOS: `<Name>.appiconset` folders in `Images.xcassets` | `ios: "./icon.png"` or `ios: { light, dark?, tinted? }` |
| iOS: `CFBundleIcons` and `CFBundleIcons~ipad` in `Info.plist` | Written for you (asset catalog and build settings; iPad included) |
| iOS: "Include all app icon assets" checkbox in Xcode | Written for you |
| Android: `mipmap-*` folders in `res/` | `android: "./icon.png"` (legacy icon plus round) or `android: { foregroundImage, backgroundColor }` (adaptive) |
| Android: one `<activity-alias android:name=".MainActivity<Name>">` per icon | Written for you: `<package>.MainActivity<key>` |
| Android: `.MainActivityDefault` alias with `enabled="true"`, `LAUNCHER` removed from `MainActivity` | Written for you |
| Android: `MainActivity<KEY>.java` classes for notification libraries | Not needed. Delete them. |
| (none) | `android.monochromeImage`, `android.backgroundImage`, `android.label`, `ios.icon` (Liquid Glass), `ios.allowSilent`, `android.retiredIcons`, `typesFile` <!-- VERIFY: option name (android.monochromeImage, android.backgroundImage, android.label, ios.icon, ios.allowSilent, android.retiredIcons, typesFile) --> |

The icon name you used in your manifest (`.MainActivityLight` means `Light`) and in `CFBundleAlternateIcons` becomes the key:

```json
["@howincodes/expo-dynamic-app-icon", { "icons": {
  "Light": { "ios": "./assets/light.png", "android": "./assets/light.png" },
  "Dark":  {
    "ios": { "light": "./assets/dark.png", "dark": "./assets/dark-dark.png" },
    "android": { "foregroundImage": "./assets/dark-fg.png", "backgroundColor": "#101010" }
  }
} }]
```
<!-- VERIFY: option name (icons wrapper; a plain map of icons also works) -->

Keep the same names, spelled the same way (see the Android alias section).

## 2. API mapping

| `react-native-change-icon` | `@howincodes/expo-dynamic-app-icon` 4.0 |
| --- | --- |
| `changeIcon(name?: string): Promise<string>` | `setAppIcon(name \| null, options?): Promise<AppIconName>` |
| `resetIcon()` | `setAppIcon(null)` |
| `getIcon(): Promise<string>` (returns `"Default"` for the primary icon) | `getAppIcon(): Promise<AppIconName>`. Returns `"DEFAULT"`, in capitals. |
| Rejects with strings such as `ANDROID:ICON_INVALID`, `ANDROID:ICON_ALREADY_USED`, `IOS:NOT_SUPPORTED`, `ANDROID:ACTIVITY_NOT_FOUND` | Rejects with `IconError`: `UNKNOWN_ICON`, `NOT_SUPPORTED`, `NOT_CONFIGURED`, `INVALID_ARGUMENT`, `APP_NOT_ACTIVE`, `IOS_FAILED`, `ANDROID_FAILED` |
| (none) | `getIconState()`, `getAvailableIcons()`, `isSupported()`, `addIconChangeListener()`, `useAppIcon()`, `<AppIconPicker />`, `useIconSchedule()` |

Before:

```ts
import { changeIcon, getIcon, resetIcon } from "react-native-change-icon";

await changeIcon("Dark");
await resetIcon();
if ((await getIcon()) === "Default") { /* ... */ }
```

After:

```ts
import { setAppIcon, getAppIcon } from "@howincodes/expo-dynamic-app-icon";

try {
  await setAppIcon("Dark");
  await setAppIcon(null);
} catch (error) {
  // an IconError: check error.code
}
if ((await getAppIcon()) === "DEFAULT") { /* ... */ }
```

Search your code for the string `"Default"`: it is `"DEFAULT"` now. Also check any code that matched on the old error strings.

## 3. Steps

1. Note your current icon names (the `.MainActivity<Name>` aliases and the `CFBundleAlternateIcons` keys).
2. Remove the old package: `npm uninstall react-native-change-icon`
3. **Delete the manual native setup.** If you let `prebuild --clean` regenerate the native folders, this happens by itself. If `ios/` and `android/` are committed and you run a plain prebuild, remove these by hand first:
   - iOS: the `CFBundleIcons` and `CFBundleIcons~ipad` entries in `Info.plist`, and the `<Name>.appiconset` folders you added to `Images.xcassets`.
   - Android: your `<activity-alias>` entries, the `ic_launcher_<type>.png` files you added under `res/mipmap-*`, the `.MainActivityDefault` alias, and the `MainActivity<KEY>.java` files. Put the `LAUNCHER` intent filter back on `MainActivity` (the plugin moves it to its own default alias).
4. Install ours: `npx expo install @howincodes/expo-dynamic-app-icon`
5. Add the plugin to `app.json` / `app.config.*` with one key per icon (section 1).
6. Replace the imports and calls (section 2). Wrap `setAppIcon` in `try`/`catch`.
7. Check the setup: `npx expo-dynamic-app-icon doctor`
8. Run `npx expo prebuild --clean`, then build again (`npx expo run:ios`, `npx expo run:android` or an EAS build).
9. Commit the generated `expo-dynamic-app-icon-env.d.ts` (the typed icon names) and make sure your `tsconfig.json` includes it. <!-- VERIFY: option name (typesFile default expo-dynamic-app-icon-env.d.ts) -->

## 4. Android alias names

Android remembers which launcher entry is enabled by its component name. `react-native-change-icon` tells you to name aliases `.MainActivity<Name>` and a default alias `.MainActivityDefault`. This package uses the pattern `<package>.MainActivity<key>` and `<package>.MainActivityDefault`, so if your keys are spelled exactly like your old `<Name>` values, the alias names are identical and users keep their selected icon.

If a name has to change (for example the old name had a hyphen, which is not allowed, or two names differed only by case), list the old name in `android.retiredIcons`. Users who had it selected then keep a launcher entry, and the app moves them to the primary icon on the next launch. <!-- VERIFY: option name (android.retiredIcons) -->

Names must start with a letter and use only letters, digits and `_`. `Default` (any case) is reserved, because `getAppIcon()` returns `"DEFAULT"` for the primary icon.

## 5. Gotchas

- **The first launch after the update.** Some installs have `MainActivity` disabled or a second enabled launcher entry from the old setup. 4.0 re-enables `MainActivity` before the first screen and removes a duplicate entry the next time the user leaves the app. <!-- VERIFY: launcher repair also covers state left by react-native-change-icon, not only by 3.x -->
- **Android timing.** By default the change is applied when the user leaves the app. `react-native-change-icon` enabled the new alias at once and disabled the old one on the next pause. For an immediate change use `{ apply: "now" }` (some launchers then close the app or briefly show both icons).
- **No "already used" error.** The old package rejected when you picked the icon that was already active (`ICON_ALREADY_USED`). Do not rely on that: compare with `getIconState().selected` first if you need the check. <!-- VERIFY: setAppIcon behaviour when the icon is already selected -->
- **iOS alert.** iOS shows its own alert when the icon changes, as before. Ours has an optional private-API path (`ios.allowSilent`), off by default, not reliable on iOS 26.1 and later and risky in App Review. <!-- VERIFY: option name (ios.allowSilent) -->
- **Expo Go.** The native module is missing there. Calls do nothing, log one warning, and `isSupported()` returns `false`. Use a development build.
- **Icon changes need a native build.** They cannot be added with an over-the-air update.
