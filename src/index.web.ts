import { IconError } from "./errors";
import {
  DEFAULT_ICON,
  normalizeSetAppIconArgs,
  normalizeThemeIconsArg,
  warnOnce,
} from "./shared";
import type {
  AppIconName,
  IconChangeEvent,
  IconChangeListener,
  IconChangeSubscription,
  IconName,
  IconState,
  SetAppIconOptions,
  SetThemeIconsInput,
  ThemeIcons,
  WebIconSource,
} from "./types";

export * from "./types";
export * from "./extras";
export { IconError, isIconError } from "./errors";
export {
  addIconPreviewsListener,
  getIconPreview,
  getIconPreviews,
  registerIconPreviews,
} from "./previews";

const STORAGE_KEY = "expo-dynamic-app-icon:icon";

type LinkRel = "icon" | "apple-touch-icon";
type ResolvedIcon = { favicon: string; appleTouchIcon?: string };

let icons: Record<string, ResolvedIcon> = {};
let current: string = DEFAULT_ICON;
/** The page's own links, captured before the first change. `null` = there was none. */
let originals: Partial<Record<LinkRel, string | null>> | null = null;
const listeners = new Set<IconChangeListener>();

function hasDocument() {
  return typeof document !== "undefined" && !!document.head;
}

function readStored(): string | null {
  try {
    return globalThis.localStorage?.getItem(STORAGE_KEY) ?? null;
  } catch {
    return null;
  }
}

function writeStored(name: string) {
  try {
    if (name === DEFAULT_ICON) globalThis.localStorage?.removeItem(STORAGE_KEY);
    else globalThis.localStorage?.setItem(STORAGE_KEY, name);
  } catch {
    // Private mode or storage disabled: the choice lasts for this page only.
  }
}

function resolveSource(name: string, source: WebIconSource): ResolvedIcon {
  if (typeof source === "string" && source) return { favicon: source };
  if (
    source &&
    typeof source === "object" &&
    typeof source.favicon === "string" &&
    source.favicon
  ) {
    return { favicon: source.favicon, appleTouchIcon: source.appleTouchIcon };
  }
  throw new IconError(
    "INVALID_ARGUMENT",
    `configureWebIcons: icon "${name}" needs a favicon URL or { favicon, appleTouchIcon? }.`,
  );
}

function findLinks(rel: LinkRel): HTMLLinkElement[] {
  return Array.from(
    document.head.querySelectorAll<HTMLLinkElement>("link"),
  ).filter((link) =>
    (link.getAttribute("rel") ?? "").toLowerCase().split(/\s+/).includes(rel),
  );
}

function captureOriginals() {
  if (originals) return;
  originals = {};
  for (const rel of ["icon", "apple-touch-icon"] as const) {
    const [link] = findLinks(rel);
    originals[rel] = link ? link.getAttribute("href") : null;
  }
}

function setLink(rel: LinkRel, href: string | null | undefined) {
  const links = findLinks(rel);
  if (href === null || href === undefined) {
    // Restore "no link": remove the ones this module added.
    for (const link of links) {
      if (link.dataset.expoDynamicAppIcon === "1") link.remove();
    }
    return;
  }
  if (links.length === 0) {
    const link = document.createElement("link");
    link.rel = rel;
    link.dataset.expoDynamicAppIcon = "1";
    document.head.appendChild(link);
    links.push(link);
  }
  for (const link of links) {
    link.href = href;
    // A stale `type` (for example image/svg+xml) would stop the new image loading.
    link.removeAttribute("type");
  }
}

function applyToDocument(name: string) {
  if (!hasDocument()) return;
  captureOriginals();
  if (name === DEFAULT_ICON) {
    setLink("icon", originals!.icon);
    setLink("apple-touch-icon", originals!["apple-touch-icon"]);
    return;
  }
  const icon = icons[name];
  setLink("icon", icon.favicon);
  setLink(
    "apple-touch-icon",
    icon.appleTouchIcon ?? originals!["apple-touch-icon"],
  );
}

function state(): IconState {
  const name = current as AppIconName;
  return {
    current: name,
    pending: null,
    pendingApply: null,
    selected: name,
    followingTheme: null,
  };
}

function emit() {
  const event: IconChangeEvent = { ...state(), type: "applied" };
  for (const listener of [...listeners]) {
    try {
      listener(event);
    } catch (error) {
      console.error(error);
    }
  }
}

/**
 * Register the favicon (and optional apple-touch-icon) for each icon name.
 * Call it once at startup, before `setAppIcon`. The last choice is kept in
 * `localStorage` and re-applied here on the next page load.
 */
export function configureWebIcons(
  map: Partial<Record<IconName, WebIconSource>>,
): void {
  const next: Record<string, ResolvedIcon> = {};
  for (const [name, source] of Object.entries(map ?? {})) {
    if (source === undefined) continue;
    next[name] = resolveSource(name, source as WebIconSource);
  }
  icons = next;

  const stored = readStored();
  if (stored && icons[stored] && stored !== current) {
    current = stored;
    applyToDocument(current);
  } else if (current !== DEFAULT_ICON && !icons[current]) {
    current = DEFAULT_ICON;
    applyToDocument(current);
  }
}

/** Switch the page's favicon. See the native docs for the full contract. */
export async function setAppIcon(
  name: IconName | "DEFAULT" | null,
  options?: SetAppIconOptions,
): Promise<AppIconName>;
/** @deprecated Pass an options object. */
export async function setAppIcon(
  name: IconName | "DEFAULT" | null,
  isInBackground: boolean,
): Promise<AppIconName>;
export async function setAppIcon(
  name: IconName | "DEFAULT" | null,
  options?: SetAppIconOptions | boolean,
): Promise<AppIconName> {
  const request = normalizeSetAppIconArgs(name, options);
  const target = request.name ?? DEFAULT_ICON;

  if (target !== DEFAULT_ICON && !icons[target]) {
    throw new IconError(
      "UNKNOWN_ICON",
      Object.keys(icons).length
        ? `No web icon named "${target}". Registered: ${Object.keys(icons).join(", ")}.`
        : `No web icons are registered. Call configureWebIcons({ ${JSON.stringify(target)}: "/icons/${target}.png" }) at startup.`,
    );
  }
  if (!hasDocument()) {
    warnOnce(
      "web-no-document",
      "There is no document (server rendering?), so the favicon was not changed.",
    );
    return current as AppIconName;
  }
  if (target === current) return current as AppIconName;

  current = target;
  writeStored(target);
  applyToDocument(target);
  emit();
  return current as AppIconName;
}

/** Android only: on web the argument is validated and nothing else happens. Resolves `null`. */
export async function setThemeIcons(
  icons: SetThemeIconsInput | null,
): Promise<ThemeIcons | null> {
  normalizeThemeIconsArg(icons);
  return null;
}

export async function getAppIcon(): Promise<AppIconName> {
  return current as AppIconName;
}

export async function getIconState(): Promise<IconState> {
  return state();
}

/** Names registered with {@link configureWebIcons}. */
export function getAvailableIcons(): IconName[] {
  return Object.keys(icons) as IconName[];
}

/** `true` in a browser once at least one icon is registered. */
export function isSupported(): boolean {
  return hasDocument() && Object.keys(icons).length > 0;
}

export function addIconChangeListener(
  listener: IconChangeListener,
): IconChangeSubscription {
  listeners.add(listener);
  return {
    remove: () => {
      listeners.delete(listener);
    },
  };
}

/** For tests only: forget registered icons and the current choice. */
export function __resetWebIconsForTests() {
  icons = {};
  current = DEFAULT_ICON;
  originals = null;
  listeners.clear();
}
