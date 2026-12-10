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
- **iOS 26 Liquid Glass**: use an Icon Composer `.icon` file as an alternate icon.
- **iOS 18 dark and tinted variants** for each PNG alternate icon.
- **Android adaptive and themed icons**: foreground, background colour or image, and a monochrome layer for Android 13+ themed icons.
- **`MainActivity` is never disabled** on Android, so deep links, notification taps and `expo run:android` keep working.
- **Changes survive process death**: a pending Android change is stored on disk and applied when the user leaves the app, at the next launch, or at once.
- **State and events**: read what is active and what is pending, and listen for changes.
- **Typed icon names and typed errors**: `setAppIcon("typo")` fails type checking; failures reject with an `IconError` code.
- **Web, Expo Go and Jest**: favicon switching on web, a no-op with one warning in Expo Go, and a ready-made Jest mock.
- **Checked at prebuild**, plus a CLI (`doctor`, `generate`) that checks images and makes every icon variant from one picture.
- **Ready-made UI**: a `useAppIcon()` hook, a headless `useAppIconPicker()` and a drop-in, fully customisable `<AppIconPicker />` (slots, parts, theme tokens, light and dark, screen reader support, no extra dependencies).
- **Scheduled icons**: switch to a holiday or event icon on set dates and back again, all on the device.
- **Android follows the system theme**: a light and a dark icon, switched when the user turns dark mode on or off (iOS 18+ does this per icon by itself).
- **Picker previews generated at prebuild**: a small PNG of every icon and a module that registers them, so a picker can show each icon with `getIconPreview(name)`.
- **Built for AI coding agents**: ships `AGENTS.md`, `llms.txt` and a Claude Code skill so agents set it up correctly.
- **Leaves extension targets alone**: widgets and notification extensions are not touched.

## Screens

The example app on an iPhone 16 simulator with iOS 26.4. The picker shows each icon's light or dark preview to match the system theme.

<p align="center">
  <img src="https://raw.githubusercontent.com/farisbasha/expo-dynamic-app-icon/main/.github/assets/screens/picker-light.png" alt="The example app's icon picker in light mode: eight icons in a grid, Daylight selected, with apply-mode options below." width="280">
  &nbsp;&nbsp;
  <img src="https://raw.githubusercontent.com/farisbasha/expo-dynamic-app-icon/main/.github/assets/screens/picker-dark.png" alt="The same picker in dark mode with the Holiday icon selected; every preview uses its dark variant." width="280">
</p>

<p align="center">
  <img src="https://raw.githubusercontent.com/farisbasha/expo-dynamic-app-icon/main/.github/assets/screens/home-styles.png" alt="The app's icon on the home screen after five switches: Holiday in the default style, Moon in dark, the Sun Liquid Glass icon in dark, Sun tinted, and Moon in the clear style." width="640">
  <br>
  <sub>Home screen after switching: Holiday (default) · Moon (dark) · Sun, Liquid Glass (dark) · Sun (tinted) · Moon (clear)</sub>
