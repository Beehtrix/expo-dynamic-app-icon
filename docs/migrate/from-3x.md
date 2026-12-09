# Upgrade from 3.x to 4.0

This guide is for apps that use `@howincodes/expo-dynamic-app-icon` 3.x and want to move to 4.0. The short version: run `npx expo prebuild --clean`, wrap `setAppIcon` in `try`/`catch`, and check that your icon names are valid. Everything else is optional. The [changelog](../../CHANGELOG.md) has the full list of changes.

## What changes

| Area | 3.x | 4.0 |
| --- | --- | --- |
| `setAppIcon` result | Resolves the icon name, or `false` on failure (the reason goes to `console.warn`) | Resolves the selected icon (`"DEFAULT"` for the primary icon) or **rejects** with an `IconError` |
| Second argument | `setAppIcon(name, isInBackground)` | `setAppIcon(name, { apply })`. The boolean still works, with a one-time deprecation warning. |
| Android timing | A 5-second timer after `onPause`, kept in memory | `apply: "background"` (default), `"nextLaunch"` or `"now"`. A queued change is saved to disk. |
| Android launcher | `MainActivity` is the launcher, and is **disabled** while an alternate icon is active | `MainActivity` is never disabled. The launcher entry is a `<package>.MainActivityDefault` alias. |
| Icon names | Almost anything was accepted | Letters, digits and `_`, starting with a letter. Checked at prebuild. |
| Icons for one platform | An icon with only `ios` could break the Android build | Works. `setAppIcon` rejects with `UNKNOWN_ICON` on the platform that does not have the icon. |
| iOS alert-free change | The private API was always compiled in and tried by default | Compiled in only with a plugin option (`ios.allowSilent`). Off by default. |
| Typed names | Written into `node_modules` | Written to `expo-dynamic-app-icon-env.d.ts` in your project |
| Plugin options | A map of icons | A map of icons still works. The new form is `{ icons, ios?, android?, typesFile? }`. |
| Expo Go | Threw because the native module is missing | No-op with one warning. `isSupported()` returns `false`. |

## 1. Errors: reject instead of `false`

Before:

```ts
const result = await setAppIcon("sunset");
if (result === false) {
  showError();
}
```

After:

```ts
import { setAppIcon, isIconError } from "@howincodes/expo-dynamic-app-icon";

try {
  await setAppIcon("sunset");
} catch (error) {
  if (isIconError(error, "UNKNOWN_ICON")) {
    // the name is not an icon on this platform
  } else if (isIconError(error)) {
    console.warn(error.code, error.message);
  }
}
```

An unhandled rejection will show up in your logs, so search for every `setAppIcon` call. The codes are `UNKNOWN_ICON`, `NOT_SUPPORTED`, `NOT_CONFIGURED`, `INVALID_ARGUMENT`, `APP_NOT_ACTIVE`, `ICON_CHANGE_IN_PROGRESS`, `IOS_FAILED`, `ANDROID_FAILED` and `WEB_FAILED`. <!-- VERIFY: ICON_CHANGE_IN_PROGRESS is in the final IconErrorCode list -->

Two cases that used to look like success or like `false` now have a code:

- Android with a name that has no Android icon: `UNKNOWN_ICON` (3.x reported success and did nothing).
- iOS while the app is not active: `APP_NOT_ACTIVE`.

`useAppIcon().setIcon` never rejects: it resolves `true` or `false` and fills `error`.

## 2. Apply modes replace `isInBackground`

3.x: `setAppIcon(name, isInBackground = true)`. On iOS the boolean chose the alert-free private API; on Android it set the delay (5 seconds after the app paused, or none).

4.0: `setAppIcon(name, { apply })`. `apply` is for Android only; iOS always changes the icon at once.

| 3.x call | 4.0 call | Notes |
| --- | --- | --- |
| `setAppIcon(name)` or `setAppIcon(name, true)` | `setAppIcon(name)` | Android: applied once the app has had no visible screen for 1.5 seconds. iOS: public API, unless you turned on `ios.allowSilent`. |
| `setAppIcon(name, false)` | `setAppIcon(name)` | Same Android timing as above. On iOS, `false` is the public API only, which is now the default. |
| (none) | `setAppIcon(name, { apply: "nextLaunch" })` | The new icon is enabled at the next cold start; the old one is removed when the user next leaves the app. |
| (none) | `setAppIcon(name, { apply: "now" })` | Immediate. Some launchers close the app or briefly show both icons. |

The old boolean still compiles and still works for the iOS choice, but it no longer changes Android timing. It logs one deprecation warning.

