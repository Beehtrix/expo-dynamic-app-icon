<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/farisbasha/expo-dynamic-app-icon/main/.github/assets/hero-dark.svg">
  <img src="https://raw.githubusercontent.com/farisbasha/expo-dynamic-app-icon/main/.github/assets/hero-light.svg" alt="@howincodes/expo-dynamic-app-icon: switch your app icon at runtime, on iOS and Android. A phone home screen shows an app whose icon has just switched to its dark look; its default look waits above it, its tinted and clear looks below." width="100%">
</picture>

<h1 align="center">expo-dynamic-app-icon</h1>

<p align="center"><strong>Let users pick your app's icon at runtime. One config plugin, iOS and Android.</strong></p>

<p align="center">
  <a href="https://www.npmjs.com/package/@howincodes/expo-dynamic-app-icon"><img alt="npm" src="https://img.shields.io/npm/v/@howincodes/expo-dynamic-app-icon?color=9A5700"></a>
  <a href="https://github.com/farisbasha/expo-dynamic-app-icon/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/farisbasha/expo-dynamic-app-icon/actions/workflows/ci.yml/badge.svg"></a>
  <a href="./LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-141B2D"></a>
</p>

## Why

Alternate app icons need native setup on both platforms: asset catalogs and build settings on iOS, `activity-alias` entries and launcher resources on Android. This package generates all of it from a few lines in `app.json` during `npx expo prebuild`, and gives you two functions to read and switch the icon.

## Features

