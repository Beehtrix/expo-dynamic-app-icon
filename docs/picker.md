# `<AppIconPicker />`, `useAppIconPicker` and `useAppIcon`

Three ways to build an icon settings screen, from finished to bare:

- **`<AppIconPicker />`**: a finished picker. Previews in a grid, a list or a carousel, a ring
  around the chosen icon, a note while an Android change waits, light and dark colours, screen
  reader support. Every part can be restyled or replaced, and its parts
  (`AppIconPicker.Root`, `.Item`, `.Preview`, ...) build layouts of your own.
- **`useAppIconPicker()`**: the picker without UI. Items with their state and accessibility props,
  and `select` with an `onBeforeChange` gate. Draw them with any components.
- **`useAppIcon()`**: the raw icon state as a hook.

All of it is pure React Native: no extra dependencies, no native code beyond the package itself.

The package gives you tools, not product features. There is no "premium icon" switch: a locked
icon is an icon with `meta`, a badge and an `onBeforeChange` that opens your paywall (see
[Recipes](#recipes)).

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

- Shows a tile for the primary icon first (`showDefault`, default `true`), then `icons` in order
  (every icon built into the app when you leave `icons` out).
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

The picker takes every [`useAppIconPicker` option](#options) (`icons`,
`showDefault`, `defaultIcon`, `previews`, `meta`, `disabled`, `apply`, `onBeforeChange`,
`onChange`, `onError`, `strings`, `testID`) plus these:

| Prop | Type | Default | Notes |
| --- | --- | --- | --- |
| `layout` | `"grid" \| "list" \| "horizontal"` | `"grid"` | `"horizontal"` is a one-row carousel in a horizontal `ScrollView`. |
| `columns` | `number` | `3` | Grid only. |
| `gap` | `number` | | Space between grid or carousel cells, in points. |
| `previewSize` | `number` | `64`, list `44` | Edge of each preview in points. |
| `previewShape` | `"squircle" \| "rounded" \| "circle" \| "square" \| number` | `"squircle"` | `"rounded"` uses `theme.radii.preview`; a number is a corner radius. |
| `colorScheme` | `"light" \| "dark"` | system | Force a palette. |
| `theme` | `"light" \| "dark" \| overrides` | | See [Theming](#theming). |
| `styles` | `AppIconPickerStyles` | | Style per part: `container`, `content`, `cell`, `item`, `ring`, `preview`, `previewFrame`, `label`, `badge`, `note`, `noteText`, `radio`, `unsupported`. |
| `renderItem` | `(info) => ReactNode` | | Draw a whole item. |
| `renderPreview` | `(info) => ReactNode` | | Replace the preview. |
| `renderLabel` | `(info) => ReactNode` | | Replace the label. |
| `renderBadge` | `(info) => ReactNode` | | A badge at the preview's corner (a lock, a "PRO" tag). |
| `renderPendingNote` | `({ note, theme, item? }) => ReactNode` | | Replace the Android pending note. `item` is set in the list layout, where the note is in the row. |
| `renderEmpty` | `() => ReactNode` | | Shown when there are no items. |
| `renderUnsupported` | `({ message, theme }) => ReactNode` | | Replace the "can't be changed on this device" text. |
| `ListHeaderComponent`, `ListFooterComponent` | component or element | | Above and below the items. |
| `ScrollComponent` | component | | A `FlatList`-compatible list (`FlatList`, `FlashList`, `Animated.FlatList`). It gets `data`, `renderItem`, `keyExtractor`, `numColumns` (grid), `horizontal`, the list parts and `scrollProps`. |
| `scrollProps` | `object` | | Extra props for the scroll component. |
| `itemProps` | `object \| (item) => object` | | Extra props for each item's `Pressable`. Your `onPress` runs before the picker's. |
| `style`, `itemStyle`, `previewStyle`, `labelStyle` | style props | | Shorthands for `styles.container`, `.item`, `.preview`, `.label`. |

Every `render*` slot follows one rule: return `undefined` to keep the built-in part, `null` to draw
nothing, or your own node. The slots get the same `info`:

| Field | Notes |
| --- | --- |
| `item` | The headless item (see [`useAppIconPicker`](#useappiconpicker)): `name`, `label`, `preview`, `meta`, `selected`, `pending`, `confirming`, `disabled`, `select()`, `getItemProps()`. |
| `icon` | `{ name, label, preview, accessibilityLabel, meta }`. |
| `selected`, `pending`, `disabled`, `confirming` | Shorthands for the item's state. |
| `onPress()` | Select the icon (runs `onBeforeChange` first). |
| `theme`, `layout`, `previewSize`, `index` | |

When `renderItem` draws an item, spread `info.item.getItemProps()` on your pressable so it keeps
the radio role, state and `onPress`.

### Theming

`theme` takes `"light"` or `"dark"` (to force a palette), or overrides of the active theme:

```tsx
<AppIconPicker
  icons={icons}
  previewShape="rounded"
  theme={{
    // Both schemes
    ring: { width: 3, gap: 3 },
    radii: { preview: 18, list: 12 },
    spacing: { cell: 14 },
    fonts: { label: { fontFamily: "Inter-Medium" }, selectedWeight: "700" },
    // One scheme each
    light: { accent: "#5B4CF5", accentText: "#4535D9" },
    dark: { accent: "#8F85FF", accentText: "#B3ACFF", surface: "#16161D" },
  }}
/>
```

Groups merge key by key, and each font too, so `{ fonts: { label: { fontFamily } } }` keeps the
label's size. The tokens:

| Token | Default | Used for |
| --- | --- | --- |
| `text`, `mutedText` | ink, grey | Labels; unselected grid labels and notes. |
| `surface`, `border` | white card, hairline | List card; separators, preview edge, empty radio. |
| `accent`, `onAccent`, `accentText`, `accentSoft` | amber | Ring, check and radio; the tick; accent text; the note pill and pressed rows. |
| `placeholder`, `placeholderMark` | | The tile drawn for an icon without a preview. |
| `ring` | `{ width: 2.5, gap: 4 }` | Selection ring. |
| `radii` | `{ list: 16, note: 999, preview: 12 }` | List card, note pill, `previewShape="rounded"`. |
| `sizes` | `{ badge: 22, radio: 22, radioDot: 10, rowMinHeight: 64 }` | |
| `spacing` | `{ cell: 10, label: 8, rowX: 16, rowY: 10, rowGap: 14, note: 12 }` | |
| `fonts` | `label`, `rowLabel`, `note`, `small`, `selectedWeight` | Font family, size, weight, letter spacing, line height. |
| `disabledOpacity` | `0.45` | Disabled items. |

The default palettes are exported as `lightPickerTheme` and `darkPickerTheme`: ink `#141B2D` on
light, `#EDF1F8` on dark, with an amber accent (`#E8950F` / `#F2A93B`). Amber text uses the darker
`#9A5700` on light backgrounds so it stays readable. `createPickerTheme(base, overrides)` merges
overrides the same way the prop does, and `previewRadius(size, shape)` gives the corner radius of a
shape.

### Parts

`AppIconPicker.Root` runs `useAppIconPicker` with its props and draws the `radiogroup`. Put your
own layout inside, built from the parts. Each part reads the picker, the theme and (inside
`Item`) the item from context:

| Part | Draws |
| --- | --- |
| `AppIconPicker.Root` | The group. Takes the hook options plus `theme`, `colorScheme`, `layout`, `previewSize`, `previewShape`, `style`. `children` can be a function of the picker. |
| `AppIconPicker.Provider` | Shares a `useAppIconPicker` result you got yourself (`picker` prop), with the same theme props as `Root`. |
| `AppIconPicker.Item` | A `Pressable` with the item's radio props. `children` can be a function of `{ pressed }`. |
| `AppIconPicker.Preview` | The picture, clipped to the shape, with a hairline edge. `size`, `shape`, `source`, `placeholder`. |
| `AppIconPicker.Ring` | The ring around the preview: solid when selected, dashed while pending. |
| `AppIconPicker.Badge` | The corner badge: the check without children, your node with them. |
| `AppIconPicker.Label` | The label, bold when selected. `variant="tile"` or `"row"`. |
| `AppIconPicker.PendingNote` | The Android note: a pill outside an item, a line inside the pending item, nothing otherwise. |
| `AppIconPicker.Radio` | The radio circle of the list rows. |

`useAppIconPickerContext()` and `useAppIconPickerItem()` give your own components the same
context. A part outside `Root` (or `Provider`) throws.

### Accessibility

The picker is a `radiogroup` of `radio` items with `checked`, `disabled` and (while
`onBeforeChange` runs) `busy` state, and the pending note is the item's accessibility hint. Grid
items are at least 44 points. Pass `accessibilityLabel` on an icon when its label is not a good
spoken name. Your own layouts keep all of this as long as they use `Item` or `getItemProps()`.

## `useAppIconPicker()`

The picker's logic without its UI:

```tsx
import { useAppIconPicker } from "@howincodes/expo-dynamic-app-icon";

const { items, state, select, reset, getGroupProps, getItemProps, strings } = useAppIconPicker({
  icons: ["sunset", "midnight"],
});
```

### Options

| Option | Type | Default | Notes |
| --- | --- | --- | --- |
| `icons` | `(IconName \| "DEFAULT" \| { name, label?, preview?, accessibilityLabel?, disabled?, meta? })[]` | every built icon | Which icons, in which order. Icons not built for this platform are left out. Without `label` the name is shown in sentence case (`dark_mode` → "Dark mode"). |
| `showDefault` | `boolean` | `true` | Adds the primary icon in front, unless `icons` has a `"DEFAULT"` entry. |
| `defaultIcon` | `{ label?, preview?, meta?, ... }` | | Fields of the primary icon item. Without a preview the picker draws a neutral tile. |
| `previews` | `{ [name]: source } \| (name) => source \| undefined` | | Previews for icons without their own `preview`. |
| `meta` | `{ [name]: M } \| (name) => M \| undefined` | | Your data per icon (`{ premium: true }`); an icon's own `meta` wins. |
| `disabled` | `boolean \| (name, meta) => boolean` | `false` | `true` disables all items; a function disables single icons. |
| `apply` | `"background" \| "nextLaunch" \| "now"` | native default | Android timing, passed to `setAppIcon`. |
| `onBeforeChange` | `(name, { item, meta, previous }) => boolean \| Promise<boolean>` | | Runs after a press, before the change. Return or resolve `false` to cancel; a throw or rejection also cancels. Not called for the selected icon or disabled items. |
| `onChange` | `(name, item) => void` | | After a change succeeded (or was queued on Android). |
| `onError` | `(error: IconError) => void` | | After a change failed; the selection rolls back. |
| `strings` | `Partial<AppIconPickerStrings>` | English | `title`, `defaultLabel`, `pendingBackground`, `pendingNextLaunch`, `unsupported`. Use it to translate. |
| `testID` | `string` | `"app-icon-picker"` | The group gets it, items `${testID}-${name}`. |

### Result

| Field | Notes |
| --- | --- |
| `items` | One per icon: `name`, `label`, `preview`, `accessibilityLabel`, `meta`, `index`, `selected` (chosen, maybe pending), `current` (on the home screen now), `pending`, `confirming` (`onBeforeChange` is running), `disabled`, `select()`, `getItemProps(overrides?)`. |
| `state` | `current`, `pending`, `pendingApply`, `selected`, `supported`, `loading`, `changing`, `confirming`, `disabled`, `error`, `pendingNote` (the text to show, or `null`). |
| `select(name)` | Runs `onBeforeChange`, changes the icon, calls `onChange`. Resolves `true` when the icon is selected, `false` when cancelled, failed, disabled or replaced by a newer `select`. Never rejects. |
| `reset()` | `select("DEFAULT")`. |
| `getItemProps(item, overrides?)` | `testID`, `onPress`, `disabled`, `accessible`, `accessibilityRole: "radio"`, `accessibilityLabel`, `accessibilityHint` (the pending note) and `accessibilityState` (`checked`, `disabled`, `busy`). Your `onPress` runs first; `accessibilityState` is merged. |
| `getGroupProps(overrides?)` | `radiogroup` role, `title` label and state for the element around the items. |
| `strings` | The resolved texts. |

## Recipes

### Locked (premium) icons with a paywall

Mark the icons with `meta`, show a lock with `renderBadge`, and gate the change in
`onBeforeChange`. The picker waits for your promise (the item is `busy` meanwhile) and changes the
icon only if it resolves `true`.

```tsx
function IconSettings() {
  const { isPro, openPaywall } = useSubscription(); // your code

  return (
    <AppIconPicker
      icons={[
        { name: "sunset", preview: require("./icons/sunset.png") },
        { name: "gold", preview: require("./icons/gold.png"), meta: { premium: true } },
      ]}
      onBeforeChange={async (_name, { meta }) => {
        if (!meta?.premium || isPro) return true;
        return await openPaywall(); // true after a purchase
      }}
      renderBadge={({ icon }) => (icon.meta?.premium && !isPro ? <LockBadge /> : undefined)}
    />
  );
}
```

Returning `undefined` from `renderBadge` keeps the check on the selected icon. To show locked icons
without letting anyone pick them, use `disabled={(name, meta) => !!meta?.premium && !isPro}`
instead. A confirm dialog works the same way: resolve the `Alert` buttons into a boolean.

### A custom card layout from the parts

```tsx
<AppIconPicker.Root icons={icons} previewSize={48} style={{ gap: 8 }}>
  {({ items }) =>
    items.map((item) => (
      <AppIconPicker.Item key={item.name} item={item}>
        {({ pressed }) => (
          <Card highlighted={item.selected} style={{ opacity: pressed ? 0.7 : 1 }}>
            <AppIconPicker.Preview shape="circle" />
            <View style={{ flex: 1 }}>
              <AppIconPicker.Label variant="row" />
              <Text>{item.meta?.description}</Text>
              <AppIconPicker.PendingNote />
            </View>
            <AppIconPicker.Radio />
          </Card>
        )}
      </AppIconPicker.Item>
    ))
  }
</AppIconPicker.Root>
```

### Headless with a `FlatList`

```tsx
function IconCarousel() {
  const { items, getGroupProps, state } = useAppIconPicker({ icons: ["sunset", "midnight"] });
  return (
    <>
      <FlatList
        {...getGroupProps()}
        horizontal
        data={items}
        keyExtractor={(item) => item.name}
        renderItem={({ item }) => (
          <Pressable {...item.getItemProps()} style={[styles.chip, item.selected && styles.chosen]}>
            <Image source={item.preview} style={styles.icon} />
            <Text>{item.label}</Text>
          </Pressable>
        )}
      />
      {state.pendingNote ? <Text>{state.pendingNote}</Text> : null}
    </>
  );
}
```

To keep the built-in parts in such a list, wrap it in
`<AppIconPicker.Provider picker={picker}>` and use `AppIconPicker.Item`, `.Preview` and `.Label`
in `renderItem`. Or hand the built-in picker your list: `<AppIconPicker ScrollComponent={FlashList} />`.

### An Expo Router settings screen

Import the generated `expo-dynamic-app-icon-previews` module once at the top of your settings
route so previews are registered, check `isSupported()` so unsupported platforms (such as web or
Expo Go) don't render an empty section, and pass `getIconPreview` to `previews`:

```tsx
// app/settings.tsx
import "../expo-dynamic-app-icon-previews";
import { View, Text } from "react-native";
import { Stack } from "expo-router";
import { AppIconPicker, getIconPreview, isSupported } from "@howincodes/expo-dynamic-app-icon";

export default function SettingsScreen() {
  return (
    <View style={{ flex: 1, padding: 16, gap: 16 }}>
      <Stack.Screen options={{ title: "Settings" }} />
      {isSupported() ? (
        <View style={{ gap: 8 }}>
          <Text style={{ fontSize: 16, fontWeight: "600" }}>App Icon</Text>
          <AppIconPicker previews={getIconPreview} layout="list" />
        </View>
      ) : null}
    </View>
  );
}
```

### Theming to match your app

```tsx
<AppIconPicker
  icons={icons}
  layout="list"
  previewShape="rounded"
  theme={{
    radii: { list: 10, preview: 10 },
    fonts: { rowLabel: { fontFamily: "Inter-Medium", fontSize: 15 } },
    light: { accent: "#0A84FF", accentText: "#0060DF", accentSoft: "rgba(10,132,255,0.1)" },
    dark: { accent: "#0A84FF", surface: "#1C1C1E", border: "#38383A" },
  }}
  styles={{ content: { marginHorizontal: 16 } }}
/>
```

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
