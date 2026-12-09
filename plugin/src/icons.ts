import * as fs from "fs";
import * as path from "path";

export const LOG_PREFIX = "[expo-dynamic-app-icon]";

export type IosIconSet =
  | string
  | { light: string; dark?: string; tinted?: string };

export type AndroidAdaptiveIconConfig = {
  foregroundImage: string;
  backgroundColor: string;
};

export type AndroidIconSet = string | AndroidAdaptiveIconConfig;

export type IconSetProps = {
  ios?: IosIconSet;
  android?: AndroidIconSet;
};

export type IconSet = Record<string, IconSetProps>;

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

/**
 * Normalise the plugin props into an icon set. Only the object form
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
          `They are used in Android component and resource names and iOS asset names, so characters such as spaces, dashes and dots break the build. ` +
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
  if (android && typeof android === "object" && !Array.isArray(android)) {
    const adaptive = android as Record<string, unknown>;
    if (
      typeof adaptive.foregroundImage !== "string" ||
      !adaptive.foregroundImage
    ) {
      throw new DynamicAppIconConfigError(
        `Icon "${name}": the "android" object needs a "foregroundImage" path.`,
      );
    }
    if (
      typeof adaptive.backgroundColor !== "string" ||
      !ADAPTIVE_COLOR_PATTERN.test(adaptive.backgroundColor)
    ) {
      throw new DynamicAppIconConfigError(
        `Icon "${name}" has invalid backgroundColor "${String(adaptive.backgroundColor)}". Use a hex color such as "#FFFFFF" or "#FF000000".`,
      );
    }
    return;
  }
  throw new DynamicAppIconConfigError(
    `Icon "${name}": "android" must be an image path or an object with "foregroundImage" and "backgroundColor".`,
  );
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
