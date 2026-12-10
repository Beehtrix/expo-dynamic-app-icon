import * as fs from "fs";
import * as path from "path";

export const LOG_PREFIX = "[expo-dynamic-app-icon]";

export type IosIconSet =
  | string
  | { light: string; dark?: string; tinted?: string }
  /**
   * An Icon Composer `.icon` folder (Liquid Glass, iOS 26+). Xcode 26.4+
   * compiles it and generates flat light/dark/tinted fallbacks for older iOS.
   * A path string ending in `.icon` works too.
   */
  | { icon: string };

export type AndroidAdaptiveIconConfig = {
  /** Foreground layer (108dp canvas, artwork inside the central 66dp). */
  foregroundImage: string;
  /** Background colour. Required unless `backgroundImage` is set. */
  backgroundColor?: string;
  /** Background layer image, drawn instead of `backgroundColor`. */
  backgroundImage?: string;
  /** Themed-icon layer for Android 13+: a white silhouette on transparency. */
  monochromeImage?: string;
  /** Launcher label while this icon is active. Default: the app name. */
  label?: string;
};

export type AndroidIconSet = string | AndroidAdaptiveIconConfig;

export type IconSetProps = {
  ios?: IosIconSet;
  android?: AndroidIconSet;
  /**
   * Image for the generated picker preview, instead of one rendered from the
   * icon art. Needed for `.icon` alternates when Xcode's `ictool` is not
   * available at prebuild (for example on Linux).
   */
  preview?: string;
};

export type IconSet = Record<string, IconSetProps>;

/** Plugin options in the 4.0 form: icons plus platform options. */
export type DynamicAppIconOptions = {
  icons: IconSet;
  ios?: {
    /**
     * Compile in the private, alert-free iOS API (`_setAlternateIconName`).
     * App Review guideline 2.5.1 allows public APIs only, and users report
     * the alert appears on iOS 26.1+ anyway. Default: `false`.
     */
    allowSilent?: boolean;
  };
  android?: {
    /**
     * Names of icons you removed or renamed. Their launcher aliases are kept
     * (with the primary icon) so users who had them selected keep a launcher
     * entry, and are moved to the primary icon in the background.
     */
    retiredIcons?: string[];
    /** Move dynamic and pinned shortcuts to the new launcher entry on a switch. Default: `true`. */
    moveShortcuts?: boolean;
    /**
     * Follow the system dark theme: the launcher shows `dark` while the
     * system theme is dark and `light` (default: the primary icon) otherwise.
     * Names are icons with an `android` entry, or `"DEFAULT"`. The change is
     * applied when the user leaves the app, like `apply: "background"`. Apps
     * can turn it off or change it at runtime with `setThemeIcons`.
     */
    followSystemTheme?: ThemeIconsOption;
  };
  /**
   * Generate a small PNG preview of every icon (and the primary icon) at
   * prebuild, plus a module that registers them for the picker. `false`
   * turns it off. Default: on, module `"expo-dynamic-app-icon-previews.ts"`,
   * 192 px.
   */
  previews?: false | PreviewsOption;
  /**
   * Where to write the generated `IconName` types, relative to the project
   * root, or `false` to skip. Default: `"expo-dynamic-app-icon-env.d.ts"`.
   */
  typesFile?: string | false;
};

export type ThemeIconsOption = {
  /** Icon while the system theme is light. `"DEFAULT"` or `null` = the primary icon (default). */
  light?: string | null;
  /** Icon while the system theme is dark. `"DEFAULT"` or `null` = the primary icon. */
  dark: string | null;
};

export type PreviewsOption = {
  /**
   * Path of the generated module, relative to the project root, ending in
   * `.ts`, `.tsx`, `.js` or `.jsx`. Default:
   * `"expo-dynamic-app-icon-previews.ts"`.
   */
  module?: string;
  /** Edge length of each preview in pixels (48-1024). Default: `192`. */
  size?: number;
};