New to show the user: `getIconState()` returns `{ current, pending, pendingApply, selected }`, so you can tick the chosen icon in your UI before Android applies it. See [picker.md](../picker.md) for `useAppIcon()` and `<AppIconPicker />`.

## 3. Icon names are checked at prebuild

Names must match `/^[A-Za-z][A-Za-z0-9_]*$/`. Prebuild stops with a message if a name:

- has a hyphen, space, dot or other character (`dark-mode`),
- starts with a digit (`2024`),
- differs from another name only by case (`Dark` and `dark`),
- is `default` in any case (`getAppIcon()` returns `"DEFAULT"` for the primary icon).

The array form of the plugin options is rejected too. It never produced a working icon.

Run `npx expo-dynamic-app-icon doctor` to see all problems at once.

## 4. Android: alias names and the launcher

In 3.x each alternate icon is an alias named `<package>.MainActivity<key>`. 4.0 keeps exactly those names, so users who picked an icon keep it. What changes:

- The launcher entry for the primary icon moves from `MainActivity` to a new alias, `<package>.MainActivityDefault`. `MainActivity` stays enabled and keeps your deep links.
- **Automatic repair.** On the first launch after the update, 4.0 re-enables `MainActivity` before the first screen if 3.x disabled it. If the old setup left two enabled launcher entries, the extra one is removed the next time the user leaves the app, never while it is in the foreground. Users keep the icon they chose. <!-- VERIFY: launcher repair wording -->
- Notification libraries that open `MainActivity` directly (Notifee `launchActivity: "default"`) work now. The `NotificationLauncherActivity` trampoline from 3.x is still included, so you can leave your code as it is.

### The rename hazard

Android remembers which alias is enabled **by name**. If you rename or remove an icon (because the new name rules force it, or because you want to), a user who had the old icon selected can end up with no enabled launcher entry and no icon on their home screen.

To avoid that, keep valid names unchanged. For a name that must change, list the old name in `android.retiredIcons`:

```json
["@howincodes/expo-dynamic-app-icon", {
  "icons": { "dark_mode": { "ios": "./dark.png", "android": "./dark.png" } },
  "android": { "retiredIcons": ["dark-mode"] }
}]
```
<!-- VERIFY: option name (icons wrapper, android.retiredIcons) -->

The plugin then keeps a launcher entry for the old name. On the next launch the app moves those users to the primary icon, and the old entry is removed when they next leave the app. Do this for every old name that users might still have selected, and keep it in the config for several app versions.

## 5. Icons for one platform

An icon can have only an `ios` entry or only an `android` entry. In 3.x an icon without an `android` entry could get an alias that points at a missing image, which broke the Android build, and an icon without `ios` was listed as an iOS alternate icon. 4.0 fixes both. Use `getAvailableIcons()` to see which icons exist on the current platform; `<AppIconPicker />` already hides the others.

## 6. Other changes

- **Android resource names.** Single-image icons are written as `ic_launcher_dynamic_<name>.png`, and adaptive layers move into the `mipmap-*` folders. If your own native code refers to the old file names, update it. `prebuild --clean` removes the old files.
- **Typed names.** Commit the generated `expo-dynamic-app-icon-env.d.ts` and keep it in your `tsconfig.json` includes (the Expo template's `**/*.ts` covers it). <!-- VERIFY: option name (typesFile default expo-dynamic-app-icon-env.d.ts) -->
- **iOS tinted variants** keep their transparency instead of being flattened onto white. Check that your tinted images look right on a transparent background.
- **iOS private API.** If you rely on the alert-free change, set `ios.allowSilent: true` and read the README first: it is private API, app review can reject it, and users report it does not work on iOS 26.1 and later. <!-- VERIFY: option name (ios.allowSilent) -->
- **New options** you can use now: `ios.icon` (Liquid Glass `.icon`), `android.monochromeImage`, `android.backgroundImage` and `android.label`. <!-- VERIFY: option name (ios.icon, android.monochromeImage, android.backgroundImage, android.label) -->

## Steps

1. `npx expo install @howincodes/expo-dynamic-app-icon@^4` (this replaces 3.x; nothing to uninstall).
2. Run `npx expo-dynamic-app-icon doctor` and fix every error. Rename invalid icon names, and add `android.retiredIcons` for old names that users may still have.
3. Wrap every `setAppIcon` call in `try`/`catch`. Replace `setAppIcon(name, bool)` with the options form.
4. `npx expo prebuild --clean`, then build again (`npx expo run:ios`, `npx expo run:android` or an EAS build). A JavaScript reload is not enough.
5. Commit `expo-dynamic-app-icon-env.d.ts`.
6. Test on Android: start from a build of your old version with an alternate icon selected, install the new build over it, and check that the icon is still the one you picked and that the app opens from the launcher and from a notification.
