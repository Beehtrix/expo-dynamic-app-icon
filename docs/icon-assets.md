# Preparing icon images

This page collects the artwork rules for every image the plugin reads. It brings together the
sizes, the transparency rules and the Android safe zone that were spread over the README and
[the CLI page](./cli.md), and names the `doctor` rule that reports each one.

`doctor` reads these rules from the same code that the plugin's build uses, so a clean
`npx expo-dynamic-app-icon doctor` means the images meet the list below. Run it before every
`npx expo prebuild --clean`.

The rules that apply to every image, on both platforms:

| Rule | `doctor` code |
| --- | --- |
| The file exists and can be read | `image-missing`, `image-unreadable` |
| The format is PNG (JPEG gets a warning, WebP an error) | `image-format` |
| The image is square (the plugin would crop it) | `image-not-square` |

## iOS

iOS renders each alternate icon from one 1024×1024 marketing-size image. Give an icon either one
`ios` path (the light icon) or `{ light, dark, tinted }` for the iOS 18 appearance variants.

| Layer | When you need it | File | Size | Transparency | `doctor` code |
| --- | --- | --- | --- | --- | --- |
| `light` | Always, if the icon has an iOS entry | PNG | 1024×1024 | Must be opaque. The plugin flattens transparent pixels onto white. | `ios-light-missing`, `ios-too-small`, `ios-transparency`, `ios-alpha-channel` |
| `dark` | Optional. Without it, iOS 18+ dark mode falls back to an automatic version of the light icon. | PNG | 1024×1024 | Kept as-is. | `ios-variants-missing` |
| `tinted` | Optional. iOS 18+ tinted mode. | PNG | 1024×1024 | Kept as-is. | `ios-variants-missing` |
| `{ icon }` (Icon Composer) | Only for iOS 26 Liquid Glass. | A folder with `icon.json`, and every image it names under `Assets/` | Xcode decides | Xcode decides | `ios-icon-composer`, `ios-icon-composer-invalid`, `ios-icon-composer-asset-missing`, `ios-icon-composer-mixed` |

Notes for iOS:

- A `.icon` folder needs Xcode 26.4 or newer, adds about 1–3 MB per icon, and cannot be mixed with
  PNG variants inside one icon.
- On plugin 3.x, a transparent `tinted` image is flattened onto white (`ios-tinted-flattened`).
- When `prebuild` runs without Xcode 26 (for example on Linux), a `.icon` alternate has no preview
  until you give it a `preview` image (`preview-missing`).

## Android

Android takes either one plain PNG (a legacy icon) or an adaptive icon made of layers.

An adaptive icon needs `foregroundImage` and, on plugin 4.0+, either `backgroundColor` or
`backgroundImage`:

| Layer | When you need it | File | Size | Transparency | `doctor` code |
| --- | --- | --- | --- | --- | --- |
| `foregroundImage` | Always, for an adaptive icon | PNG | At least 512×512 (the plugin renders 432px) | Must have transparent pixels, or the launcher masks the whole layer and cuts the edges | `android-foreground-missing`, `android-too-small`, `android-foreground-opaque` |
| Foreground artwork | Always | — | Inside the 66dp safe zone of the 108dp canvas | — | `android-safe-zone` |
| `monochromeImage` | Optional, but Android 13+ themed icons and Android 16 QPR2+ auto-theming need it | PNG | At least 512×512 | White silhouette on transparency | `android-monochrome-missing`, `android-monochrome-opaque` |
| `backgroundColor` | One of the two backgrounds is required on 4.0+ | — | `#RGB`, `#ARGB`, `#RRGGBB` or `#AARRGGBB` | — | `android-background-color-missing`, `android-background-color-invalid` |
| `backgroundImage` | An alternative to `backgroundColor` on 4.0+ | PNG | Any | — | `option-unsupported` on older plugins |
| `label` | Optional, 4.0+ | Text under the launcher icon | Non-empty | — | `android-label-invalid` |
| `android` path | Instead of the layer object, for a legacy icon | PNG | One square image; the plugin renders every density (48, 72, 96, 144, 192) in square and round form | — | `android-not-adaptive` |

The safe zone is a 66dp circle in the centre of the 108dp adaptive canvas. That is the central
61% of the width, which no launcher mask shape clips. Artwork that reaches the edge of the image
can be cut by round, squircle or teardrop masks.

## Generating the layers from one image

`generate` builds the whole set from one square PNG, ideally 1024px, with the logo on a
transparent background:

| File | Size | Used for |
| --- | --- | --- |
| `ios-light.png` | 1024 | iOS icon, opaque, on the background colour |
| `ios-dark.png` | 1024 | iOS 18 dark appearance: the artwork on transparency |
| `ios-tinted.png` | 1024 | iOS 18 tinted appearance: grayscale, contrast normalized |
| `android-foreground.png` | 1024 | Adaptive foreground, scaled so the artwork fits the 66dp safe zone |
| `android-monochrome.png` | 1024 | Themed-icon layer: a white silhouette of the foreground |
| `android-round-preview.png` | 512 | What round launchers show. Preview only, not used by the build |
| `preview.png` | 192 | Rounded preview for an in-app icon picker |

Opaque, busy artwork (photos, gradients) has no foreground to separate: `generate` then makes the
light, tinted and foreground layers, skips the dark and monochrome layers, and prints a warning.
Use `--background <hex>` to choose the colour behind the light icon and the adaptive background.

## Before a build

1. Make each source square, and keep the logo inside the centre of the canvas.
2. Run `npx expo-dynamic-app-icon doctor`. Fix every error, and read the warnings: the safe zone and
   the missing monochrome layer are warnings because the build still works, not because they look
   right on a device.
3. Run `npx expo prebuild --clean` and rebuild the native app. A JS reload does not pick up new
   icon images.

`doctor` does not open a `.icon` folder's layers, cannot read the pixels of a JPEG or WebP file,
and gives an estimate of the app-size cost rather than a measurement.