/** Everything the plugin accepts: the 4.0 form or a plain map of icons. */
export type PluginProps = DynamicAppIconOptions | IconSet;

export type ResolvedOptions = {
  icons: IconSet;
  allowSilent: boolean;
  retiredIcons: string[];
  moveShortcuts: boolean;
  typesFile: string | false;
  /** `android.followSystemTheme` with names normalised (`"DEFAULT"` for the primary icon). */
  followSystemTheme: { light: string; dark: string } | null;
  previews: false | { module: string; size: number };
};

export const DEFAULT_TYPES_FILE = "expo-dynamic-app-icon-env.d.ts";
export const DEFAULT_PREVIEWS_MODULE = "expo-dynamic-app-icon-previews.ts";
export const DEFAULT_PREVIEW_SIZE = 192;
const DEFAULT_PREVIEWS = {
  module: DEFAULT_PREVIEWS_MODULE,
  size: DEFAULT_PREVIEW_SIZE,
};
const OPTION_KEYS = ["icons", "ios", "android", "typesFile", "previews"];
const ANDROID_OPTION_KEYS = [
  "retiredIcons",
  "moveShortcuts",
  "followSystemTheme",
];

/** Valid icon keys: an ASCII letter followed by letters, digits or underscores. */
export const ICON_NAME_PATTERN = /^[A-Za-z][A-Za-z0-9_]*$/;

/**
 * Names that can never be used as icon keys (compared case-insensitively).
 * `DEFAULT` is the value `getAppIcon()` returns for the primary icon, so a key
 * with that name could never be told apart from the default icon.
 */
export const RESERVED_ICON_NAMES = ["default"];

export class DynamicAppIconConfigError extends Error {
  constructor(message: string) {
    super(`${LOG_PREFIX} ${message}`);
    this.name = "DynamicAppIconConfigError";
  }
}

const ADAPTIVE_COLOR_PATTERN =
  /^#(?:[0-9A-Fa-f]{3}|[0-9A-Fa-f]{4}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})$/;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

/**
 * `true` when `value` is a single icon entry such as `{ ios: "a.png" }`: only
 * `ios` / `android` keys whose values are an image path or a variant object
 * (`{ light }` / `{ foregroundImage }`). A map of icons never matches, because
 * its values are icon entries themselves.
 */
export function looksLikeIconEntry(value: unknown): boolean {
  if (!isPlainObject(value)) return false;
  const keys = Object.keys(value).filter((key) => key !== "preview");
  if (
    !keys.length ||
    !keys.every((key) => key === "ios" || key === "android") ||
    (value.preview !== undefined && typeof value.preview !== "string")
  ) {
    return false;
  }
  return keys.every((key) => {
    const entry = value[key];
    return (
      typeof entry === "string" ||
      (isPlainObject(entry) && ("light" in entry || "foregroundImage" in entry))
    );
  });
}

/**
 * `true` when the props use the 4.0 form `{ icons: { ... }, ios?, android? }`
 * rather than a plain map of icons. A 3.x map with an icon named `icons` is
 * told apart because its `icons` value is an icon entry, not a map.
 */
export function isOptionsForm(props: unknown): props is DynamicAppIconOptions {
  return (
    isPlainObject(props) &&
    isPlainObject(props.icons) &&
    !looksLikeIconEntry(props.icons)
  );
}

