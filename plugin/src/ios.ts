import { generateImageAsync } from "@expo/image-utils";
import * as fs from "fs";
import * as path from "path";

import {
  ConfigPlugin,
  withDangerousMod,
  withXcodeProject,
} from "./configPlugins";
import {
  DynamicAppIconConfigError,
  IconSet,
  IosIconSet,
  getIosIconNames,
  resolveImagePath,
} from "./icons";

export const IOS_ASSETS_FOLDER_NAME = "Images.xcassets";
const IOS_ICON_SIZE = 1024;
const APPLICATION_PRODUCT_TYPE = "com.apple.product-type.application";

type IconVariant = "light" | "dark" | "tinted";

/** Name of the asset set / alternate icon for a key, as used by iOS. */
export function getIosIconName(name: string) {
  return `AppIcon-${name}`;
}

function getIconAssetFileName(name: string, variant: IconVariant) {
  return `${getIosIconName(name)}-${variant}-${IOS_ICON_SIZE}x${IOS_ICON_SIZE}@1x.png`;
}

function trimQuotes(value: unknown): string {
  return typeof value === "string" ? value.replace(/^"(.*)"$/, "$1") : "";
}

/**
 * Find the main application target: the target named after the project if it
 * is an application, otherwise the first application target.
 */
export function getMainApplicationTarget(
  project: any,
  projectName?: string,
): { uuid: string; target: any } {
  const section = project.pbxNativeTargetSection();
  const applications = Object.entries<any>(section).filter(
    ([key, target]) =>
      !key.endsWith("_comment") &&
      typeof target === "object" &&
      trimQuotes(target.productType) === APPLICATION_PRODUCT_TYPE,
  );
  if (!applications.length) {
    throw new DynamicAppIconConfigError(
      "Could not find an iOS application target in project.pbxproj.",
    );
  }
  const byName = projectName
    ? applications.find(([, target]) => trimQuotes(target.name) === projectName)
    : undefined;
  const [uuid, target] = byName ?? applications[0];
  return { uuid, target };
}

/**
 * Set the alternate icon build settings on the main application target only.
 * Extension targets (widgets, notification extensions, App Clips) are left
 * untouched. An existing primary icon name on the target is kept.
 */
export function setIconBuildSettings(
  project: any,
  icons: IconSet,
  projectName?: string,
) {
  const { target } = getMainApplicationTarget(project, projectName);
  const configurationLists = project.pbxXCConfigurationList();
  const list = configurationLists[target.buildConfigurationList];
  const configurations = project.pbxXCBuildConfigurationSection();
  const names = getIosIconNames(icons).map(getIosIconName);

  for (const { value } of list?.buildConfigurations ?? []) {
    const buildSettings = configurations[value]?.buildSettings;
    if (!buildSettings) continue;

    if (names.length) {
      buildSettings.ASSETCATALOG_COMPILER_INCLUDE_ALL_APPICON_ASSETS = "YES";
      buildSettings.ASSETCATALOG_COMPILER_ALTERNATE_APPICON_NAMES =
        JSON.stringify(names.join(" "));
    } else {
      delete buildSettings.ASSETCATALOG_COMPILER_INCLUDE_ALL_APPICON_ASSETS;
      delete buildSettings.ASSETCATALOG_COMPILER_ALTERNATE_APPICON_NAMES;
    }
    if (!buildSettings.ASSETCATALOG_COMPILER_APPICON_NAME) {
      buildSettings.ASSETCATALOG_COMPILER_APPICON_NAME = "AppIcon";
    }
  }
  return project;
}

export const withIconXcodeProject: ConfigPlugin<{ icons: IconSet }> = (
  config,
  { icons },
) => {
  return withXcodeProject(config, (config) => {
    config.modResults = setIconBuildSettings(
      config.modResults,
      icons,
      config.modRequest.projectName,
    );
    return config;
  });
};