</p>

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
          "icons": {
            "sunset": {
              "ios": "./assets/icons/sunset.png",
              "android": {
                "foregroundImage": "./assets/icons/sunset-foreground.png",
                "backgroundColor": "#FF7A45",
                "monochromeImage": "./assets/icons/sunset-mono.png"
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
import { setAppIcon, getIconState } from "@howincodes/expo-dynamic-app-icon";

await setAppIcon("sunset"); // switch to an alternate icon
await setAppIcon(null);     // back to the primary icon
await getIconState();       // { current, pending, pendingApply, selected }
```

Prebuild also writes `expo-dynamic-app-icon-env.d.ts` to your project with your icon names. Commit it.

The package contains native code. In Expo Go every call is a no-op (with one warning) and `isSupported()` returns `false`; use a [development build](https://docs.expo.dev/develop/development-builds/introduction/) to switch icons. The CLI can make all the images for you: `npx expo-dynamic-app-icon generate ./art/sunset.png --name sunset --write` ([CLI docs](./docs/cli.md)).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/farisbasha/expo-dynamic-app-icon/main/.github/assets/how-it-works-dark.svg">
  <img src="https://raw.githubusercontent.com/farisbasha/expo-dynamic-app-icon/main/.github/assets/how-it-works-light.svg" alt="How it works: you call setAppIcon('dark'). On iOS the icon changes right away and iOS shows its own system alert; a silent change is an opt-in at build time. On Android the change is saved as pending, applied when the user leaves the app, and then the launcher shows the new icon. The default apply mode is 'background'; 'nextLaunch' and 'now' are also available." width="640">
</picture>

### Building with EAS Build

[EAS Build](https://docs.expo.dev/build/introduction/) runs `npx expo prebuild` for you when your project has no `ios/` and `android/` folders, so the plugin generates the icons on the build server and you do not need to prebuild locally. If you do commit `ios/` and `android/`, EAS Build uses them as they are: run `npx expo prebuild --clean` locally after changing the icons and commit the result.

- Commit the generated files: `expo-dynamic-app-icon-env.d.ts`, the previews module (`expo-dynamic-app-icon-previews.ts` by default) and the `.expo-dynamic-app-icon/previews/` folder. Your JavaScript imports the module, so it has to exist before prebuild runs. See [picker previews](#picker-previews).
- Adding, removing or changing an icon needs a new build. An [EAS Update](https://docs.expo.dev/eas-update/introduction/) only ships JavaScript and assets, not native resources, so it cannot add icons (see the [FAQ](#faq)).
- `.icon` (Liquid Glass) alternates need an iOS build image with Xcode 26.4 or newer.

## Configuration

The plugin options are `{ icons, ios?, android?, typesFile?, previews? }`. A plain object of icons (the 3.x form) still works.

| Option | Default | Notes |
| --- | --- | --- |
| `icons` | (required) | Each key is an icon name; each value has an `ios` entry, an `android` entry, or both. |
| `ios.allowSilent` | `false` | Compile in the private UIKit call that can change the icon without the system alert. See [the system alert](#ios-the-system-alert). |
| `android.retiredIcons` | `[]` | Names of icons you removed or renamed. Keeps users who had them on a launcher entry. See [renaming icons](#android-renaming-or-removing-icons). |
| `android.moveShortcuts` | `true` | Move dynamic and pinned shortcuts to the new launcher entry after a switch. |
| `android.followSystemTheme` | none | `{ light?, dark }`: show `dark` while the system theme is dark and `light` (default: the primary icon) otherwise. Names are icons with an `android` entry, or `"DEFAULT"` / `null` for the primary icon. The app can change or stop it at runtime. See [following the system theme](#android-following-the-system-theme). |
| `previews` | on | Render a picker preview of every icon at prebuild. `{ module?, size? }` sets the generated module's path (default `"expo-dynamic-app-icon-previews.ts"`) and the edge length in pixels (default `192`); `false` turns it off. See [picker previews](#picker-previews). |
| `typesFile` | `"expo-dynamic-app-icon-env.d.ts"` | Where to write the icon-name types, relative to the project root. `false` turns it off. |

Each icon entry:

| Field | Type | Notes |
| --- | --- | --- |
| `ios` | `string` | Path to a 1024×1024 PNG. Flattened onto white (iOS icons cannot be transparent). |
| `ios` | `{ light, dark?, tinted? }` | iOS 18 appearance variants. `dark` and `tinted` keep their transparency. |
| `ios` | `{ icon }` | An Icon Composer `.icon` folder (iOS 26 Liquid Glass). Needs Xcode 26.4 or newer; Xcode generates the flat fallbacks for older iOS. Each one adds about 1-3 MB to the app. |
| `android` | `string` | Legacy icon from one image, generated for every density, plus a round version. |
| `android` | `{ foregroundImage, backgroundColor?, backgroundImage?, monochromeImage?, label? }` | Adaptive icon. Give `backgroundColor` (`#RGB`, `#ARGB`, `#RRGGBB` or `#AARRGGBB`) or `backgroundImage`. `monochromeImage` is the themed-icon layer (Android 13+). `label` is the text under the launcher icon while this icon is active. |
| `preview` | `string` | Optional image for the generated picker preview, instead of one rendered from the icon art. Useful for `.icon` alternates when prebuild runs without Xcode 26 (for example on Linux). |

**Icon names** must start with a letter and contain only letters, digits and underscores (`sunset`, `dark_mode`, `Icon2`). Names that differ only by case (`Dark` and `dark`) are rejected, and `default` is reserved. Paths are relative to the project root.

An icon with only an `ios` entry does not exist on Android (and the other way round): `setAppIcon` rejects with `UNKNOWN_ICON` there, and `getAvailableIcons()` does not list it.

Sizes, transparency, the Android safe zone and the `doctor` rule for each image are collected per platform in [docs/icon-assets.md](./docs/icon-assets.md).

## API

### `setAppIcon(name, options?)`

```ts
setAppIcon(
  name: IconName | null,
  options?: { apply?: "background" | "nextLaunch" | "now"; keepFollowingTheme?: boolean },
): Promise<IconName | "DEFAULT">
```

Switches to `name`, or to the primary icon for `null`. Resolves with the selected icon (`"DEFAULT"` for the primary icon), or rejects with an [`IconError`](#errors).

`apply` only matters on Android. iOS and web always change the icon at once.

| `apply` | Android behaviour |
| --- | --- |
| `"background"` (default) | Applied once the app has had no visible screen for 1.5 s (the user went home or to another app). |
| `"nextLaunch"` | The new icon is enabled at the next cold start; the old one is removed when the user next leaves the app. |
| `"now"` | Applied immediately. Some launchers close the app's task or move the home-screen icon when this happens. |

The pending change is saved to disk, so it survives the process being killed. A new call replaces it; selecting the current icon cancels it.

On Android, a `setAppIcon` call turns [following the system theme](#android-following-the-system-theme) off, because the user picked an icon. Pass `keepFollowingTheme: true` to keep following: the chosen icon then stays until the next theme change.

The 3.x form `setAppIcon(name, isInBackground)` still works and logs a one-time deprecation warning. The boolean now only chooses the alert-free iOS path in builds with `ios.allowSilent`.

### `getAppIcon()`

```ts
getAppIcon(): Promise<IconName | "DEFAULT">
```

The icon the launcher shows right now. On Android this stays the old icon until a pending change is applied.

### `getIconState()`

```ts
getIconState(): Promise<{
  current: AppIconName;
  pending: AppIconName | null;
  pendingApply: ApplyMode | null;
  selected: AppIconName;
  followingTheme: { light: AppIconName; dark: AppIconName } | null;
}>
```

`selected` is `pending ?? current`: what the user chose. Use it to tick the choice in a picker. `followingTheme` is set while the Android icon follows the system theme, and always `null` on iOS and web.

### `setThemeIcons(icons)`

```ts
setThemeIcons(icons: { light?: IconName | "DEFAULT" | null; dark: IconName | "DEFAULT" | null } | null): Promise<{ light; dark } | null>
```

Android: follow the system theme with these icons (`light` defaults to the primary icon), or stop following with `null`. The setting is saved on the device and wins over the plugin's `android.followSystemTheme`. Resolves with what is followed afterwards. Unknown names reject with `UNKNOWN_ICON`, and the same icon for both themes with `INVALID_ARGUMENT`.

On iOS and web it checks the argument, does nothing else and resolves `null` (with a one-time warning on iOS): iOS 18+ switches each icon's `dark` and `tinted` variants by itself, so give the icon `{ light, dark, tinted }` images instead. How it behaves on Android: [following the system theme](#android-following-the-system-theme).

### `getIconPreview(name)` and `registerIconPreviews(map)`

```ts
getIconPreview(name: IconName | "DEFAULT" | null): ImageSourcePropType | undefined
registerIconPreviews(map: Partial<Record<IconName | "DEFAULT", ImageSourcePropType>>): void
getIconPreviews(): Partial<Record<IconName | "DEFAULT", ImageSourcePropType>>
addIconPreviewsListener(listener): { remove(): void }
```

A registry of preview images for pickers. The [generated previews module](#picker-previews) fills it; `registerIconPreviews` adds or replaces entries (they are merged). `getIconPreview(null)` is the primary icon's preview. The listener runs after every registration, for UI that rendered before the module was imported.

### `getAvailableIcons()` and `isSupported()`

```ts
getAvailableIcons(): IconName[]   // icons built into this app, for this platform
isSupported(): boolean            // false in Expo Go, on Mac Catalyst, or without the native setup
```

Both are synchronous.

### `addIconChangeListener(listener)`

```ts
const subscription = addIconChangeListener((event) => {
  // event.type: "pending" (queued, replaced or cancelled) or "applied"
  // plus current, pending, pendingApply, selected
});
subscription.remove();
```

### Errors

`setAppIcon` rejects with an `IconError`. Check `error.code`, or use `isIconError(error, "UNKNOWN_ICON")`:

| Code | Meaning |
| --- | --- |
| `UNKNOWN_ICON` | The name is not an icon on this platform. |
| `NOT_SUPPORTED` | The device or OS cannot change the icon. |
| `NOT_CONFIGURED` | The native project has no icon setup: run prebuild and rebuild. |
| `INVALID_ARGUMENT` | For example an unknown `apply` value. |
| `APP_NOT_ACTIVE` | iOS: the app was not in the foreground. |
| `ICON_CHANGE_IN_PROGRESS` | iOS: an earlier change is still finishing. Retry in a moment. |
| `IOS_FAILED`, `ANDROID_FAILED`, `WEB_FAILED` | The platform reported an error; the message has the details. |

### `IconName`

A string union of your icon names. Prebuild writes it to `expo-dynamic-app-icon-env.d.ts` (module augmentation of `DynamicAppIconRegistry`). Keep that file inside your `tsconfig.json` includes; until it exists `IconName` is `string`.

### Web

```ts
import { configureWebIcons, setAppIcon } from "@howincodes/expo-dynamic-app-icon";

configureWebIcons({
  sunset: { favicon: "/icons/sunset.png", appleTouchIcon: "/icons/sunset-180.png" },
  midnight: "/icons/midnight.png",
});
await setAppIcon("sunset"); // swaps the page's favicon and apple-touch-icon, and remembers the choice
```

`configureWebIcons` does nothing on iOS and Android.

### Jest

```js
jest.mock("@howincodes/expo-dynamic-app-icon", () => require("@howincodes/expo-dynamic-app-icon/jest"));
```

The mock is plain CommonJS, so it needs no `transformIgnorePatterns` entry. Every function is a `jest.fn`. Control it with `mockAppIconState`:

```js
import { mockAppIconState } from "@howincodes/expo-dynamic-app-icon/jest";

mockAppIconState.reset({ available: ["sunset"], platform: "android" });
// Android mode keeps changes pending until:
mockAppIconState.applyPending();
// and follows the system theme after setThemeIcons(...):
mockAppIconState.setSystemTheme("dark"); // queues the dark icon
```

`registerIconPreviews` and `getIconPreview` work in the mock too; `mockAppIconState.reset()` keeps registered previews.

## React hook, picker and schedules

### `useAppIcon()`

```tsx
const { current, pending, selected, available, supported, setIcon, reset } = useAppIcon();

<Button title="Midnight" onPress={() => setIcon("midnight")} />;
```

`selected` moves at once when you call `setIcon` and moves back if the change fails (the error is in `error`). The hook re-reads the state when the app comes back to the foreground.

### `<AppIconPicker />`

```tsx
<AppIconPicker
  icons={[
    { name: "sunset", label: "Sunset", preview: require("./assets/icons/sunset.png") },
    { name: "midnight", label: "Midnight", preview: require("./assets/icons/midnight.png") },
  ]}
  defaultIcon={{ preview: require("./assets/icon.png") }}
/>
```

A finished icon settings screen: grid, list or carousel, ring around the chosen icon, a note while an Android change waits, light and dark themes, translatable strings. Make it yours with render slots (`renderItem`, `renderPreview`, `renderLabel`, `renderBadge`, `renderPendingNote`), `previewShape`, theme tokens (colours per scheme, radii, spacing, fonts), per-part `styles` and a `ScrollComponent` such as `FlatList`. For a layout of your own, compose `AppIconPicker.Root`, `.Item`, `.Preview`, `.Ring`, `.Badge`, `.Label` and `.PendingNote`.

### `useAppIconPicker()`

```tsx
const { items, select, getGroupProps } = useAppIconPicker({
  icons: ["sunset", "gold"],
  meta: { gold: { premium: true } },
  onBeforeChange: async (name, { meta }) => !meta?.premium || (await openPaywall()),
});
```

The picker without UI: items with `selected`, `pending`, `disabled` and `meta`, `getItemProps()` for radio semantics, and `onBeforeChange` to cancel or confirm a change (paywalls, confirm dialogs). Locked icons are not a built-in feature; they are `meta` + `renderBadge` + `onBeforeChange`. Full options and recipes: [docs/picker.md](./docs/picker.md).

Icons without a `preview` use the [generated previews](#picker-previews) automatically, once the generated module is imported.

### Picker previews

Prebuild renders a small PNG of every icon (and the primary icon) into `.expo-dynamic-app-icon/previews/`, and writes `expo-dynamic-app-icon-previews.ts`, which `require`s them so Metro bundles them, and registers them. Import it once, for example at the top of `App.tsx`:

```ts
import "./expo-dynamic-app-icon-previews";
import { getIconPreview } from "@howincodes/expo-dynamic-app-icon";

<Image source={getIconPreview("sunset")} style={{ width: 60, height: 60, borderRadius: 14 }} />;
```

- **Commit** the module and the `.expo-dynamic-app-icon/previews` folder, so the import works before the first prebuild on a new machine and in CI. Prebuild only rewrites files whose source images changed.
- What a preview shows: the iOS image (flattened onto white) when there is one, otherwise the Android adaptive icon (background and foreground, cropped to the visible 72 dp) or the Android image. When the Android art differs, Android gets its own preview (`<name>.android.png`), picked with `Platform.OS`. Previews are square; round or mask them in your UI.
- Liquid Glass (`.icon`) alternates are rendered with Xcode 26's `ictool` on a Mac. Without it, the Android art is used, or the icon has no preview and prebuild warns; set the icon's `preview` image to choose one yourself.
- `npx expo-dynamic-app-icon doctor` reports missing or out-of-date previews.
- `"previews": false` turns it off. `"previews": { "module": "src/iconPreviews.ts", "size": 128 }` moves the module or changes the size.

### Scheduled icons

```ts
useIconSchedule([
  { icon: "holiday", from: "12-20", to: "12-26" }, // every year
  { icon: "launch", from: "2027-03-01", to: "2027-03-07" },
]);
```

The first matching rule wins and `"MM-DD"` ranges can cross New Year. It runs on start and whenever the app returns to the foreground, and only calls `setAppIcon` when the icon should change. On iOS every change shows the system alert. Details: [docs/schedules.md](./docs/schedules.md).

## Platform behaviour

| | iOS | Android |
| --- | --- | --- |
| When the icon changes | Immediately, while the app is open | Depends on `apply`; by default when the user leaves the app |
| What `setAppIcon` resolves with | The icon, after iOS confirms the change | The icon, once the change is saved |
| System alert | Shown by iOS; see below | None |
| How it works | `UIApplication.setAlternateIconName` | Enables the icon's `activity-alias` launcher entry and disables the others |

### iOS: the system alert

Apple's public API always shows an alert telling the user the icon changed, and the promise settles only after the user dismisses it.

Apps that need an alert-free change can set `ios.allowSilent: true`. That compiles in a private UIKit method that has skipped the alert on some iOS versions:

- Users report the alert still appears on iOS 26.1 and later.
- It is private API. App Review guideline 2.5.1 allows public APIs only, so the app can be rejected.
- If UIKit does not provide the method, the public API is used.

Without the option, the private method is not in your binary at all.

### Android: how switching works

The launcher entry is an `activity-alias` per icon (`<package>.MainActivityDefault` for the primary icon, `<package>.MainActivity<Name>` for the others), all pointing at `MainActivity`. `MainActivity` itself is never disabled and keeps your deep-link intent filters.

- Switching the enabled alias can make some launchers move or remove the home-screen icon, or close the app's task. That is why the default waits until the user has left the app.
- The 1.5 s wait starts when no screen of the app is visible. Opening the camera, a browser sign-in or another app counts as leaving; if a switch then would disturb your flow, use `apply: "nextLaunch"` around it.
- A rotation or other configuration change never applies a pending change.

**Upgrading from 3.x.** When the update installs, `MainActivity` is re-enabled if 3.x disabled it and any duplicate launcher entry is removed, without the user opening the app (a `MY_PACKAGE_REPLACED` receiver in the library manifest). Android does not send that broadcast to an app that was force-stopped; there the same repair runs on the first launch, and the duplicate is removed the next time the user leaves the app. Users keep the icon they picked.

### Android: following the system theme

With `android.followSystemTheme` in the plugin config, or `setThemeIcons({ light, dark })` at runtime, the launcher icon follows the system dark theme:

```ts
await setThemeIcons({ light: "DEFAULT", dark: "midnight" }); // follow
await setThemeIcons(null);                                    // stop
```

- **Timing:** like `apply: "background"`. A theme change while the app is open queues the matching icon (you get a `"pending"` event); it is applied once the user has left the app, never while it is on screen. Switching back before leaving cancels it.
- **While the app is closed** nothing runs: Android cannot change another app's launcher entry, and the module does not register any background job. The theme change is picked up the next time the app starts or comes back to the foreground, and applied when the user leaves it. If the process is still alive in the background, Android usually delivers the theme change to it and the icon switches about 1.5 s later; a frozen or killed process catches up at its next start.
- **Same launcher caveats as any switch:** the launcher entry is swapped, so some launchers briefly move the icon or close the app's task. The app is never killed (`DONT_KILL_APP`).
- **Precedence:** the runtime setting (on or off) wins over the plugin default and is kept across launches. `setAppIcon` turns following off unless you pass `keepFollowingTheme: true`; then the chosen icon stays until the next theme change. Stopping with `null` leaves a change that following already queued; call `setAppIcon` to choose another icon.
- The system theme is read from the system configuration, so an app that forces its own light or dark UI (`userInterfaceStyle`) still follows the system setting.
- If a later build no longer has a followed icon, following is treated as off.

iOS needs none of this: give an icon `{ light, dark, tinted }` images (or a Liquid Glass `.icon`) and iOS 18+ switches the variant with the system appearance.

### Android: renaming or removing icons

Android keeps the enabled state of each alias by name. If you remove or rename an icon that some users have selected, their launcher entry would disappear with it. List the old names in `android.retiredIcons`: the plugin keeps a disabled-by-default alias for each, so those users keep a launcher entry, and on the next launch the app moves them to the primary icon (the old entry is removed when they next leave the app).

```json
{ "icons": { "sunrise": { "ios": "..." } }, "android": { "retiredIcons": ["sunset"] } }
```

### Android: shortcuts and notification taps

- **Static shortcuts** (`android.app.shortcuts` meta-data) are copied to every alias.
- **Dynamic and pinned shortcuts** that pointed at the old launcher entry are moved to the new one after a switch. Turn this off with `android.moveShortcuts: false` if you manage shortcuts yourself. Immutable (manifest) shortcuts cannot be moved.
- **Notification taps**: libraries that open the app through an explicit activity work, because `MainActivity` stays enabled. Point them at the class itself (for Notifee: `launchActivity: "com.yourapp.MainActivity"`), not at a launcher entry, since launcher entries switch with the icon. The `expo.modules.dynamicappicon.NotificationLauncherActivity` trampoline is also included.

## Comparison

How the Expo packages for alternate icons differ today (December 2026, from each project's source and issue tracker):

| | This package | expo-alternate-app-icons | @mozzius/expo-dynamic-app-icon |
| --- | --- | --- | --- |
| iOS 18 dark / tinted variants | Yes | Yes | No |
| Android adaptive icons | Yes | Yes | No |
| iOS 26 Liquid Glass (`.icon`) alternates | Yes | No | No |
| Android monochrome (themed) layer | Yes | Yes | No |
| Deep-link intent filters copied to aliases | Yes | Yes | No |
| App label kept on aliases | Yes | No | No |
| Explicit-activity notification taps | Yes | Yes | No |
| `MainActivity` stays enabled | Yes | Yes | No |
| Pending change survives process death | Yes | No | No |
| State API, events, typed errors | Yes | No | No |
| Private iOS API | Only with `ios.allowSilent` | No | No |
| Tests and CI | Yes | No | No |

## Migrating

Coming from another package? Step-by-step guides with config and API mapping:

- [From 3.x of this package](./docs/migrate/from-3x.md)
- [From expo-alternate-app-icons](./docs/migrate/from-expo-alternate-app-icons.md)
- [From @mozzius/expo-dynamic-app-icon](./docs/migrate/from-mozzius-expo-dynamic-app-icon.md)
- [From expo-dynamic-app-icon (outsung)](./docs/migrate/from-outsung-expo-dynamic-app-icon.md)
- [From react-native-change-icon](./docs/migrate/from-react-native-change-icon.md)

## FAQ

**Do I need `expo prebuild`?** Yes. The icons are native assets, so they are generated at prebuild and need a new native build. Changing the icon list needs another prebuild.

**Can I add icons with an over-the-air update?** No. OTA updates only change JavaScript and assets, not native resources.

**Which Expo versions are supported?** The package requires Expo SDK 53 or newer. The example app in this repository uses SDK 55. `.icon` alternates need Xcode 26.4 or newer.

**Why does prebuild stop with an icon name error?** Icon names become part of Android component and resource names and iOS asset names. Rename the icon to letters, digits and underscores, starting with a letter.

**Does it work on web?** Yes, for the favicon and apple-touch-icon: see [Web](#web).

**I upgraded from 3.x. What do I change?** Run `npx expo prebuild --clean`, wrap `setAppIcon` in `try`/`catch`, and commit the generated types file. The [upgrade guide](./docs/migrate/from-3x.md) has every step (including checking your icon names), and the [changelog](./CHANGELOG.md) has a full migration table.

**`expo-doctor` asks me to install `expo-modules-core`.** It is provided by `expo` and is declared as an optional peer dependency. Update to the latest version of this package; if you added `expo-modules-core` to your own `package.json`, you can remove it.

## Contributing

```sh
npm ci
npm run lint && npm run typecheck && npm test && npm run test:cli
npm run build && npm run build:jest && npm run build:plugin && npm run build:cli
npm run check:pack
```

The [example app](./example/README.md) runs the package on a simulator or a device and shows the icon picker, the light and dark previews and the schedule rules.

See [CONTRIBUTING.md](./CONTRIBUTING.md). Bug reports and pull requests are welcome at [github.com/farisbasha/expo-dynamic-app-icon](https://github.com/farisbasha/expo-dynamic-app-icon/issues). See the [changelog](./CHANGELOG.md) for release notes.

## License

MIT. Maintained by [Faris Basha T M](https://github.com/farisbasha) and [HowinCloud](https://howincloud.com/).

Originally based on expo-dynamic-app-icon by Junseo Oh (outsung), MIT licensed.