/** Normalise the plugin props (either form) and validate the platform options. */
export function resolveOptions(props: unknown): ResolvedOptions {
  if (!isOptionsForm(props)) {
    return {
      icons: resolveIcons(props),
      allowSilent: false,
      retiredIcons: [],
      moveShortcuts: true,
      typesFile: DEFAULT_TYPES_FILE,
      followSystemTheme: null,
      previews: { ...DEFAULT_PREVIEWS },
    };
  }
  for (const key of Object.keys(props)) {
    if (!OPTION_KEYS.includes(key)) {
      throw new DynamicAppIconConfigError(
        `Unknown plugin option "${key}". With the "icons" form, put every icon inside "icons"; other keys are ${OPTION_KEYS.filter(
          (k) => k !== "icons",
        )
          .map((k) => `"${k}"`)
          .join(", ")}.`,
      );
    }
  }
  const ios = props.ios ?? {};
  const android = props.android ?? {};
  if (!isPlainObject(ios) || !isPlainObject(android)) {
    throw new DynamicAppIconConfigError(
      'The "ios" and "android" plugin options must be objects.',
    );
  }
  if (ios.allowSilent !== undefined && typeof ios.allowSilent !== "boolean") {
    throw new DynamicAppIconConfigError(
      '"ios.allowSilent" must be true or false.',
    );
  }
  if (
    android.moveShortcuts !== undefined &&
    typeof android.moveShortcuts !== "boolean"
  ) {
    throw new DynamicAppIconConfigError(
      '"android.moveShortcuts" must be true or false.',
    );
  }
  const retired = android.retiredIcons ?? [];
  if (
    !Array.isArray(retired) ||
    !retired.every((name) => typeof name === "string")
  ) {
    throw new DynamicAppIconConfigError(
      '"android.retiredIcons" must be an array of icon names.',
    );
  }
  const typesFile = props.typesFile ?? DEFAULT_TYPES_FILE;
  if (
    typesFile !== false &&
    (typeof typesFile !== "string" || !typesFile.endsWith(".d.ts"))
  ) {
    throw new DynamicAppIconConfigError(
      '"typesFile" must be a path ending in ".d.ts", or false.',
    );
  }
  for (const key of Object.keys(android)) {
    if (!ANDROID_OPTION_KEYS.includes(key)) {
      throw new DynamicAppIconConfigError(
        `Unknown option "android.${key}". Supported: ${ANDROID_OPTION_KEYS.join(", ")}.`,
      );
    }
  }
  return {
    icons: props.icons,
    allowSilent: ios.allowSilent === true,
    retiredIcons: retired,
    moveShortcuts: android.moveShortcuts !== false,
    typesFile,
    followSystemTheme: resolveFollowSystemTheme(android.followSystemTheme),
    previews: resolvePreviews(props.previews),
  };
}

/** Normalise `android.followSystemTheme` (shape only; names are checked by {@link validateFollowSystemTheme}). */
function resolveFollowSystemTheme(
  value: unknown,
): { light: string; dark: string } | null {
  if (value === undefined || value === null || value === false) return null;
  const shape =
    '"android.followSystemTheme" must be { "light"?: "<icon>" | "DEFAULT" | null, "dark": "<icon>" | "DEFAULT" | null }.';
  if (!isPlainObject(value)) throw new DynamicAppIconConfigError(shape);
  for (const key of Object.keys(value)) {
    if (key !== "light" && key !== "dark") {
      throw new DynamicAppIconConfigError(
        `Unknown key "${key}" in "android.followSystemTheme". ${shape}`,
      );
    }
  }
  if (!("dark" in value)) {
    throw new DynamicAppIconConfigError(
      `"android.followSystemTheme" needs a "dark" icon. ${shape}`,
    );
  }
  // `null` means the primary icon, like "DEFAULT".
  const name = (key: "light" | "dark") => {
    const raw = value[key] ?? "DEFAULT";
    if (typeof raw !== "string" || !raw) {
      throw new DynamicAppIconConfigError(
        `"android.followSystemTheme.${key}" must be an icon name or "DEFAULT". ${shape}`,
      );
    }
    return raw.toLowerCase() === "default" ? "DEFAULT" : raw;
  };
  const light = name("light");
  const dark = name("dark");
  if (light === dark) {
    throw new DynamicAppIconConfigError(
      `"android.followSystemTheme" uses "${light}" for both themes, so it would never change the icon. Pick a different "dark" icon.`,
    );
  }
  return { light, dark };
}

