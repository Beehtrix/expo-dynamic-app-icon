# Example app

A small Expo app that shows `@howincodes/expo-dynamic-app-icon` working on a real device. It
imports the package from this repository (`file:./../`), so it always runs the code you have
checked out.

## What it shows

The app has three tabs:

- **Icons** — a grid of every icon in the plugin config, each with the preview the plugin renders
  at prebuild. A preview follows the system theme: light mode shows the light image, dark mode the
  dark one, so an icon with a dark variant looks right in both. Pick an icon, then choose when it
  applies (`Background` (default), `Next launch` or `Now`) and press the switch button. The
  `Auto` / `Light` / `Dark` button in the header changes the app's own appearance, so you can see
  the light and dark previews next to each other. On Android, the "Follow the system theme" card
  sets the light and dark icons that switch with the phone theme.
- **Schedules** — calendar rules that switch to an icon on a date and back again, resolved on the
  device with `resolveIconSchedule`. The log under the rules shows what each run did.
- **Diagnostics** — the error codes the library reports, the icon change events, and the deep links
  it handled: `edai://icon/<name>`, `edai://reset`, `edai://state`, `edai://theme/on` and
  `edai://theme/off`.

## Prerequisites

- Node.js 20 or 22 (what CI runs; `nvm use 22` is in the repository's `CONTRIBUTING.md`).
- Xcode and the iOS simulator, or Android Studio with an emulator or a device.
- **Not Expo Go.** The package is a native module, so it needs a development build. Expo Go cannot
  switch the icon, and `isSupported()` returns `false` there.

## Run it

```sh
cd example
npm install
npx expo prebuild --clean
npx expo run:ios      # or: npx expo run:android
```

`npm install` (not `npm ci`): the example has no committed `package-lock.json`, because
`example/.gitignore` ignores it — the app installs fresh against the local package every time.

`prebuild --clean` regenerates the native projects from `example/app.json`; delete and regenerate
them whenever you change the plugin config. After a JS-only change, `npm start` reloads the
development build without a new native build.

## Where the icons live

- `example/assets/icons/` holds the images, one folder per icon (`light`, `dark`, `themed`,
  `holiday`, `iosOnly`, `androidOnly`) plus `default/` for the app's own icon and the two Icon
  Composer files `sun.icon` and `moon.icon`.
- Each icon is listed in the `plugins` entry for `@howincodes/expo-dynamic-app-icon` in
  `example/app.json`. That entry is what generates the native files: the iOS asset catalog and
  build settings, the Android `activity-alias` entries and launcher resources.
- `npx expo prebuild` also writes `example/expo-dynamic-app-icon-previews.ts` and the preview PNGs
  in `example/.expo-dynamic-app-icon/previews/` (both committed, so the picker has previews without
  a prebuild). `example/src/icons.ts` imports that module to register them with `getIconPreview`.

Check the config before a build with `npx expo-dynamic-app-icon doctor`; see
[`docs/icon-assets.md`](../docs/icon-assets.md) for every image rule it checks.
