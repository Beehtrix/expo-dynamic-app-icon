import type { DynamicAppIconApi } from "./api";
import { createUseAppIcon } from "./hooks/useAppIcon";
import { createUseAppIconPicker } from "./hooks/useAppIconPicker";
import { createUseIconSchedule } from "./hooks/useIconSchedule";
import { createApplyIconSchedule } from "./schedule";
import { createAppIconPicker } from "./ui/AppIconPicker";

/**
 * Build the hooks, the picker and `applyIconSchedule` on top of an icon API.
 * The API object is only read inside the returned functions, never at module
 * load, so it may be a module namespace that is still loading (the package
 * entry imports this file and this file imports the entry).
 */
export function createExtras(api: DynamicAppIconApi) {
  const useAppIcon = createUseAppIcon(api);
  // Second argument: package defaults, e.g. `{ preview: api.getIconPreview }`
  // once plugin-generated previews exist.
  const useAppIconPicker = createUseAppIconPicker(useAppIcon);
  const applyIconSchedule = createApplyIconSchedule(api);
  const useIconSchedule = createUseIconSchedule(applyIconSchedule);
  const AppIconPicker = createAppIconPicker(useAppIconPicker);
  return {
    useAppIcon,
    useAppIconPicker,
    applyIconSchedule,
    useIconSchedule,
    AppIconPicker,
  };
}