/** Normalise the `previews` option. */
function resolvePreviews(
  value: unknown,
): false | { module: string; size: number } {
  if (value === false) return false;
  if (value === undefined || value === true) return { ...DEFAULT_PREVIEWS };
  if (!isPlainObject(value)) {
    throw new DynamicAppIconConfigError(
      '"previews" must be false or { "module"?: string, "size"?: number }.',
    );
  }
  for (const key of Object.keys(value)) {
    if (key !== "module" && key !== "size") {
      throw new DynamicAppIconConfigError(
        `Unknown key "${key}" in "previews". Supported: "module", "size".`,
      );
    }
  }
  const module = value.module ?? DEFAULT_PREVIEWS_MODULE;
  if (
    typeof module !== "string" ||
    module.endsWith(".d.ts") ||
    !/\.(ts|tsx|js|jsx)$/.test(module) ||
    path.isAbsolute(module)
  ) {
    throw new DynamicAppIconConfigError(
      '"previews.module" must be a path relative to the project root ending in ".ts", ".tsx", ".js" or ".jsx".',
    );
  }
  const size = value.size ?? DEFAULT_PREVIEW_SIZE;
  if (
    typeof size !== "number" ||
    !Number.isInteger(size) ||
    size < 48 ||
    size > 1024
  ) {
    throw new DynamicAppIconConfigError(
      '"previews.size" must be a whole number of pixels from 48 to 1024.',
    );
  }
  return { module, size };
}

/**
 * Check that the theme icons exist on Android: `"DEFAULT"` or an icon with
 * an `android` entry.
 */
export function validateFollowSystemTheme(
  theme: { light: string; dark: string } | null,
  icons: IconSet,
) {
  if (!theme) return;
  const android = getAndroidIconNames(icons);
  for (const key of ["light", "dark"] as const) {
    const name = theme[key];
    if (name === "DEFAULT" || android.includes(name)) continue;
    throw new DynamicAppIconConfigError(
      icons[name]
        ? `"android.followSystemTheme.${key}" is "${name}", which has no "android" entry. Add one, or pick another icon.`
        : `"android.followSystemTheme.${key}" is "${name}", which is not an icon. Use "DEFAULT" or one of: ${android.join(", ") || "(no Android icons)"}.`,
    );
  }
}

/**
 * Normalise a plain map of icons. Only the object form
 * (`{ [name]: { ios?, android? } }`) is supported.
 */
export function resolveIcons(props: unknown): IconSet {
  if (props === undefined || props === null) {
    return {};
  }
  if (Array.isArray(props)) {
    throw new DynamicAppIconConfigError(
      "The array form of the plugin options is not supported. " +
        "Pass an object instead, for example: " +
        '["@howincodes/expo-dynamic-app-icon", { "red": { "ios": "./assets/red.png", "android": "./assets/red.png" } }]',
    );
  }
  if (typeof props !== "object") {
    throw new DynamicAppIconConfigError(
      `Plugin options must be an object of icons, received ${typeof props}.`,
    );
  }
  return props as IconSet;
}

/**
 * Validate icon names and per-icon options. Throws a
 * `DynamicAppIconConfigError` on anything that would produce a broken build or
 * an icon that cannot be selected at runtime.
 */
