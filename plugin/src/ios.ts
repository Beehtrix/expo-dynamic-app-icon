import { generateImageAsync } from "@expo/image-utils";
import * as fs from "fs";
import * as path from "path";

import {
  ConfigPlugin,
  IOSConfig,
  withDangerousMod,
  withInfoPlist,
  withPodfileProperties,
  withXcodeProject,
} from "./configPlugins";
import {
  DynamicAppIconConfigError,
  IconSet,
  IosIconSet,
  getGlassIconPath,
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
    config.modResults = setGlassIconFiles(
      config.modResults,
      icons,
      config.modRequest.projectName!,
    );
    return config;
  });
};

/** iOS icons that use PNG images (asset catalog sets). */
export function getPngIconNames(icons: IconSet): string[] {
  return getIosIconNames(icons).filter(
    (name) => !getGlassIconPath(icons[name].ios),
  );
}

/** iOS icons that use an Icon Composer `.icon` folder. */
export function getGlassIconNames(icons: IconSet): string[] {
  return getIosIconNames(icons).filter(
    (name) => !!getGlassIconPath(icons[name].ios),
  );
}

/**
 * The `.icon` folder name inside `ios/<Project>/`. It must equal the
 * alternate icon name passed to `setAlternateIconName` (`AppIcon-<key>`).
 */
export function getGlassIconFileName(name: string) {
  return `${getIosIconName(name)}.icon`;
}

const GLASS_FILE_PATTERN = /^AppIcon-[A-Za-z0-9_]+\.icon$/;

/**
 * Copy each `.icon` folder to `ios/<Project>/AppIcon-<key>.icon` and remove
 * `.icon` folders this plugin wrote for icons that are gone.
 */
export async function writeGlassIconsAsync(
  projectRoot: string,
  projectDir: string,
  icons: IconSet,
) {
  const expected = new Set(getGlassIconNames(icons).map(getGlassIconFileName));
  const entries = await fs.promises
    .readdir(projectDir)
    .catch(() => [] as string[]);
  for (const entry of entries) {
    if (GLASS_FILE_PATTERN.test(entry) && !expected.has(entry)) {
      await fs.promises.rm(path.join(projectDir, entry), {
        recursive: true,
        force: true,
      });
    }
  }

  for (const name of getGlassIconNames(icons)) {
    const source = resolveImagePath(
      projectRoot,
      getGlassIconPath(icons[name].ios)!,
      name,
      "ios",
    );
    if (
      !fs.statSync(source).isDirectory() ||
      !fs.existsSync(path.join(source, "icon.json"))
    ) {
      throw new DynamicAppIconConfigError(
        `Icon "${name}": ${source} is not an Icon Composer .icon folder (it needs an icon.json). Save the icon from Icon Composer and point "ios.icon" at the .icon folder.`,
      );
    }
    const target = path.join(projectDir, getGlassIconFileName(name));
    await fs.promises.rm(target, { recursive: true, force: true });
    await fs.promises.mkdir(projectDir, { recursive: true });
    await fs.promises.cp(source, target, { recursive: true });
  }
}

/**
 * Add each `.icon` folder to the app target's Resources phase (so actool
 * compiles it) and remove references to `.icon` folders of removed icons.
 */
export function setGlassIconFiles(
  project: any,
  icons: IconSet,
  projectName: string,
) {
  const expected = new Set(
    getGlassIconNames(icons).map(
      (name) => `${projectName}/${getGlassIconFileName(name)}`,
    ),
  );
  removeStaleGlassFileReferences(project, projectName, expected);
  for (const filepath of expected) {
    IOSConfig.XcodeUtils.addResourceFileToGroup({
      filepath,
      groupName: projectName,
      project,
      isBuildFile: true,
      verbose: false,
    });
  }
  return project;
}

