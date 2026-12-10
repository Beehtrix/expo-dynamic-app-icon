# Contributing to @howincodes/expo-dynamic-app-icon

Thank you for helping. Small fixes, docs, example-app improvements and device reports are all welcome.

## Set up

```sh
nvm use 22          # CI runs Node 20 and 22
npm ci
npm run lint
npm run typecheck
npm test            # plugin tests + src tests
npm run test:cli
npm run test:ui
npm run build
```

Example app:

```sh
cd example && npm ci
npx expo prebuild --clean
npx expo run:ios       # or run:android
```

Expo Go cannot run it (native module): use a development build.

## Rules

- Keep the public API in `src/` documented in the README and typed; breaking changes need a major version.
- The config plugin (`plugin/`) generates every native file at prebuild. Add a test under `plugin/` for each change to
  generated output.
- Do not document behaviour the OS does not allow (for example changing the icon without the app running).
- Mention user-visible changes in your PR description; maintainers add the `CHANGELOG.md` entry at release time.
- `npm run check:pack` must stay green: it checks what ships in the npm tarball.

## Reporting a device result

Include the output of `npx expo-dynamic-app-icon doctor --json`, your plugin config, the device, the OS version, and
whether you build locally or with EAS.

## Releases

Maintainers only.

By contributing you agree that your contributions are licensed under the MIT licence.