export function validateIcons(icons: IconSet): void {
  const seen = new Map<string, string>();

  for (const [name, icon] of Object.entries(icons)) {
    if (!ICON_NAME_PATTERN.test(name)) {
      throw new DynamicAppIconConfigError(
        `Invalid icon name "${name}". Icon names must start with a letter and contain only letters, digits and underscores (${ICON_NAME_PATTERN}). ` +
          `Names become part of Android component and resource names and iOS asset names, where other characters are not safe. ` +
          `Rename it, for example to "${suggestName(name)}".`,
      );
    }

    if (RESERVED_ICON_NAMES.includes(name.toLowerCase())) {
      throw new DynamicAppIconConfigError(
        `Icon name "${name}" is reserved. "DEFAULT" is what getAppIcon() returns for the primary icon; use setAppIcon(null) to switch back to it, and give alternate icons another name.`,
      );
    }

    const folded = name.toLowerCase();
    const other = seen.get(folded);
    if (other !== undefined) {
      throw new DynamicAppIconConfigError(
        `Icon names "${other}" and "${name}" differ only by letter case. Android resource names and case-insensitive file systems treat them as the same icon. Rename one of them.`,
      );
    }
    seen.set(folded, name);

    if (icon === null || typeof icon !== "object" || Array.isArray(icon)) {
      throw new DynamicAppIconConfigError(
        `Icon "${name}" must be an object with an "ios" and/or "android" entry.`,
      );
    }

    if (icon.ios === undefined && icon.android === undefined) {
      throw new DynamicAppIconConfigError(
        `Icon "${name}" has neither an "ios" nor an "android" entry.`,
      );
    }

    if (
      icon.preview !== undefined &&
      (typeof icon.preview !== "string" || !icon.preview)
    ) {
      throw new DynamicAppIconConfigError(
        `Icon "${name}": "preview" must be an image path.`,
      );
    }

    if (icon.ios !== undefined) {
      validateIosEntry(name, icon.ios);
    }
    if (icon.android !== undefined) {
      validateAndroidEntry(name, icon.android);
    }
  }
}

function validateIosEntry(name: string, ios: unknown) {
  if (typeof ios === "string") {
    if (!ios) {
      throw new DynamicAppIconConfigError(
        `Icon "${name}" has an empty "ios" path.`,
      );
    }
    return;
  }
  if (isPlainObject(ios) && "icon" in ios) {
    if (Object.keys(ios).length !== 1) {
      throw new DynamicAppIconConfigError(
        `Icon "${name}": an iOS "icon" (.icon file) cannot be combined with "light", "dark" or "tinted". Xcode generates the flat fallbacks from the .icon itself.`,
      );
    }
    if (typeof ios.icon !== "string" || !/\.icon\/?$/.test(ios.icon)) {
      throw new DynamicAppIconConfigError(
        `Icon "${name}": the iOS "icon" must be the path of an Icon Composer folder ending in ".icon".`,
      );
    }
    return;
  }
  if (ios && typeof ios === "object" && !Array.isArray(ios)) {
    const variants = ios as Record<string, unknown>;
    if (typeof variants.light !== "string" || !variants.light) {
      throw new DynamicAppIconConfigError(
        `Icon "${name}": the "ios" object needs a "light" image path.`,
      );
    }
    for (const key of Object.keys(variants)) {
      if (!["light", "dark", "tinted"].includes(key)) {
        throw new DynamicAppIconConfigError(
          `Icon "${name}": unknown iOS variant "${key}". Supported variants are "light", "dark" and "tinted".`,
        );
      }
      if (typeof variants[key] !== "string" || !variants[key]) {
        throw new DynamicAppIconConfigError(
          `Icon "${name}": the iOS "${key}" variant must be an image path.`,
        );
      }
    }
    return;
  }
  throw new DynamicAppIconConfigError(
    `Icon "${name}": "ios" must be an image path or an object with "light", "dark" and "tinted" image paths.`,
  );
}

