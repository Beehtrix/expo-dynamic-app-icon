# `useAppIcon` and `<AppIconPicker />`

Two ways to build an icon settings screen:

- **`<AppIconPicker />`**: a finished picker. Previews in a grid (or a list), a ring around the
  chosen icon, a note while an Android change waits, light and dark colours, screen reader support.
- **`useAppIcon()`**: the same state as a hook, for your own design.

Both are pure React Native: no extra dependencies, no native code beyond the package itself.

## `<AppIconPicker />`

```tsx
import { AppIconPicker } from "@howincodes/expo-dynamic-app-icon";

export function IconSettings() {
  return (
    <AppIconPicker
      icons={[
        { name: "sunset", label: "Sunset", preview: require("./assets/icons/sunset.png") },
        { name: "midnight", label: "Midnight", preview: require("./assets/icons/midnight.png") },
      ]}
      defaultIcon={{ preview: require("./assets/icon.png") }}
      onError={(error) => console.warn(error.code)}
    />
  );
}
```

The previews are ordinary images that you bundle with the app. Use the same 1024×1024 PNGs you
point the plugin at (React Native scales them down), or smaller copies to save space.

Or let prebuild make them: it renders a small PNG of every icon into
`.expo-dynamic-app-icon/previews/` and writes `expo-dynamic-app-icon-previews.ts`, which registers
them. Import that module once and pass `getIconPreview(name)`:

```tsx
import "./expo-dynamic-app-icon-previews";
import { AppIconPicker, getIconPreview } from "@howincodes/expo-dynamic-app-icon";

<AppIconPicker
  icons={[{ name: "sunset", label: "Sunset", preview: getIconPreview("sunset") }]}
  defaultIcon={{ preview: getIconPreview("DEFAULT") }}
/>;
```

Commit the module and the folder. Details, options and `previews: false`: the README's
"Picker previews" section.

### What it does

- Shows a tile for the primary icon first (`showDefault`, default `true`), then `icons` in order.
- Hides icons that are not built for the current platform (an icon with only an `ios` entry does
  not show on Android). If the list of built icons is empty (Expo Go, web), it shows them all.
- Tapping a tile calls `setAppIcon` and moves the ring at once. If the change fails, the ring moves
  back and `onError` gets the `IconError`.
- **Android**: the change is applied when the user leaves the app (`apply: "background"`). Until
  then the chosen tile has a dashed ring and a note reads "Applies when you leave the app"
  ("Applies the next time the app opens" for `apply: "nextLaunch"`).
