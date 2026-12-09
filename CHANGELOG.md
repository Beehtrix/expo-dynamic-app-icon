# Changelog

All notable changes to `@howincodes/expo-dynamic-app-icon` are listed here.

## 4.0.0 (unreleased)

### Breaking changes

- **Icon names are validated at prebuild.** Names must start with a letter and use only letters, digits and underscores (`/^[A-Za-z][A-Za-z0-9_]*$/`). Names that differ only by letter case are rejected, and `default` (any case) is reserved because `getAppIcon()` returns `"DEFAULT"` for the primary icon. Prebuild stops with a message that says what to rename. On Android, renaming an icon also renames its launcher alias: a device that had the old icon selected can be left with no enabled launcher entry after the update. Until the Android launcher migration in this release covers that case, switch those users back with `setAppIcon(null)` in an app version shipped before the rename.
- **The array form of the plugin options is rejected.** It never produced a working icon; pass an object of icons instead.
- **Android icon files are renamed.** Single-image (legacy) Android icons are now written as `ic_launcher_dynamic_<name>.png` instead of `<name>.png`, so they cannot clash with other resources and can be cleaned up safely. Run `npx expo prebuild --clean` once after upgrading.

### Fixes

- Icons without an `android` entry no longer get an Android `activity-alias` pointing at a missing image, which broke the Android build. Icons without an `ios` entry are no longer listed as iOS alternate icons.
- iOS build settings are written only to the main app target. Widget, notification and other extension targets are left alone, and a custom primary icon name is kept.
- Files from renamed or removed icons are cleaned up on the next prebuild (Android resources with this plugin's prefixes, and `AppIcon-*` asset sets this plugin created).
- Typed icon names (`IconName`) are generated without ever failing the config: the step is skipped with a warning under Yarn Plug'n'Play or a read-only install, and the file is replaced rather than written in place, so a pnpm store copy is never changed.
- Android: `setAppIcon` with a name that has no Android icon now resolves `false` (and logs why) instead of reporting success and doing nothing.
- Android: a pending icon change is no longer applied while the activity is only being recreated for a configuration change (rotation, locale, font scale).
- iOS: the alert-free path is used only when UIKit actually responds to the private selector; otherwise the public API is used. Failure reasons are passed to JavaScript and logged with `console.warn`; `setAppIcon` still resolves `false`.
- iOS: `getAppIcon` strips only the leading `AppIcon-` prefix.
- Includes the Android `NotificationLauncherActivity` for notification taps while an alternate icon is active (#16) and the optional `expo-modules-core` peer dependency (#13), which were not in a published release yet.

### Packaging

- Added the MIT `LICENSE` file.
- The config plugin loads its API from `expo/config-plugins` (falling back to `@expo/config-plugins`), so it no longer depends on hoisted packages.
- Removed the unused `xcode` dependency.
- The published package contains only built files; tests and TypeScript build info are excluded.
- Repository, issues and homepage links point to `github.com/farisbasha/expo-dynamic-app-icon`.
- Added Jest tests for the config plugin, GitHub Actions CI (lint, typecheck, test, build, package contents check) and Dependabot.

## 3.0.2

- Android: keep the app name on the launcher after an icon change (#10, #11).

## 3.0.0

- Expo SDK 53+ support, async `setAppIcon` / `getAppIcon`, Android crash and reset fixes, adaptive icon support.
