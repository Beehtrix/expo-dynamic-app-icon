# CLI: `doctor` and `generate`

`@howincodes/expo-dynamic-app-icon` ships a small command-line tool with two commands:

- **`doctor`** checks your plugin config and every icon image before you build.
- **`generate`** turns one square image into every icon layer iOS and Android need.

```sh
npx expo-dynamic-app-icon doctor
npx expo-dynamic-app-icon generate art/summer.png --name summer --write
```

Run it from your app's root folder after installing the package. If the package is not installed
in the current project, use the full name instead, so npx does not fetch an unrelated package:

```sh
npx @howincodes/expo-dynamic-app-icon doctor
```

The CLI works offline. It sends nothing over the network and collects no telemetry.

## `doctor`

```sh
npx expo-dynamic-app-icon doctor [--project <dir>] [--json] [--strict]
```

`doctor` loads your Expo config (`app.json` or `app.config.*`) with Expo's own config loader,
without running any config plugins, and then finds this package's plugin options. It checks:

| Area | Check | Level |
| --- | --- | --- |
| Config | Plugin missing from `plugins`, listed twice, has no options, or uses the old array form | error / warning |
| Config | The `{ "icons": ..., "ios": ..., "android": ... }` form with a plugin older than 4.0, or unknown keys next to `icons` | error |
| Config | `ios.allowSilent` is on (private API) | info |
| Keys | Only letters, digits and `_` (Android component names and the iOS build setting) | error |
| Keys | Two keys that differ only in letter case or map to the same Android resource (`Dark` / `dark`) | error |
| Keys | Reserved names (`default`) or names that overwrite `ic_launcher` | error |
| Keys | Key set for only one platform | note on plugin 4.0+, warning on 3.0.3, error on 3.0.2 and older (which breaks the Android build) |
| Images | File exists, is readable, and is PNG (JPEG gets a warning, WebP an error) | error |
| Images | Image is square | error |
| iOS | Image is 1024×1024 | warning |
| iOS | The light icon has no transparent pixels (the plugin flattens them onto white) | warning |
| iOS | Dark and tinted variants exist (iOS 18+) | warning |
| iOS | A `.icon` (Icon Composer) alternate is a folder with `icon.json`, every image it names is in `Assets/`, and it is not mixed with PNG variants. Notes the Xcode 26.4 minimum and the 1-3 MB size cost | error / info |
| Android | Adaptive foreground artwork stays inside the 66dp safe zone | warning |
| Android | Foreground and monochrome layers have transparency | warning |
| Android | Monochrome layer exists (themed icons on Android 13+, auto-theming on Android 16 QPR2+) | warning |
| Android | `backgroundColor` (or, on 4.0+, `backgroundImage`) is present; the colour is `#RGB`, `#ARGB`, `#RRGGBB` or `#AARRGGBB` | error |
| Android | `label` is a non-empty string (ignored before 4.0) | error / info |
| Android | A plain PNG is used instead of an adaptive icon | warning |
| Android | `android.followSystemTheme` names `"DEFAULT"` or icons with an `android` entry, and two different icons | error |
| Previews | After a prebuild, every icon has a generated picker preview, made from its current images, and the generated module lists it (skipped with `"previews": false` and in projects never prebuilt) | warning |
| Previews | A per-icon `preview` image exists; a `.icon` alternate without one has no preview when prebuild ran without Xcode 26 | error / info |
| Size | Estimated app-size cost of each alternate icon | info |

The image rules in the `Images`, `iOS` and `Android` rows are listed per platform, with the sizes and the transparency each layer needs, in [icon-assets.md](./icon-assets.md).

The size estimate scales each source file by the pixels the plugin renders from it. For iOS
that is the 1024px image plus the smaller renditions that `actool` derives. For Android it is
the 432px adaptive layers, or the five legacy densities in square and round form. Treat it as a
guide: store compression and app thinning change the final number.

### Example

```
expo-dynamic-app-icon doctor

  Project  example (app.json)
  Plugin   @howincodes/expo-dynamic-app-icon 4.0.0
  Icons    light, dark

  ⚠ light
      ✓ iOS light           ./assets/ios_icon_light.png  1024×1024 · PNG · opaque
      ⚠ Android foreground  ./assets/android_icon_default_light.png  1024×1024 · PNG · 20% transparent
      ℹ ./assets/ios_icon_light.png has an alpha channel but every pixel is opaque; the plugin strips it.
      ⚠ No dark or tinted variant: iOS 18+ dark and tinted modes fall back to an automatic version of the light icon.
        → Use { "light": ..., "dark": ..., "tinted": ... }; "generate" creates all three.
      ⚠ 71% of the artwork in ./assets/android_icon_default_light.png lies outside the 66dp safe zone and may be clipped by launcher masks.
        → Keep the logo inside the central 61% circle (66 of 108dp).
      ⚠ No monochrome layer: Android 13+ themed icons skip it, and Android 16 QPR2+ auto-themes it, which can look wrong.
        → Add "monochromeImage" (a white silhouette on transparency); "generate" creates one.
      ≈ 434 KB app size (iOS 357 KB, Android 77 KB)

  0 errors · 4 warnings · 2 notes
```