function removeStaleGlassFileReferences(
  project: any,
  projectName: string,
  expected: Set<string>,
) {
  const objects = project.hash.project.objects;
  const fileRefs: Record<string, any> = objects.PBXFileReference ?? {};
  const stale = Object.keys(fileRefs).filter((uuid) => {
    if (uuid.endsWith("_comment")) return false;
    const filePath = trimQuotes(fileRefs[uuid]?.path);
    const prefix = `${projectName}/`;
    return (
      filePath.startsWith(prefix) &&
      GLASS_FILE_PATTERN.test(filePath.slice(prefix.length)) &&
      !expected.has(filePath)
    );
  });
  if (!stale.length) return;
  const staleRefs = new Set(stale);
  const buildFiles: Record<string, any> = objects.PBXBuildFile ?? {};
  const staleBuildFiles = new Set(
    Object.keys(buildFiles).filter(
      (uuid) =>
        !uuid.endsWith("_comment") && staleRefs.has(buildFiles[uuid]?.fileRef),
    ),
  );
  for (const uuid of staleRefs) {
    delete fileRefs[uuid];
    delete fileRefs[`${uuid}_comment`];
  }
  for (const uuid of staleBuildFiles) {
    delete buildFiles[uuid];
    delete buildFiles[`${uuid}_comment`];
  }
  for (const phase of Object.values<any>(
    objects.PBXResourcesBuildPhase ?? {},
  )) {
    if (phase && Array.isArray(phase.files)) {
      phase.files = phase.files.filter(
        (file: any) => !staleBuildFiles.has(file.value),
      );
    }
  }
  for (const group of Object.values<any>(objects.PBXGroup ?? {})) {
    if (group && Array.isArray(group.children)) {
      group.children = group.children.filter(
        (child: any) => !staleRefs.has(child.value),
      );
    }
  }
}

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
    if (typeof iconset === "object" && "light" in iconset && iconset[variant]) {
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
  // A same-named .appiconset next to a .icon is silently ignored by Xcode, so
  // glass icons get no asset set (and a stale one is removed).
  const expected = new Set(
    getPngIconNames(icons).map((name) => `${getIosIconName(name)}.appiconset`),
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
  await writeGlassIconsAsync(projectRoot, path.dirname(assetsPath), icons);

  for (const name of getPngIconNames(icons)) {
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
      typeof iconset === "string"
        ? { light: iconset }
        : (iconset as Partial<Record<IconVariant, string>>);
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
      // Dark and tinted variants keep their transparency: iOS draws its own
      // background behind them. Only the light icon must be opaque.
      const isTransparent = variant !== "light";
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

/** Info.plist key with the iOS icon names, read by `getAvailableIcons()`. */
export const INFO_PLIST_ICON_NAMES_KEY = "ExpoDynamicAppIconNames";
/** Podfile.properties.json key read by the podspec. */
export const PODFILE_ALLOW_SILENT_KEY = "expo-dynamic-app-icon.allowSilent";

export function setIconInfoPlist(
  infoPlist: Record<string, any>,
  icons: IconSet,
): Record<string, any> {
  infoPlist[INFO_PLIST_ICON_NAMES_KEY] = getIosIconNames(icons);
  return infoPlist;
}

export const withIconInfoPlist: ConfigPlugin<{ icons: IconSet }> = (
  config,
  { icons },
) =>
  withInfoPlist(config, (config) => {
    config.modResults = setIconInfoPlist(config.modResults, icons);
    return config;
  });

export function setAllowSilentProperty(
  properties: Record<string, string>,
  allowSilent: boolean,
): Record<string, string> {
  if (allowSilent) {
    properties[PODFILE_ALLOW_SILENT_KEY] = "true";
  } else {
    delete properties[PODFILE_ALLOW_SILENT_KEY];
  }
  return properties;
}

/**
 * The private alert-free API is compiled in only when `ios.allowSilent` is
 * true: the podspec reads this property and sets a Swift compilation condition.
 */
export const withAllowSilent: ConfigPlugin<{ allowSilent: boolean }> = (
  config,
  { allowSilent },
) =>
  withPodfileProperties(config, (config) => {
    config.modResults = setAllowSilentProperty(
      config.modResults as Record<string, string>,
      allowSilent,
    ) as typeof config.modResults;
    return config;
  });