function validateAndroidEntry(name: string, android: unknown) {
  if (typeof android === "string") {
    if (!android) {
      throw new DynamicAppIconConfigError(
        `Icon "${name}" has an empty "android" path.`,
      );
    }
    return;
  }
  if (isPlainObject(android)) {
    const adaptive = android;
    const known = [
      "foregroundImage",
      "backgroundColor",
      "backgroundImage",
      "monochromeImage",
      "label",
    ];
    for (const key of Object.keys(adaptive)) {
      if (!known.includes(key)) {
        throw new DynamicAppIconConfigError(
          `Icon "${name}": unknown Android option "${key}". Supported: ${known.join(", ")}.`,
        );
      }
    }
    if (
      typeof adaptive.foregroundImage !== "string" ||
      !adaptive.foregroundImage
    ) {
      throw new DynamicAppIconConfigError(
        `Icon "${name}": the "android" object needs a "foregroundImage" path.`,
      );
    }
    for (const key of ["backgroundImage", "monochromeImage"]) {
      if (
        adaptive[key] !== undefined &&
        (typeof adaptive[key] !== "string" || !adaptive[key])
      ) {
        throw new DynamicAppIconConfigError(
          `Icon "${name}": "${key}" must be an image path.`,
        );
      }
    }
    if (adaptive.backgroundColor === undefined) {
      if (adaptive.backgroundImage === undefined) {
        throw new DynamicAppIconConfigError(
          `Icon "${name}": the "android" object needs a "backgroundColor" (or a "backgroundImage").`,
        );
      }
    } else if (
      typeof adaptive.backgroundColor !== "string" ||
      !ADAPTIVE_COLOR_PATTERN.test(adaptive.backgroundColor)
    ) {
      throw new DynamicAppIconConfigError(
        `Icon "${name}" has invalid backgroundColor "${String(adaptive.backgroundColor)}". Use a hex color such as "#FFFFFF" or "#FF000000".`,
      );
    }
    if (
      adaptive.label !== undefined &&
      (typeof adaptive.label !== "string" || !adaptive.label.trim())
    ) {
      throw new DynamicAppIconConfigError(
        `Icon "${name}": "label" must be a non-empty string.`,
      );
    }
    return;
  }
  throw new DynamicAppIconConfigError(
    `Icon "${name}": "android" must be an image path or an object with "foregroundImage" and "backgroundColor".`,
  );
}

/** Validate `android.retiredIcons` against the configured icons. */
export function validateRetiredIcons(retired: string[], icons: IconSet) {
  const active = new Set(Object.keys(icons).map((name) => name.toLowerCase()));
  for (const name of retired) {
    if (
      !ICON_NAME_PATTERN.test(name) ||
      RESERVED_ICON_NAMES.includes(name.toLowerCase())
    ) {
      throw new DynamicAppIconConfigError(
        `"android.retiredIcons" contains "${name}", which is not a valid icon name.`,
      );
    }
    if (active.has(name.toLowerCase())) {
      throw new DynamicAppIconConfigError(
        `"${name}" is both an icon and in "android.retiredIcons". Remove it from one of them.`,
      );
    }
  }
}

function suggestName(name: string): string {
  const cleaned = name.replace(/[^A-Za-z0-9_]+/g, "_").replace(/^_+|_+$/g, "");
  if (!cleaned) return "myIcon";
  return /^[A-Za-z]/.test(cleaned) ? cleaned : `icon_${cleaned}`;
}

/** Keys that have an iOS entry, in config order. */
export function getIosIconNames(icons: IconSet): string[] {
  return Object.keys(icons).filter((name) => icons[name].ios !== undefined);
}

/** Keys that have an Android entry, in config order. */
export function getAndroidIconNames(icons: IconSet): string[] {
  return Object.keys(icons).filter((name) => icons[name].android !== undefined);
}

/** Lower-case resource-safe form of an icon key (keys are validated first). */
export function getAndroidResourceName(name: string): string {
  return name.toLowerCase();
}

export function resolveImagePath(
  projectRoot: string,
  imagePath: string,
  iconKey: string,
  platform: "ios" | "android",
): string {
  const resolvedPath = path.resolve(projectRoot, imagePath);
  if (!fs.existsSync(resolvedPath)) {
    throw new DynamicAppIconConfigError(
      `Icon "${iconKey}" references image "${imagePath}" for ${platform} which does not exist. Resolved path: ${resolvedPath}`,
    );
  }
  return resolvedPath;
}

/** The `.icon` folder path of an iOS entry, or `null` for PNG icons. */
export function getGlassIconPath(ios: IosIconSet | undefined): string | null {
  if (typeof ios === "string") return /\.icon\/?$/.test(ios) ? ios : null;
  if (ios && typeof ios === "object" && "icon" in ios) return ios.icon;
  return null;
}
