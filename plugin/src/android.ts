import { compositeImagesAsync, generateImageAsync } from "@expo/image-utils";
import type { AndroidConfig as ExpoAndroidConfig } from "expo/config-plugins";
import * as fs from "fs";
import * as path from "path";

import {
  AndroidConfig,
  ConfigPlugin,
  withAndroidManifest,
  withDangerousMod,
} from "./configPlugins";
import {
  AndroidAdaptiveIconConfig,
  DynamicAppIconConfigError,
  IconSet,
  getAndroidIconNames,
  getAndroidResourceName,
  resolveImagePath,
} from "./icons";

type AndroidManifest = ExpoAndroidConfig.Manifest.AndroidManifest;

export const ANDROID_RES_PATH = ["app", "src", "main", "res"];

/** Density folders with the scale factor of each (mdpi = 1). */
export const ANDROID_DENSITIES: { folder: string; scale: number }[] = [
  { folder: "mipmap-mdpi", scale: 1 },
  { folder: "mipmap-hdpi", scale: 1.5 },
  { folder: "mipmap-xhdpi", scale: 2 },
  { folder: "mipmap-xxhdpi", scale: 3 },
  { folder: "mipmap-xxxhdpi", scale: 4 },
];
export const ANDROID_MIPMAP_FOLDERS = ANDROID_DENSITIES.map((d) => d.folder);
/** Launcher icon size (legacy / pre-API 26 icons). */
const LAUNCHER_DP = 48;
/** Adaptive icon layer size. */
const ADAPTIVE_LAYER_DP = 108;

/** File name prefix for single-image (legacy) icons written by this plugin. */
export const LEGACY_PREFIX = "ic_launcher_dynamic_";
/** File name prefix for adaptive icon files written by this plugin. */
export const ADAPTIVE_PREFIX = "ic_launcher_adaptive_";

/** Manifest `<meta-data>` names read by the native module. */
export const META_DATA = {
  mainActivity: "expo.modules.dynamicappicon.MAIN_ACTIVITY",
  aliasPrefix: "expo.modules.dynamicappicon.ALIAS_PREFIX",
  icons: "expo.modules.dynamicappicon.ICONS",
  retired: "expo.modules.dynamicappicon.RETIRED_ICONS",
  moveShortcuts: "expo.modules.dynamicappicon.MOVE_SHORTCUTS",
  themeLight: "expo.modules.dynamicappicon.THEME_LIGHT",
  themeDark: "expo.modules.dynamicappicon.THEME_DARK",
};

const LAUNCHER_ACTION = "android.intent.action.MAIN";
const LAUNCHER_CATEGORIES = [
  "android.intent.category.LAUNCHER",
  "android.intent.category.LEANBACK_LAUNCHER",
];
const STATIC_SHORTCUTS_META = "android.app.shortcuts";

/**
 * Alias names are `<package>.MainActivity<Key>`, the same as in 3.x. Android
 * keeps each component's enabled state across app updates by name, so these
 * names must never change: renaming an icon key renames its alias.
 */
export function getAliasPrefix(packageName: string): string {
  return `${packageName}.MainActivity`;
}

export function getDefaultAliasName(packageName: string): string {
  return `${getAliasPrefix(packageName)}Default`;
}

export function getIconResources(name: string, icon: IconSet[string]) {
  const res = getAndroidResourceName(name);
  if (typeof icon.android === "object") {
    return {
      icon: `@mipmap/${ADAPTIVE_PREFIX}${res}`,
      roundIcon: `@mipmap/${ADAPTIVE_PREFIX}${res}_round`,
    };
  }
  return {
    icon: `@mipmap/${LEGACY_PREFIX}${res}`,
    roundIcon: `@mipmap/${LEGACY_PREFIX}${res}_round`,
  };
}

function names(items: any[] | undefined): string[] {
  return (items ?? [])
    .map((item) => item?.$?.["android:name"])
    .filter((name): name is string => typeof name === "string");
}

