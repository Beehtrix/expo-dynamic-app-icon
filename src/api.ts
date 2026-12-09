import type {
  AppIconName,
  IconChangeListener,
  IconChangeSubscription,
  IconName,
  IconState,
  SetAppIconOptions,
} from "./types";

/**
 * The core functions the hooks, the picker and schedules are built on. The
 * package binds them to the native module (`src/extras.ts`) and to the Jest
 * mock (`src/mockExtras.ts`), so `useAppIcon` and `<AppIconPicker />` work
 * the same way in an app and in your tests.
 */
export interface DynamicAppIconApi {
  setAppIcon(
    name: IconName | "DEFAULT" | null,
    options?: SetAppIconOptions,
  ): Promise<AppIconName>;
  getIconState(): Promise<IconState>;
  getAvailableIcons(): IconName[];
  isSupported(): boolean;
  addIconChangeListener(listener: IconChangeListener): IconChangeSubscription;
}