export function generateIconsetContents(name: string, iconset: IosIconSet) {
  const size = `${IOS_ICON_SIZE}x${IOS_ICON_SIZE}`;
  const images: Record<string, unknown>[] = [
    {
      filename: getIconAssetFileName(name, "light"),
      idiom: "universal",
      platform: "ios",
      size,
    },
  ];
  for (const variant of ["dark", "tinted"] as const) {
    if (typeof iconset === "object" && iconset[variant]) {
      images.push({
        filename: getIconAssetFileName(name, variant),
        idiom: "universal",
        platform: "ios",
        size,
        appearances: [{ appearance: "luminosity", value: variant }],
      });
    }
  }
  return { images, info: { version: 1, author: "expo" } };
}

/**
 * An asset set counts as ours if it is named `AppIcon-<key>.appiconset` and every
 * image in its Contents.json uses this plugin's file name pattern.
 */
async function isPluginIconsetAsync(iconsetPath: string, setName: string) {
  try {
    const contents = JSON.parse(
      await fs.promises.readFile(
        path.join(iconsetPath, "Contents.json"),
        "utf8",
      ),
    );
    const images: any[] = contents?.images ?? [];
    return (
      images.length > 0 &&
      images.every(
        (image) =>
          typeof image?.filename === "string" &&
          image.filename.startsWith(`${setName}-`),
      )
    );
  } catch {
    return false;
  }
}

/** Remove `AppIcon-*` sets written by earlier prebuilds for icons no longer configured. */
export async function removeStaleIconsetsAsync(
  assetsPath: string,
  icons: IconSet,
) {
  const expected = new Set(
    getIosIconNames(icons).map((name) => `${getIosIconName(name)}.appiconset`),
  );
  const entries = await fs.promises
    .readdir(assetsPath)
    .catch(() => [] as string[]);
  for (const entry of entries) {
    if (
      !entry.startsWith("AppIcon-") ||
      !entry.endsWith(".appiconset") ||
      expected.has(entry)
    ) {
      continue;
    }
    const setPath = path.join(assetsPath, entry);
    const setName = entry.slice(0, -".appiconset".length);
    if (await isPluginIconsetAsync(setPath, setName)) {
      await fs.promises.rm(setPath, { recursive: true, force: true });
    }
  }
}

export async function writeIosIconsAsync(
  projectRoot: string,
  assetsPath: string,
  icons: IconSet,
) {
  await removeStaleIconsetsAsync(assetsPath, icons);

  for (const name of getIosIconNames(icons)) {
    const iconset = icons[name].ios!;
    const outputPath = path.join(
      assetsPath,
      `${getIosIconName(name)}.appiconset`,
    );
    await fs.promises.rm(outputPath, { recursive: true, force: true });
    await fs.promises.mkdir(outputPath, { recursive: true });
    await fs.promises.writeFile(
      path.join(outputPath, "Contents.json"),
      JSON.stringify(generateIconsetContents(name, iconset), null, 2),
    );

    const variants: Partial<Record<IconVariant, string>> =
      typeof iconset === "string" ? { light: iconset } : iconset;
    for (const [variant, imagePath] of Object.entries(variants) as [
      IconVariant,
      string,
    ][]) {
      if (!imagePath) continue;
      const src = resolveImagePath(
        projectRoot,
        imagePath,
        `${name}/${variant}`,
        "ios",
      );
      const fileName = getIconAssetFileName(name, variant);
      const isTransparent = variant === "dark";
      const { source } = await generateImageAsync(
        {
          projectRoot,
          cacheType: `expo-dynamic-app-icon-${name}-${variant}-${IOS_ICON_SIZE}-${IOS_ICON_SIZE}`,
        },
        {
          name: fileName,
          src,
          removeTransparency: !isTransparent,
          backgroundColor: isTransparent ? "transparent" : "#ffffff",
          resizeMode: "cover",
          width: IOS_ICON_SIZE,
          height: IOS_ICON_SIZE,
        },
      );
      await fs.promises.writeFile(path.join(outputPath, fileName), source);
    }
  }
}

export const withIconImages: ConfigPlugin<{ icons: IconSet }> = (
  config,
  { icons },
) => {
  return withDangerousMod(config, [
    "ios",
    async (config) => {
      const assetsPath = path.join(
        config.modRequest.platformProjectRoot,
        config.modRequest.projectName!,
        IOS_ASSETS_FOLDER_NAME,
      );
      await writeIosIconsAsync(
        config.modRequest.projectRoot,
        assetsPath,
        icons,
      );
      return config;
    },
  ]);
};