export function isLauncherIntentFilter(filter: any): boolean {
  const actions = names(filter?.action);
  const categories = names(filter?.category);
  return (
    actions.includes(LAUNCHER_ACTION) &&
    categories.some((category) => LAUNCHER_CATEGORIES.includes(category))
  );
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

export type AliasOptions = {
  packageName: string;
  appName?: string;
  retiredIcons?: string[];
  moveShortcuts?: boolean;
  /** `android.followSystemTheme`, already validated and normalised. */
  followSystemTheme?: { light: string; dark: string } | null;
};

/** `true` for alias names this plugin owns (Default, icon keys, retired keys). */
function isOwnAlias(aliasName: string, prefix: string) {
  if (!aliasName.startsWith(prefix)) return false;
  return /^[A-Za-z0-9_]+$/.test(aliasName.slice(prefix.length));
}

/**
 * Rewrite the launcher setup in the manifest:
 *
 * - The MAIN/LAUNCHER intent filter moves from `MainActivity` to a
 *   `<package>.MainActivityDefault` alias. `MainActivity` keeps every other
 *   intent filter (deep links), stays enabled, and is never toggled.
 * - One disabled alias per Android icon (`<package>.MainActivity<Key>`) with
 *   only the launcher filter, its icon and its label. Deep links keep going to
 *   `MainActivity`, so they resolve to exactly one component.
 * - One disabled alias per retired icon name, with the primary icon.
 * - `<meta-data>` that lists the icons for the native module.
 *
 * Running it again on its own output gives the same manifest.
 */
export function setIconActivityAliases(
  manifest: AndroidManifest,
  icons: IconSet,
  options: AliasOptions,
): AndroidManifest {
  const mainApplication: any =
    AndroidConfig.Manifest.getMainApplicationOrThrow(manifest);
  const mainActivity: any =
    AndroidConfig.Manifest.getMainActivityOrThrow(manifest);

  const prefix = getAliasPrefix(options.packageName);
  const defaultAliasName = getDefaultAliasName(options.packageName);
  const existing: any[] = mainApplication["activity-alias"] ?? [];
  const previousDefault = existing.find(
    (alias) => alias?.$?.["android:name"] === defaultAliasName,
  );

  // 1. Take the launcher filter(s) off MainActivity.
  const activityFilters: any[] = mainActivity["intent-filter"] ?? [];
  const launcherFilters = activityFilters.filter(isLauncherIntentFilter);
  const otherFilters = activityFilters.filter(
    (filter) => !isLauncherIntentFilter(filter),
  );
  if (otherFilters.length) {
    mainActivity["intent-filter"] = otherFilters;
  } else {
    delete mainActivity["intent-filter"];
  }
  const launcherTemplate: any[] = launcherFilters.length
    ? launcherFilters
    : (previousDefault?.["intent-filter"] ?? []).filter(isLauncherIntentFilter)
          .length
      ? previousDefault["intent-filter"].filter(isLauncherIntentFilter)
      : [
          {
            action: [{ $: { "android:name": LAUNCHER_ACTION } }],
            category: [
              { $: { "android:name": "android.intent.category.LAUNCHER" } },
            ],
          },
        ];

  // Static shortcuts are only published for launcher components.
  const shortcutsMeta = (mainActivity["meta-data"] ?? []).filter(
    (item: any) => item?.$?.["android:name"] === STATIC_SHORTCUTS_META,
  );

  // 2. Drop aliases from earlier runs (user-authored aliases with other names stay).
  const kept = existing.filter(
    (alias) => !isOwnAlias(alias?.$?.["android:name"] ?? "", prefix),
  );

  const label =
    mainActivity.$?.["android:label"] ||
    mainApplication.$?.["android:label"] ||
    options.appName ||
    "";
  const defaultIcon =
    mainActivity.$?.["android:icon"] ||
    mainApplication.$?.["android:icon"] ||
    previousDefault?.$?.["android:icon"];
  const defaultRoundIcon =
    mainActivity.$?.["android:roundIcon"] ||
    mainApplication.$?.["android:roundIcon"] ||
    previousDefault?.$?.["android:roundIcon"];

  const makeAlias = (
    name: string,
    enabled: boolean,
    attributes: Record<string, string | undefined>,
  ) => {
    const $: Record<string, string> = {
      "android:name": name,
      "android:enabled": enabled ? "true" : "false",
      "android:exported": "true",
      "android:targetActivity": ".MainActivity",
    };
    for (const [key, value] of Object.entries(attributes)) {
      if (value) $[key] = value;
    }
    const alias: any = { $, "intent-filter": clone(launcherTemplate) };
    if (shortcutsMeta.length) alias["meta-data"] = clone(shortcutsMeta);
    return alias;
  };

  const defaultAttributes = {
    "android:icon": defaultIcon,
    "android:roundIcon": defaultRoundIcon,
    "android:label": label,
  };
  const aliases = [
    makeAlias(defaultAliasName, true, defaultAttributes),
    ...getAndroidIconNames(icons).map((name) => {
      const resources = getIconResources(name, icons[name]);
      const android = icons[name].android;
      const iconLabel =
        typeof android === "object" && android.label ? android.label : label;
      return makeAlias(`${prefix}${name}`, false, {
        "android:icon": resources.icon,
        "android:roundIcon": resources.roundIcon,
        "android:label": iconLabel,
      });
    }),
    ...(options.retiredIcons ?? []).map((name) =>
      makeAlias(`${prefix}${name}`, false, defaultAttributes),
    ),
  ];
  mainApplication["activity-alias"] = [...kept, ...aliases];

  // 3. Registry for the native module.
  const setMeta = (key: string, value: string | null) => {
    AndroidConfig.Manifest.removeMetaDataItemFromMainApplication(
      mainApplication,
      key,
    );
    if (value !== null) {
      AndroidConfig.Manifest.addMetaDataItemToMainApplication(
        mainApplication,
        key,
        value,
      );
    }
  };
  setMeta(META_DATA.mainActivity, `${options.packageName}.MainActivity`);
  setMeta(META_DATA.aliasPrefix, prefix);
  setMeta(META_DATA.icons, getAndroidIconNames(icons).join(","));
  setMeta(
    META_DATA.retired,
    options.retiredIcons?.length ? options.retiredIcons.join(",") : null,
  );
  setMeta(
    META_DATA.moveShortcuts,
    options.moveShortcuts === false ? "false" : null,
  );
  setMeta(META_DATA.themeLight, options.followSystemTheme?.light ?? null);
  setMeta(META_DATA.themeDark, options.followSystemTheme?.dark ?? null);
  return manifest;
}

export const withIconAndroidManifest: ConfigPlugin<{
  icons: IconSet;
  retiredIcons?: string[];
  moveShortcuts?: boolean;
  followSystemTheme?: { light: string; dark: string } | null;
}> = (config, { icons, retiredIcons, moveShortcuts, followSystemTheme }) => {
  const appName = config.name;
  return withAndroidManifest(config, (config) => {
    const packageName = config.android?.package;
    if (!packageName) {
      if (getAndroidIconNames(icons).length > 0) {
        throw new DynamicAppIconConfigError(
          'Set "android.package" in your app config; it is needed to name the Android icon aliases.',
        );
      }
      return config;
    }
    config.modResults = setIconActivityAliases(config.modResults, icons, {
      packageName,
      appName,
      retiredIcons,
      moveShortcuts,
      followSystemTheme,
    });
    return config;
  });
};

// ------------------------------------------------------------------ images

type AdaptiveFiles = {
  base: string;
  hasMonochrome: boolean;
  hasBackgroundImage: boolean;
};

function adaptiveFiles(name: string, android: AndroidAdaptiveIconConfig) {
  return {
    base: `${ADAPTIVE_PREFIX}${getAndroidResourceName(name)}`,
    hasMonochrome: !!android.monochromeImage,
    hasBackgroundImage: !!android.backgroundImage,
  } satisfies AdaptiveFiles;
}

/** File names (per folder) this plugin generates for the given icons. */
export function getExpectedAndroidFiles(icons: IconSet) {
  const mipmap = new Set<string>();
  const drawable = new Set<string>();
  const anyDpi = new Set<string>();
  for (const name of getAndroidIconNames(icons)) {
    const android = icons[name].android!;
    if (typeof android === "object") {
      const { base, hasMonochrome, hasBackgroundImage } = adaptiveFiles(
        name,
        android,
      );
      mipmap.add(`${base}.png`);
      mipmap.add(`${base}_round.png`);
      mipmap.add(`${base}_fg.png`);
      if (hasMonochrome) mipmap.add(`${base}_mono.png`);
      if (hasBackgroundImage) mipmap.add(`${base}_bgimg.png`);
      else drawable.add(`${base}_bg.xml`);
      anyDpi.add(`${base}.xml`);
      anyDpi.add(`${base}_round.xml`);
    } else {
      const res = getAndroidResourceName(name);
      mipmap.add(`${LEGACY_PREFIX}${res}.png`);
      mipmap.add(`${LEGACY_PREFIX}${res}_round.png`);
    }
  }
  return { mipmap, drawable, anyDpi };
}

async function removeFilesAsync(
  folder: string,
  shouldRemove: (file: string) => boolean,
) {
  const files = await fs.promises.readdir(folder).catch(() => [] as string[]);
  for (const file of files) {
    if (shouldRemove(file)) {
      await fs.promises.rm(path.join(folder, file), { force: true });
    }
  }
}

const isOwnFile = (file: string) =>
  file.startsWith(LEGACY_PREFIX) || file.startsWith(ADAPTIVE_PREFIX);

/**
 * Delete icon files left behind by earlier prebuilds (renamed or removed icons,
 * or files from older plugin versions). Only files with this plugin's prefixes
 * are touched, plus the un-prefixed `<key>.png` / `<key>_round.png` names that
 * releases before 4.0 wrote for the icons that are still configured.
 */
export async function removeStaleAndroidResourcesAsync(
  resPath: string,
  icons: IconSet,
  allIconNames: string[] = Object.keys(icons),
) {
  const expected = getExpectedAndroidFiles(icons);
  const oldUnprefixed = new Set<string>();
  for (const name of allIconNames) {
    const res = getAndroidResourceName(name);
    // Never touch the app's own launcher icon files.
    if (res === "ic_launcher" || res === "ic_launcher_round") continue;
    oldUnprefixed.add(`${res}.png`);
    oldUnprefixed.add(`${res}_round.png`);
  }

  for (const folder of ANDROID_MIPMAP_FOLDERS) {
    await removeFilesAsync(
      path.join(resPath, folder),
      (file) =>
        (isOwnFile(file) && !expected.mipmap.has(file)) ||
        oldUnprefixed.has(file),
    );
  }
  await removeFilesAsync(
    path.join(resPath, "drawable"),
    (file) => isOwnFile(file) && !expected.drawable.has(file),
  );
  await removeFilesAsync(
    path.join(resPath, "mipmap-anydpi-v26"),
    (file) => isOwnFile(file) && !expected.anyDpi.has(file),
  );
}

export function renderAdaptiveIconXml(
  base: string,
  { hasMonochrome, hasBackgroundImage }: Omit<AdaptiveFiles, "base">,
) {
  const background = hasBackgroundImage
    ? `@mipmap/${base}_bgimg`
    : `@drawable/${base}_bg`;
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">',
    `    <background android:drawable="${background}" />`,
    `    <foreground android:drawable="@mipmap/${base}_fg" />`,
    ...(hasMonochrome
      ? [`    <monochrome android:drawable="@mipmap/${base}_mono" />`]
      : []),
    "</adaptive-icon>",
    "",
  ].join("\n");
}

