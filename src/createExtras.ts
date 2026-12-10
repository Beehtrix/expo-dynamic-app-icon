import type { DynamicAppIconApi } from "./api";
import { createUseAppIcon } from "./hooks/useAppIcon";
import { createUseAppIconPicker } from "./hooks/useAppIconPicker";
import { createUseIconSchedule } from "./hooks/useIconSchedule";
import { getIconPreview } from "./previews";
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
  // Icons without their own preview fall back to the plugin-generated ones
  // (registered by the generated previews module).
  const useAppIconPicker = createUseAppIconPicker(useAppIcon, {
    preview: getIconPreview,
  });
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
