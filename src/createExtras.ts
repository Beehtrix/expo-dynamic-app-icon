import type { DynamicAppIconApi } from "./api";
import { createUseAppIcon } from "./hooks/useAppIcon";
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
  const applyIconSchedule = createApplyIconSchedule(api);
  const useIconSchedule = createUseIconSchedule(applyIconSchedule);
  const AppIconPicker = createAppIconPicker(useAppIcon);
  return { useAppIcon, applyIconSchedule, useIconSchedule, AppIconPicker };
}