async function renderPng(
  projectRoot: string,
  cacheType: string,
  options: Parameters<typeof generateImageAsync>[1],
): Promise<Buffer> {
  const { source } = await generateImageAsync(
    { projectRoot, cacheType },
    options,
  );
  return source;
}

async function writeAdaptiveIconAsync(
  projectRoot: string,
  resPath: string,
  name: string,
  android: AndroidAdaptiveIconConfig,
) {
  const files = adaptiveFiles(name, android);
  const { base } = files;
  const cache = `expo-dynamic-app-icon-${base}`;
  const foreground = resolveImagePath(
    projectRoot,
    android.foregroundImage,
    name,
    "android",
  );
  const monochrome = android.monochromeImage
    ? resolveImagePath(projectRoot, android.monochromeImage, name, "android")
    : null;
  const backgroundImage = android.backgroundImage
    ? resolveImagePath(projectRoot, android.backgroundImage, name, "android")
    : null;
  const backgroundColor = android.backgroundColor ?? "#FFFFFF";

  for (const { folder, scale } of ANDROID_DENSITIES) {
    const dir = path.join(resPath, folder);
    await fs.promises.mkdir(dir, { recursive: true });
    const layer = Math.round(ADAPTIVE_LAYER_DP * scale);
    const launcher = Math.round(LAUNCHER_DP * scale);

    // Adaptive layers (API 26+).
    const layerOptions = {
      removeTransparency: false,
      backgroundColor: "transparent",
      width: layer,
      height: layer,
      resizeMode: "contain" as const,
    };
    await fs.promises.writeFile(
      path.join(dir, `${base}_fg.png`),
      await renderPng(projectRoot, `${cache}-fg-${layer}`, {
        ...layerOptions,
        src: foreground,
      }),
    );
    if (monochrome) {
      await fs.promises.writeFile(
        path.join(dir, `${base}_mono.png`),
        await renderPng(projectRoot, `${cache}-mono-${layer}`, {
          ...layerOptions,
          src: monochrome,
        }),
      );
    }
    if (backgroundImage) {
      await fs.promises.writeFile(
        path.join(dir, `${base}_bgimg.png`),
        await renderPng(projectRoot, `${cache}-bgimg-${layer}`, {
          ...layerOptions,
          src: backgroundImage,
          resizeMode: "cover",
        }),
      );
    }

    // Fallback icons for API 24-25 launchers: the layers flattened into a
    // square and a round icon. The foreground's 108dp canvas is scaled into
    // the 48dp icon, so the artwork keeps its safe-zone padding.
    for (const round of [false, true]) {
      const suffix = round ? "_round" : "";
      const radius = round ? launcher / 2 : undefined;
      let flattened = await renderPng(
        projectRoot,
        `${cache}-legacy${suffix}-${launcher}`,
        {
          src: foreground,
          removeTransparency: !backgroundImage,
          backgroundColor: backgroundImage ? "transparent" : backgroundColor,
          width: launcher,
          height: launcher,
          resizeMode: "contain",
          ...(radius ? { borderRadius: radius } : {}),
        },
      );
      if (backgroundImage) {
        const background = await renderPng(
          projectRoot,
          `${cache}-legacybg${suffix}-${launcher}`,
          {
            src: backgroundImage,
            removeTransparency: false,
            backgroundColor: "transparent",
            width: launcher,
            height: launcher,
            resizeMode: "cover",
            ...(radius ? { borderRadius: radius } : {}),
          },
        );
        flattened = await compositeImagesAsync({
          foreground: flattened,
          background,
        });
      }
      await fs.promises.writeFile(
        path.join(dir, `${base}${suffix}.png`),
        flattened,
      );
    }
  }

  if (!backgroundImage) {
    const drawableDir = path.join(resPath, "drawable");
    await fs.promises.mkdir(drawableDir, { recursive: true });
    await fs.promises.writeFile(
      path.join(drawableDir, `${base}_bg.xml`),
      `<shape xmlns:android="http://schemas.android.com/apk/res/android">\n    <solid android:color="${backgroundColor}" />\n</shape>\n`,
    );
  }

  const anyDpiDir = path.join(resPath, "mipmap-anydpi-v26");
  await fs.promises.mkdir(anyDpiDir, { recursive: true });
  const xml = renderAdaptiveIconXml(base, files);
  await fs.promises.writeFile(path.join(anyDpiDir, `${base}.xml`), xml);
  await fs.promises.writeFile(path.join(anyDpiDir, `${base}_round.xml`), xml);
}