### CI

`doctor` exits with:

- `0` when there are no errors (warnings are allowed),
- `1` when there are errors, or warnings with `--strict`,
- `2` on a usage error (unknown flag or command).

```yaml
# GitHub Actions
- run: npx expo-dynamic-app-icon doctor --strict
```

`--json` prints a machine-readable report on stdout and nothing else:

```sh
npx expo-dynamic-app-icon doctor --json | jq '.issues[] | select(.level == "error")'
```

```jsonc
{
  "schemaVersion": 1,
  "ok": true,
  "projectRoot": "/path/to/app",
  "configFile": "/path/to/app/app.json",
  "plugin": { "name": "@howincodes/expo-dynamic-app-icon", "version": "4.0.0", "found": true },
  "icons": [
    {
      "key": "summer",
      "platforms": { "ios": true, "android": true },
      "images": [{ "role": "ios-light", "path": "./assets/...", "width": 1024, "height": 1024, "status": "ok" }],
      "sizeEstimate": { "ios": 120000, "android": 30000, "total": 150000 }
    }
  ],
  "issues": [{ "level": "warning", "code": "android-monochrome-missing", "key": "summer", "platform": "android", "message": "...", "hint": "..." }],
  "summary": { "errors": 0, "warnings": 1, "infos": 0, "iconCount": 1, "estimatedBytes": 150000 }
}
```

Each issue has a stable `code`, so CI scripts can match on it.

## `generate`

```sh
npx expo-dynamic-app-icon generate <source.png> --name <key> [options]
```

| Option | Description |
| --- | --- |
| `-n, --name <key>` | Icon key, for example `summer` (letters, digits and `_`) |
| `-b, --background <hex>` | Background color for the iOS light icon and the Android adaptive icon. Default: detected from the image, otherwise `#FFFFFF` |
| `-o, --out <dir>` | Output folder. Default: `assets/icons` (files go to `<out>/<key>/`) |
| `--write` | Add the icon to the plugin options in `app.json` |
| `--force` | Overwrite existing files, or an existing icon key with `--write` |
| `--project <dir>` | Project root. Default: the current folder |
| `--json` | Print the result as JSON |

Start from a square PNG, ideally 1024px. A logo on a transparent background gives the best
results. The tool creates:

| File | Size | Used for |
| --- | --- | --- |
| `ios-light.png` | 1024 | iOS icon, opaque, on the background color |
| `ios-dark.png` | 1024 | iOS 18 dark appearance: the artwork on transparency |
| `ios-tinted.png` | 1024 | iOS 18 tinted appearance: grayscale with contrast normalized |
| `android-foreground.png` | 1024 | Adaptive icon foreground, scaled so the artwork's bounding circle fits the 66dp safe zone |
| `android-monochrome.png` | 1024 | Themed icon layer (Android 13+): a white silhouette of the foreground |
| `android-round-preview.png` | 512 | What round launchers show. Preview only, not used by the build |
| `preview.png` | 192 | Rounded preview for an in-app icon picker |

The background color goes into the config as `backgroundColor`.

The tool handles three kinds of source image:

- **Transparent background:** the artwork is used as the foreground as-is.
- **Solid background:** the edge color is detected and keyed out, so dark, tinted and monochrome
  layers still work. The detected color becomes the background unless you pass `--background`.
- **Busy, opaque artwork** (photos, gradients): no foreground can be separated. The tool creates
  the light, tinted and foreground layers, skips the dark and monochrome layers, and prints a warning.

Without `--write`, the tool prints the snippet to paste into the plugin options:

```json
"summer": {
  "ios": {
    "light": "./assets/icons/summer/ios-light.png",
    "dark": "./assets/icons/summer/ios-dark.png",
    "tinted": "./assets/icons/summer/ios-tinted.png"
  },
  "android": {
    "foregroundImage": "./assets/icons/summer/android-foreground.png",
    "backgroundColor": "#0B1F3A",
    "monochromeImage": "./assets/icons/summer/android-monochrome.png"
  }
}
```

With `--write`, the tool edits `app.json` for you:

- It adds the icon inside `icons` when the plugin options use the 4.0 `{ "icons": ... }` form.
- It adds the plugin entry if the plugin is missing, and turns a bare `"@howincodes/expo-dynamic-app-icon"` string into a `[name, options]` pair.
- It refuses to replace an existing key unless you pass `--force`.
- It keeps your indentation, key order and trailing newline, and writes the file atomically.
- It never edits a dynamic `app.config.js` / `app.config.ts`. For those, paste the snippet by hand.

Run `npx expo prebuild --clean` afterwards so the native projects pick up the new icon.

## Development

```sh
npm run build:cli   # compile cli/src to cli/build
npm run test:cli    # Jest tests in cli/src/tests
```

The CLI depends only on `pngjs` for PNG reading and writing. Resizing, masking, keying and
grayscale are plain TypeScript, so the output is deterministic and needs no sharp or other
native binary. The CLI reads Expo's config through the project's own `expo/config` (falling back
to `@expo/config`). It does not import the plugin, so it never triggers the plugin's side effects.
The naming rules it checks are mirrored from the plugin in `cli/src/rules.ts`.
