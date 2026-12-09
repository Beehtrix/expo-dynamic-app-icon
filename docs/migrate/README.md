# Migration guides

Guides for moving to `@howincodes/expo-dynamic-app-icon` 4.0. Each one has the same parts: why switch, a config mapping table, an API mapping table, step-by-step instructions, a note on Android alias names, and gotchas.

| You use | Guide | How much changes |
| --- | --- | --- |
| `expo-alternate-app-icons` | [from-expo-alternate-app-icons.md](./from-expo-alternate-app-icons.md) | Config array becomes an object. API names change. Alias names can stay the same. |
| `@mozzius/expo-dynamic-app-icon` or `@bsky.app/expo-dynamic-app-icon` | [from-mozzius-expo-dynamic-app-icon.md](./from-mozzius-expo-dynamic-app-icon.md) | Config nearly identical. Calls become `async` and reject instead of returning `false`. |
| `expo-dynamic-app-icon` (the original, by outsung) | [from-outsung-expo-dynamic-app-icon.md](./from-outsung-expo-dynamic-app-icon.md) | `image` becomes `ios` and `android`. Calls become `async`. |
| `react-native-change-icon` | [from-react-native-change-icon.md](./from-react-native-change-icon.md) | Manual native setup is replaced by the config plugin. Needs Expo prebuild. |
| This package, 3.x | [from-3x.md](./from-3x.md) | Rebuild, add `try`/`catch`, check icon names. |

## The same in every migration

- **Rebuild native code.** Run `npx expo prebuild --clean` and build again. Icons are native resources, so a JavaScript reload or an over-the-air update is not enough. The package needs Expo SDK 53 or newer and a development build (not Expo Go).
- **Check first.** `npx expo-dynamic-app-icon doctor` reports config and image problems before you build.
- **Icon names.** Keys start with a letter and use letters, digits and `_` only. Two keys that differ only by case are rejected, and `default` is reserved.
- **Android alias names.** 4.0 names launcher aliases `<package>.MainActivity<key>` for alternate icons and `<package>.MainActivityDefault` for the primary icon. Android remembers the enabled alias by name, so if your old alias names are the same, users keep the icon they chose. If a name has to change, list the old name in `android.retiredIcons`. <!-- VERIFY: option name (android.retiredIcons) --> Each guide shows what the old package used.
- **Errors.** `setAppIcon` rejects with an `IconError` (check `error.code`) instead of returning `false`.
- **iOS alert.** iOS shows its own alert when the icon changes. The alert-free path is a build-time opt-in (`ios.allowSilent`) that uses private API. <!-- VERIFY: option name (ios.allowSilent) -->

Questions or problems with a migration: [open an issue](https://github.com/farisbasha/expo-dynamic-app-icon/issues).
