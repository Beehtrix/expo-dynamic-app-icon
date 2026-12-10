// The React layer bound to the Jest mock, so `useAppIcon` and
// `<AppIconPicker />` read and change the mock's in-memory state in tests.
// `mock.ts` re-exports this file.
import { createExtras } from "./createExtras";
import * as mock from "./mock";

export * from "./extrasShared";

const extras = createExtras(mock);

export const useAppIcon = extras.useAppIcon;
export const useAppIconPicker = extras.useAppIconPicker;
export const AppIconPicker = extras.AppIconPicker;
export const applyIconSchedule = extras.applyIconSchedule;
export const useIconSchedule = extras.useIconSchedule;