async function writeLegacyIconAsync(
  projectRoot: string,
  resPath: string,
  name: string,
  image: string,
) {
  const res = getAndroidResourceName(name);
  const src = resolveImagePath(projectRoot, image, name, "android");
  for (const { folder, scale } of ANDROID_DENSITIES) {
    const size = Math.round(LAUNCHER_DP * scale);
    const outDir = path.join(resPath, folder);
    await fs.promises.mkdir(outDir, { recursive: true });
    for (const round of [false, true]) {
      const fileName = `${LEGACY_PREFIX}${res}${round ? "_round" : ""}.png`;
      const source = await renderPng(
        projectRoot,
        `expo-dynamic-app-icon-${round ? "round-" : ""}${res}-${size}`,
        {
          name: fileName,
          src,
          removeTransparency: true,
          backgroundColor: "#ffffff",
          resizeMode: "cover",
          width: size,
          height: size,
          ...(round ? { borderRadius: size / 2 } : {}),
        },
      );
      await fs.promises.writeFile(path.join(outDir, fileName), source);
    }
  }
}

export async function writeAndroidIconsAsync(
  projectRoot: string,
  resPath: string,
  icons: IconSet,
) {
  await removeStaleAndroidResourcesAsync(resPath, icons);

  for (const name of getAndroidIconNames(icons)) {
    const android = icons[name].android!;
    if (typeof android === "object") {
      await writeAdaptiveIconAsync(projectRoot, resPath, name, android);
    } else {
      await writeLegacyIconAsync(projectRoot, resPath, name, android);
    }
  }
}

export const withIconAndroidImages: ConfigPlugin<{ icons: IconSet }> = (
  config,
  { icons },
) => {
  return withDangerousMod(config, [
    "android",
    async (config) => {
      const resPath = path.join(
        config.modRequest.platformProjectRoot,
        ...ANDROID_RES_PATH,
      );
      await writeAndroidIconsAsync(
        config.modRequest.projectRoot,
        resPath,
        icons,
      );
      return config;
    },
  ]);
};
