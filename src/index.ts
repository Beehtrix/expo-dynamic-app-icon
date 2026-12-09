import ExpoDynamicAppIconModule from "./ExpoDynamicAppIconModule";
import { DynamicAppIconRegistry } from "./types";

export type IconName = DynamicAppIconRegistry["IconName"];

/**
 * Change the app icon. Pass `null` to switch back to the primary icon.
 *
 * Resolves with the icon name (or `"DEFAULT"`) when the change was applied (iOS)
 * or queued (Android), and with `false` when it failed. The reason for a failure
 * is logged with `console.warn`.
 */
export async function setAppIcon(
  name: IconName | null,
  isInBackground: boolean = true,
): Promise<IconName | "DEFAULT" | false> {
  try {
    return await ExpoDynamicAppIconModule.setAppIcon(name, isInBackground);
  } catch (error: any) {
    console.warn(
      `[expo-dynamic-app-icon] setAppIcon(${JSON.stringify(name)}) failed: ${error?.message ?? error}`,
    );
    return false;
  }
}

export async function getAppIcon(): Promise<IconName | "DEFAULT"> {
  return ExpoDynamicAppIconModule.getAppIcon();
}