- **iOS**: the icon changes at once and iOS shows its own alert ("You have changed the icon for
  ..."). The picker cannot hide it; see the README for the build-time opt-in.
- Where the icon cannot change (Expo Go, Mac Catalyst, a build without the plugin), every tile is
  dimmed and disabled and a note says so.

### Props

| Prop | Type | Default | Notes |
| --- | --- | --- | --- |
| `icons` | `{ name, label?, preview?, accessibilityLabel? }[]` | (required) | `name` is an icon name from your config, or `"DEFAULT"`. Without `label` the name is shown in sentence case (`dark_mode` → "Dark mode"). |
| `showDefault` | `boolean` | `true` | Adds a tile for the primary icon unless `icons` has a `"DEFAULT"` entry. |
| `defaultIcon` | `{ label?, preview? }` | | Label and preview of that tile. Without a preview a neutral tile is drawn. |
| `onChange` | `(name) => void` | | After a change succeeded (or was queued on Android). |
| `onError` | `(error: IconError) => void` | | After a change failed. |
| `layout` | `"grid" \| "list"` | `"grid"` | |
| `columns` | `number` | `3` | Grid only. |
| `previewSize` | `number` | `64` grid, `44` list | Edge of each preview in points. |
| `apply` | `"background" \| "nextLaunch" \| "now"` | `"background"` | Android timing, passed to `setAppIcon`. |
| `colorScheme` | `"light" \| "dark"` | system | Force a palette. |
| `theme` | `"light" \| "dark" \| Partial<AppIconPickerTheme>` | | `"light"`/`"dark"` forces a palette like `colorScheme`; an object overrides single colours: `text`, `mutedText`, `surface`, `border`, `accent`, `onAccent`, `accentText`, `accentSoft`, `placeholder`, `placeholderMark`. |
| `strings` | `Partial<AppIconPickerStrings>` | English | `title`, `defaultLabel`, `pendingBackground`, `pendingNextLaunch`, `unsupported`. Use it to translate. |
| `disabled` | `boolean` | `false` | |
| `renderItem` | `(info) => ReactNode` | | Draw a tile yourself; return `undefined` for the built-in tile. `info` has `icon`, `selected`, `pending`, `disabled`, `onPress`, `theme`, `layout`. |
| `style`, `itemStyle`, `previewStyle`, `labelStyle` | style props | | |
| `testID` | `string` | `"app-icon-picker"` | Tiles get `${testID}-${name}`. |

The default palettes are exported as `lightPickerTheme` and `darkPickerTheme`: ink `#141B2D` on
light, `#EDF1F8` on dark, with an amber accent (`#E8950F` / `#F2A93B`). Amber text uses the darker
`#9A5700` on light backgrounds so it stays readable.

### Accessibility

The picker is a `radiogroup` of `radio` tiles with `checked` and `disabled` state, and the pending
note is the tile's accessibility hint. Tiles are at least 44 points. Pass `accessibilityLabel` on an
icon when its label is not a good spoken name.

## `useAppIcon()`

```tsx
import { useAppIcon } from "@howincodes/expo-dynamic-app-icon";

function IconRow() {
  const { selected, pending, available, supported, loading, error, setIcon, reset } = useAppIcon();
  if (!supported) return null;
  return (
    <>
      {available.map((name) => (
        <Button key={name} title={name} disabled={loading} onPress={() => setIcon(name)} />
      ))}
      <Button title="Default" onPress={() => reset()} />
      {pending ? <Text>Applies when you leave the app</Text> : null}
      {error ? <Text>Could not change the icon ({error.code})</Text> : null}
    </>
  );
}
```

| Field | Type | Notes |
| --- | --- | --- |
| `current` | `AppIconName` | The icon on the home screen now. |
| `pending` | `AppIconName \| null` | Android: the icon waiting to be applied. |
| `pendingApply` | `ApplyMode \| null` | When the pending icon is applied. |
| `selected` | `AppIconName` | What the user chose: the pending icon if any, else `current`. Changes at once when you call `setIcon`. |
| `available` | `IconName[]` | Alternate icons built for this platform (without `"DEFAULT"`). |
| `supported` | `boolean` | `isSupported()`. |
| `loading` | `boolean` | `true` until the first state read finished. |
| `changing` | `boolean` | `true` while `setIcon` runs. |
| `error` | `IconError \| null` | Last failure; cleared by the next success. |
| `setIcon(name, options?)` | `Promise<boolean>` | Optimistic: `selected` updates at once and rolls back on failure. Resolves `true`/`false`, never rejects. When two calls overlap, the newer one wins. |
| `reset(options?)` | `Promise<boolean>` | `setIcon(null, options)`. |
| `refresh()` | `Promise<void>` | Read the state again. |

The hook listens for icon change events and reads the state again whenever the app returns to the
foreground. That matters on Android: a change applied while the app was in the background, or at
the next launch, is not reported as an event, so the hook picks it up on the next `active`.

## Testing

With the package's Jest mock, the hook and the picker work against the mock's in-memory state:

```js
jest.mock("@howincodes/expo-dynamic-app-icon", () =>
  require("@howincodes/expo-dynamic-app-icon/jest"),
);
```

```tsx
import { mockAppIconState } from "@howincodes/expo-dynamic-app-icon";

beforeEach(() => mockAppIconState.reset({ available: ["sunset"], current: "DEFAULT" }));

it("switches the icon", async () => {
  render(<IconSettings />);
  fireEvent.press(await screen.findByTestId("app-icon-picker-sunset"));
  await waitFor(() => expect(mockAppIconState.get().current).toBe("sunset"));
});
```

The mock behaves like iOS (changes apply at once). To test the Android pending note, make
`getIconState` resolve a pending state: `jest.mocked(getIconState).mockResolvedValue({ current: "DEFAULT", pending: "sunset", pendingApply: "background", selected: "sunset" })`.
