import { generateImageAsync } from "@expo/image-utils";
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
  DynamicAppIconConfigError,
  IconSet,
  getAndroidIconNames,
  getAndroidResourceName,
  resolveImagePath,
} from "./icons";

type AndroidManifest = ExpoAndroidConfig.Manifest.AndroidManifest;

export const ANDROID_RES_PATH = ["app", "src", "main", "res"];
export const ANDROID_MIPMAP_FOLDERS = [
  "mipmap-hdpi",
  "mipmap-mdpi",
  "mipmap-xhdpi",
  "mipmap-xxhdpi",
  "mipmap-xxxhdpi",
];
// Kept from earlier releases: these are the pixel sizes written for "legacy"
// (single image) Android icons in each density folder above.
const ANDROID_LEGACY_SIZES = [162, 108, 216, 324, 432];

/** File name prefix for single-image (legacy) icons written by this plugin. */
export const LEGACY_PREFIX = "ic_launcher_dynamic_";
/** File name prefix for adaptive icon files written by this plugin. */
export const ADAPTIVE_PREFIX = "ic_launcher_adaptive_";

export function getAliasPrefix(packageName: string): string {
  return `${packageName}.MainActivity`;
}

export function getIconResources(name: string, icon: IconSet[string]) {
  const res = getAndroidResourceName(name);
  if (typeof icon.android === "object") {
    return {
      icon: `@mipmap/${ADAPTIVE_PREFIX}${res}`,
      roundIcon: `@mipmap/${ADAPTIVE_PREFIX}${res}`,
    };
  }
  return {
    icon: `@mipmap/${LEGACY_PREFIX}${res}`,
    roundIcon: `@mipmap/${LEGACY_PREFIX}${res}_round`,
  };
}

/**
 * Replace this plugin's `<activity-alias>` entries in the manifest with one
 * alias per icon that has an `android` entry. Running it again with the same
 * icons gives the same manifest.
 */
export function setIconActivityAliases(
  manifest: AndroidManifest,
  icons: IconSet,
  options: { packageName: string; appName?: string },
): AndroidManifest {
  const mainApplication: any =
    AndroidConfig.Manifest.getMainApplicationOrThrow(manifest);
  const mainActivity: any =
    AndroidConfig.Manifest.getMainActivityOrThrow(manifest);

  const prefix = getAliasPrefix(options.packageName);
  const names = getAndroidIconNames(icons);
  const ownAliasNames = new Set(names.map((name) => `${prefix}${name}`));

  // Remove aliases written by earlier runs. Aliases are named
  // `<package>.MainActivity<key>`; keys are letters, digits and underscores, so
  // anything else (for example a user-authored `.MainActivity.Foo` alias) is kept.
  const existing: any[] = mainApplication["activity-alias"] ?? [];
  const kept = existing.filter((alias) => {
    const aliasName: string = alias?.$?.["android:name"] ?? "";
    if (ownAliasNames.has(aliasName)) return false;
    if (!aliasName.startsWith(prefix)) return true;
    const suffix = aliasName.slice(prefix.length);
    return !/^[A-Za-z0-9_]+$/.test(suffix);
  });

  const label =
    mainActivity.$?.["android:label"] ||
    mainApplication.$?.["android:label"] ||
    options.appName ||
    "";

  const intentFilters = mainActivity["intent-filter"]?.length
    ? mainActivity["intent-filter"]
    : [
        {
          action: [{ $: { "android:name": "android.intent.action.MAIN" } }],
          category: [
            { $: { "android:name": "android.intent.category.LAUNCHER" } },
          ],
        },
      ];

  const aliases = names.map((name) => {
    const resources = getIconResources(name, icons[name]);
    return {
      $: {
        "android:name": `${prefix}${name}`,
        "android:enabled": "false",
        "android:exported": "true",
        "android:icon": resources.icon,
        "android:label": label,
        "android:targetActivity": ".MainActivity",
        "android:roundIcon": resources.roundIcon,
      },
      "intent-filter": structuredCloneJson(intentFilters),
    };
  });

  const next = [...kept, ...aliases];
  if (next.length) {
    mainApplication["activity-alias"] = next;
  } else {
    delete mainApplication["activity-alias"];
  }
  return manifest;
}

function structuredCloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