- **One config, both platforms**: point each icon at a 1024×1024 PNG; the plugin generates every native file.
- **iOS 18 dark and tinted variants** for each alternate icon.
- **Android adaptive icons** from a foreground image and a background colour, or a single legacy image.
- **Single-platform icons**: an icon can have only an `ios` or only an `android` entry.
- **Typed icon names**: `IconName` becomes a union of your configured names after prebuild.
- **Checked at prebuild**: invalid names, case clashes and missing images stop the build with a clear message.
- **Keeps deep links and the app label** on Android: aliases copy `MainActivity`'s intent filters and label.
- **Notification taps keep working** on Android with a built-in trampoline activity ([details](#android-notification-taps)).
- **Leaves extension targets alone**: widgets and notification extensions are not touched.

## Quick start

**1. Install**

```sh
npx expo install @howincodes/expo-dynamic-app-icon
```

**2. Add your icons to `app.json`**

```json
{
  "expo": {
    "plugins": [
      [
        "@howincodes/expo-dynamic-app-icon",
        {
          "sunset": {
            "ios": "./assets/icons/sunset.png",
            "android": {
              "foregroundImage": "./assets/icons/sunset-foreground.png",
              "backgroundColor": "#FF7A45"
            }
          },
          "midnight": {
            "ios": {
              "light": "./assets/icons/midnight.png",
              "dark": "./assets/icons/midnight-dark.png",
              "tinted": "./assets/icons/midnight-tinted.png"
            },
            "android": "./assets/icons/midnight-legacy.png"
          }
        }
      ]
    ]
  }
}
```

**3. Rebuild and switch**

```sh
npx expo prebuild --clean
npx expo run:ios   # or: npx expo run:android
```

```ts
import { setAppIcon, getAppIcon } from "@howincodes/expo-dynamic-app-icon";

await setAppIcon("sunset"); // switch to an alternate icon
await setAppIcon(null);     // back to the primary icon
await getAppIcon();         // "sunset" or "DEFAULT"
```

The package contains native code, so it does not run in Expo Go. Use a [development build](https://docs.expo.dev/develop/development-builds/introduction/).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/farisbasha/expo-dynamic-app-icon/main/.github/assets/how-it-works-dark.svg">
  <img src="https://raw.githubusercontent.com/farisbasha/expo-dynamic-app-icon/main/.github/assets/how-it-works-light.svg" alt="How it works: you call setAppIcon('dark'). On iOS the icon changes right away and iOS shows its own system alert; a silent change is an opt-in at build time. On Android the change is saved as pending, applied when the user leaves the app, and then the launcher shows the new icon. The default apply mode is 'background'; 'nextLaunch' and 'now' are also available." width="640">
</picture>

## Configuration

Each key is an icon name; each value has an `ios` entry, an `android` entry, or both.

| Field | Type | Notes |
| --- | --- | --- |
| `ios` | `string` | Path to a 1024×1024 PNG. Flattened onto white (iOS icons cannot be transparent). |
| `ios` | `{ light, dark?, tinted? }` | iOS 18 appearance variants. `dark` keeps its transparency. |
| `android` | `string` | Legacy icon from one image, generated for every mipmap density, plus a round version. |
| `android` | `{ foregroundImage, backgroundColor }` | Adaptive icon. `backgroundColor` is a hex colour: `#RGB`, `#RGBA`, `#RRGGBB` or `#AARRGGBB`. |

**Icon names** must start with a letter and contain only letters, digits and underscores (`sunset`, `dark_mode`, `Icon2`). Names that differ only by case (`Dark` and `dark`) are rejected, and `default` is reserved. Paths are relative to the project root.

An icon with only an `ios` entry does not exist on Android (and the other way round). `setAppIcon` resolves `false` for it on that platform.

## API

### `setAppIcon(name, isInBackground?)`

```ts
setAppIcon(name: IconName | null, isInBackground?: boolean): Promise<IconName | "DEFAULT" | false>
```

| Parameter | Default | Description |
| --- | --- | --- |
| `name` | (required) | An icon name from your config, or `null` for the primary icon. |
| `isInBackground` | `true` | iOS: try to change the icon without the system alert ([see below](#ios-the-system-alert)). Android: wait 5 seconds after the app is paused before switching. |

Resolves with the icon name (or `"DEFAULT"` for `null`) on success, and with `false` on failure. The reason for a failure is logged with `console.warn`.

### `getAppIcon()`

```ts
getAppIcon(): Promise<IconName | "DEFAULT">
```

Returns the icon that is active right now, or `"DEFAULT"` for the primary icon. On Android this is the icon the launcher shows, so right after `setAppIcon` it still returns the old icon until the switch happens.

### `IconName`

A string union of your configured icon names, generated at prebuild. If generation is not possible (for example under Yarn Plug'n'Play) it falls back to `string` and prebuild prints a warning.

## Platform behaviour

| | iOS | Android |
| --- | --- | --- |
| When the icon changes | Immediately, while the app is open | When the app goes to the background (after 5 s by default, or at once with `isInBackground: false`) |
| What `setAppIcon` resolves with | The result of the change | Whether the change was queued |
| System alert | Shown by iOS for the public API; see below | None |
| How it works | `UIApplication.setAlternateIconName` | Enables an `activity-alias` for the icon and disables the others |
| Unknown name | Resolves `false` | Resolves `false` |

### iOS: the system alert

Apple's public API always shows an alert telling the user the icon changed. With `isInBackground: true` (the default) the package first tries a private UIKit method that has skipped the alert on some iOS versions. Treat this as best effort:

- Users report the alert still appears on recent iOS 26 releases.
- The method is private API. Apple can reject apps that use private API in review.
- If UIKit does not provide the method, the public API is used and the alert is shown.

Pass `isInBackground: false` to always use the public API.

### Android: what to expect

- The icon switches by changing which launcher entry is enabled. Some launchers move or remove the home-screen shortcut, or close the app's task, when that happens. This is why the switch waits until the app is in the background.
- A pause also happens for permission dialogs, the camera, share sheets or browser sign-in. The 5-second delay avoids switching during those; with `isInBackground: false` the switch can happen in the middle of such a flow.
- The pending change is kept in memory. If the app process is killed before it is applied, the change is lost.
- A rotation or other configuration change does not apply the pending change.

### Android: notification taps

While an alternate icon is active, `MainActivity` is disabled and the launcher entry is an alias. Libraries that open the app through an explicit activity class (such as Notifee's `launchActivity`) then cannot open it. The package ships an always-enabled activity that forwards to whichever icon is active:

```ts
await notifee.displayNotification({
  title: "Hello",
  android: {
    channelId: "default",
    pressAction: {
      id: "default",
      launchActivity: "expo.modules.dynamicappicon.NotificationLauncherActivity",
    },
  },
});
```

Extras and data are forwarded. The activity is merged into your manifest automatically and never appears in the launcher.

## Comparison

How the Expo packages for alternate icons differ today (December 2026, from each project's source and issue tracker):

| | This package | expo-alternate-app-icons | @mozzius/expo-dynamic-app-icon |
| --- | --- | --- | --- |
| iOS 18 dark / tinted variants | Yes | Yes | No |
| Android adaptive icons | Yes | Yes | No |
| Android monochrome (themed) layer | Not yet | Yes | No |
| Deep-link intent filters copied to aliases | Yes | Yes | No |
| App label kept on aliases | Yes | No | No |
| Explicit-activity notification taps | Yes, through the trampoline | Yes, `MainActivity` stays enabled | No |
| `MainActivity` stays enabled | Not yet | Yes | No |
| Tests and CI | Yes | No | No |

## FAQ

**Do I need `expo prebuild`?** Yes. The icons are native assets, so they are generated at prebuild and need a new native build. Changing the icon list needs another prebuild.

**Can I add icons with an over-the-air update?** No. OTA updates only change JavaScript and assets, not native resources.

**Which Expo versions are supported?** The package requires Expo SDK 53 or newer. The example app in this repository uses SDK 53.

**Why does prebuild stop with an icon name error?** Icon names become part of Android component and resource names and iOS asset names. Rename the icon to letters, digits and underscores, starting with a letter.

**Does it work on web?** No. On web, `setAppIcon` resolves `false` and `getAppIcon` resolves `"DEFAULT"`, with a warning.

**`expo-doctor` asks me to install `expo-modules-core`.** It is provided by `expo` and is declared as an optional peer dependency. Update to the latest version of this package; if you added `expo-modules-core` to your own `package.json`, you can remove it.

## Contributing

```sh
npm ci
npm run lint && npm run typecheck && npm test
npm run build && npm run build:plugin
```

Bug reports and pull requests are welcome at [github.com/farisbasha/expo-dynamic-app-icon](https://github.com/farisbasha/expo-dynamic-app-icon/issues). See the [changelog](./CHANGELOG.md) for release notes.

## License

MIT. Maintained by [Faris Basha T M](https://github.com/farisbasha) and [HowinCloud](https://howincloud.com/).

Originally based on expo-dynamic-app-icon by Junseo Oh (outsung), MIT licensed.
