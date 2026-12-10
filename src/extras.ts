// The React layer of the package: `useAppIcon`, `useAppIconPicker`,
// `<AppIconPicker />` and icon
// schedules, bound to the native module. Re-exported from the package entry.
import { createExtras } from "./createExtras";
import * as core from "./index";

export * from "./extrasShared";

const extras = createExtras(core);

/** See {@link createExtras}: the app icon as React state, with an optimistic `setIcon`. */
export const useAppIcon = extras.useAppIcon;
/** Headless picker: items with state and accessibility props, `select` with an `onBeforeChange` gate. */
export const useAppIconPicker = extras.useAppIconPicker;
/** Drop-in icon picker built on `useAppIconPicker`, with parts (`AppIconPicker.Root`, `.Item`, ...) for your own layout. */
export const AppIconPicker = extras.AppIconPicker;
/** Switch to the icon of the first active schedule rule, if it differs from the selected icon. */
export const applyIconSchedule = extras.applyIconSchedule;
/** Apply an icon schedule on mount and whenever the app returns to the foreground. */
export const useIconSchedule = extras.useIconSchedule;