export const withIconAndroidManifest: ConfigPlugin<{ icons: IconSet }> = (
  config,
  { icons },
) => {
  const appName = config.name;
  return withAndroidManifest(config, (config) => {
    const hasAndroidIcons = getAndroidIconNames(icons).length > 0;
    const packageName = config.android?.package;
    if (!packageName) {
      if (hasAndroidIcons) {
        throw new DynamicAppIconConfigError(
          'Set "android.package" in your app config; it is needed to name the Android icon aliases.',
        );
      }
      return config;
    }
    config.modResults = setIconActivityAliases(config.modResults, icons, {
      packageName,
      appName,
    });
    return config;
  });
};

/** File names (per folder) this plugin generates for the given icons. */
export function getExpectedAndroidFiles(icons: IconSet) {
  const mipmap = new Set<string>();
  const drawable = new Set<string>();
  const anyDpi = new Set<string>();
  for (const name of getAndroidIconNames(icons)) {
    const res = getAndroidResourceName(name);
    if (typeof icons[name].android === "object") {
      drawable.add(`${ADAPTIVE_PREFIX}${res}_fg.png`);
      drawable.add(`${ADAPTIVE_PREFIX}${res}_bg.xml`);
      anyDpi.add(`${ADAPTIVE_PREFIX}${res}.xml`);
    } else {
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

/**
 * Delete icon files left behind by earlier prebuilds (renamed or removed icons).
 * Only files with this plugin's prefixes are touched, plus the un-prefixed
 * `<key>.png` / `<key>_round.png` names that releases before 4.0 wrote for the
 * icons that are still configured.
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
        (file.startsWith(LEGACY_PREFIX) && !expected.mipmap.has(file)) ||
        oldUnprefixed.has(file),
    );
  }
  await removeFilesAsync(
    path.join(resPath, "drawable"),
    (file) => file.startsWith(ADAPTIVE_PREFIX) && !expected.drawable.has(file),
  );
  await removeFilesAsync(
    path.join(resPath, "mipmap-anydpi-v26"),
    (file) => file.startsWith(ADAPTIVE_PREFIX) && !expected.anyDpi.has(file),
  );
}

export async function writeAndroidIconsAsync(
  projectRoot: string,
  resPath: string,
  icons: IconSet,
) {
  await removeStaleAndroidResourcesAsync(resPath, icons);

  for (const name of getAndroidIconNames(icons)) {
    const android = icons[name].android!;
    const res = getAndroidResourceName(name);

    if (typeof android === "object") {
      const drawableDir = path.join(resPath, "drawable");
      const anyDpiDir = path.join(resPath, "mipmap-anydpi-v26");
      await fs.promises.mkdir(drawableDir, { recursive: true });
      await fs.promises.mkdir(anyDpiDir, { recursive: true });

      const base = `${ADAPTIVE_PREFIX}${res}`;
      const src = resolveImagePath(
        projectRoot,
        android.foregroundImage,
        name,
        "android",
      );
      const { source } = await generateImageAsync(
        { projectRoot, cacheType: `expo-dynamic-app-icon-fg-${res}` },
        {
          src,
          removeTransparency: false,
          backgroundColor: "transparent",
          width: 432,
          height: 432,
          resizeMode: "contain",
        },
      );
      await fs.promises.writeFile(
        path.join(drawableDir, `${base}_fg.png`),
        source,
      );
      await fs.promises.writeFile(
        path.join(drawableDir, `${base}_bg.xml`),
        `<shape xmlns:android="http://schemas.android.com/apk/res/android">\n    <solid android:color="${android.backgroundColor}" />\n</shape>\n`,
      );
      await fs.promises.writeFile(
        path.join(anyDpiDir, `${base}.xml`),
        `<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n    <background android:drawable="@drawable/${base}_bg" />\n    <foreground android:drawable="@drawable/${base}_fg" />\n</adaptive-icon>\n`,
      );
    } else {
      const src = resolveImagePath(projectRoot, android, name, "android");
      for (let i = 0; i < ANDROID_MIPMAP_FOLDERS.length; i++) {
        const size = ANDROID_LEGACY_SIZES[i];
        const outDir = path.join(resPath, ANDROID_MIPMAP_FOLDERS[i]);
        await fs.promises.mkdir(outDir, { recursive: true });

        for (const round of [false, true]) {
          const fileName = `${LEGACY_PREFIX}${res}${round ? "_round" : ""}.png`;
          const { source } = await generateImageAsync(
            {
              projectRoot,
              cacheType: `expo-dynamic-app-icon-${round ? "round-" : ""}${res}-${size}`,
            },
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
