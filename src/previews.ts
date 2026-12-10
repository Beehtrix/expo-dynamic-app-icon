// Registry of icon preview images. The plugin generates a module in the app
// (`expo-dynamic-app-icon-previews.ts` by default) that calls
// `registerIconPreviews` with a `require` per generated PNG; the picker reads
// them with `getIconPreview`. This file imports nothing from the package
// entry, so every entry (native, web, Jest mock) can re-export it.
import type { AppIconName, IconPreviews, IconPreviewSource } from "./types";

let previews: IconPreviews = {};
const listeners = new Set<(previews: IconPreviews) => void>();

/**
 * Register preview images for icons. The generated previews module calls it
 * when it is imported; call it yourself to add or replace previews. Entries
 * are merged into those registered before.
 */
export function registerIconPreviews(map: IconPreviews): void {
  previews = { ...previews, ...map };
  for (const listener of [...listeners]) listener(previews);
}

/** The registered preview for an icon (`"DEFAULT"` for the primary icon), or `undefined`. */
export function getIconPreview(
  name: AppIconName | null,
): IconPreviewSource | undefined {
  return previews[(name ?? "DEFAULT") as AppIconName];
}

/** Every registered preview, by icon name. */
export function getIconPreviews(): Readonly<IconPreviews> {
  return previews;
}

/**
 * Called whenever previews are registered, for UI that rendered before the
 * previews module was imported.
 */
export function addIconPreviewsListener(
  listener: (previews: Readonly<IconPreviews>) => void,
): { remove(): void } {
  listeners.add(listener);
  return {
    remove: () => {
      listeners.delete(listener);
    },
  };
}

/** For tests only: forget every registered preview. */
export function __resetIconPreviewsForTests(): void {
  previews = {};
  listeners.clear();
}
