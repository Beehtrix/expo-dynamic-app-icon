import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import xcode from "xcode";

import { IconSet } from "../icons";
import {
  INFO_PLIST_ICON_NAMES_KEY,
  PODFILE_ALLOW_SILENT_KEY,
  getMainApplicationTarget,
  setAllowSilentProperty,
  setGlassIconFiles,
  setIconBuildSettings,
  writeGlassIconsAsync,
  setIconInfoPlist,
  writeIosIconsAsync,
} from "../ios";

// Image resizing is @expo/image-utils' job; stub it so these tests stay fast.
jest.mock("@expo/image-utils", () => ({
  generateImageAsync: jest.fn(async (_options: unknown, image: any) => ({
    source: Buffer.from(
      `${image.width}x${image.height} transparent=${!image.removeTransparency}`,
    ),
    name: image.name,
  })),
}));

const FIXTURES = path.join(__dirname, "fixtures");

const icons: IconSet = {
  red: { ios: "./icon.png", android: "./icon.png" },
  themed: { ios: { light: "./icon.png", dark: "./icon.png" } },
  androidOnly: { android: "./icon.png" },
};

function loadProject(withExtension = false) {
  const project = xcode.project(path.join(FIXTURES, "project.pbxproj"));
  project.parseSync();
  if (withExtension) {
    project.addTarget("Widget", "app_extension", "Widget");
  }
  return project;
}

function settingsByTarget(project: any) {
  const lists = project.pbxXCConfigurationList();
  const configs = project.pbxXCBuildConfigurationSection();
  const result: Record<string, any[]> = {};
  for (const [key, target] of Object.entries<any>(
    project.pbxNativeTargetSection(),
  )) {
    if (key.endsWith("_comment")) continue;
    result[String(target.name).replace(/"/g, "")] = lists[
      target.buildConfigurationList
    ].buildConfigurations.map(({ value }: any) => configs[value].buildSettings);
  }
  return result;
}

describe(setIconBuildSettings, () => {
  it("lists only icons with an ios entry on the main target", () => {
    const project = setIconBuildSettings(loadProject(), icons, "HelloWorld");
    const [debug, release] = settingsByTarget(project).HelloWorld;
    for (const settings of [debug, release]) {
      expect(settings.ASSETCATALOG_COMPILER_ALTERNATE_APPICON_NAMES).toBe(
        '"AppIcon-red AppIcon-themed"',
      );
      expect(settings.ASSETCATALOG_COMPILER_INCLUDE_ALL_APPICON_ASSETS).toBe(
        "YES",
      );
      expect(settings.ASSETCATALOG_COMPILER_APPICON_NAME).toBe("AppIcon");
    }
  });

  it("leaves extension targets and project-level configs untouched", () => {
    const project = loadProject(true);
    const mainIds = new Set(
      project
        .pbxXCConfigurationList()
        [
          getMainApplicationTarget(project, "HelloWorld").target
            .buildConfigurationList
        ].buildConfigurations.map(({ value }: any) => value),
    );
    // Every build configuration outside the main app target: the project-level
    // ones and the extension target's.
    const otherSettings = () => {
      const configs = project.pbxXCBuildConfigurationSection();
      return JSON.stringify(
        Object.keys(configs)
          .filter((id) => !id.endsWith("_comment") && !mainIds.has(id))
          .map((id) => [id, configs[id].buildSettings]),
      );
    };
    const before = otherSettings();
    expect(JSON.parse(before).length).toBeGreaterThanOrEqual(4);

    setIconBuildSettings(project, icons, "HelloWorld");
    expect(otherSettings()).toBe(before);
    expect(otherSettings()).not.toContain("ALTERNATE_APPICON_NAMES");
  });

  it("keeps a custom primary icon name", () => {
    const project = loadProject();
    for (const settings of settingsByTarget(project).HelloWorld) {
      settings.ASSETCATALOG_COMPILER_APPICON_NAME = "BrandIcon";
    }
    setIconBuildSettings(project, icons, "HelloWorld");
    for (const settings of settingsByTarget(project).HelloWorld) {
      expect(settings.ASSETCATALOG_COMPILER_APPICON_NAME).toBe("BrandIcon");
    }
  });

  it("is idempotent and removes the settings when no ios icons remain", () => {
    const project = setIconBuildSettings(loadProject(), icons, "HelloWorld");
    const once = project.writeSync();
    setIconBuildSettings(project, icons, "HelloWorld");
    expect(project.writeSync()).toBe(once);

    setIconBuildSettings(project, { a: { android: "x.png" } }, "HelloWorld");
    for (const settings of settingsByTarget(project).HelloWorld) {
      expect(
        settings.ASSETCATALOG_COMPILER_ALTERNATE_APPICON_NAMES,
      ).toBeUndefined();
      expect(
        settings.ASSETCATALOG_COMPILER_INCLUDE_ALL_APPICON_ASSETS,
      ).toBeUndefined();
    }
  });
});

describe(writeIosIconsAsync, () => {
  let projectRoot: string;
  let assetsPath: string;

  beforeEach(async () => {
    projectRoot = await fs.promises.mkdtemp(path.join(os.tmpdir(), "edai-"));
    assetsPath = path.join(projectRoot, "ios", "App", "Images.xcassets");
    await fs.promises.mkdir(path.join(assetsPath, "AppIcon.appiconset"), {
      recursive: true,
    });
    await fs.promises.copyFile(
      path.join(FIXTURES, "icon.png"),
      path.join(projectRoot, "icon.png"),
    );
  });

  afterEach(async () => {
    await fs.promises.rm(projectRoot, { recursive: true, force: true });
  });

  const sets = () => fs.readdirSync(assetsPath).sort();

  it("writes asset sets for ios icons with dark variants", async () => {
    await writeIosIconsAsync(projectRoot, assetsPath, icons);
    expect(sets()).toEqual([
      "AppIcon-red.appiconset",
      "AppIcon-themed.appiconset",
      "AppIcon.appiconset",
    ]);
    const contents = JSON.parse(
      fs.readFileSync(
        path.join(assetsPath, "AppIcon-themed.appiconset", "Contents.json"),
        "utf8",
      ),
    );
    expect(contents.images).toHaveLength(2);
    expect(contents.images[1].appearances).toEqual([
      { appearance: "luminosity", value: "dark" },
    ]);
  });

  it("removes sets of removed icons but not user-made sets", async () => {
    await writeIosIconsAsync(projectRoot, assetsPath, icons);
    const userSet = path.join(assetsPath, "AppIcon-Brand.appiconset");
    fs.mkdirSync(userSet);
    fs.writeFileSync(
      path.join(userSet, "Contents.json"),
      JSON.stringify({ images: [{ filename: "brand.png" }] }),
    );

    await writeIosIconsAsync(projectRoot, assetsPath, {
      red: { ios: "./icon.png" },
    });
    expect(sets()).toEqual([
      "AppIcon-Brand.appiconset",
      "AppIcon-red.appiconset",
      "AppIcon.appiconset",
    ]);
  });

  it("keeps transparency in dark and tinted variants only", async () => {
    await writeIosIconsAsync(projectRoot, assetsPath, {
      all: {
        ios: { light: "./icon.png", dark: "./icon.png", tinted: "./icon.png" },
      },
    });
    const read = (variant: string) =>
      fs.readFileSync(
        path.join(
          assetsPath,
          "AppIcon-all.appiconset",
          `AppIcon-all-${variant}-1024x1024@1x.png`,
        ),
        "utf8",
      );
    expect(read("light")).toBe("1024x1024 transparent=false");
    expect(read("dark")).toBe("1024x1024 transparent=true");
    expect(read("tinted")).toBe("1024x1024 transparent=true");
  });
});

describe(setIconInfoPlist, () => {
  it("lists the icons that have an ios entry", () => {
    const plist = setIconInfoPlist({ CFBundleName: "x" }, icons);
    expect(plist[INFO_PLIST_ICON_NAMES_KEY]).toEqual(["red", "themed"]);
    expect(plist.CFBundleName).toBe("x");
  });
});

describe(setAllowSilentProperty, () => {
  it("sets the podfile property only when allowed", () => {
    expect(setAllowSilentProperty({}, true)).toEqual({
      [PODFILE_ALLOW_SILENT_KEY]: "true",
    });
    expect(
      setAllowSilentProperty(
        { [PODFILE_ALLOW_SILENT_KEY]: "true", "expo.jsEngine": "hermes" },
        false,
      ),
    ).toEqual({ "expo.jsEngine": "hermes" });
  });
});

describe("Liquid Glass .icon alternates", () => {
  const glass: IconSet = {
    sun: { ios: { icon: "./sun.icon" } },
    red: { ios: "./icon.png" },
  };

  function glassRefs(project: any) {
    const refs = project.hash.project.objects.PBXFileReference;
    return Object.keys(refs)
      .filter((k) => !k.endsWith("_comment"))
      .map((k) => String(refs[k].path).replace(/"/g, ""))
      .filter((p) => p.endsWith(".icon"));
  }

  it("lists .icon and PNG alternates in the build setting", () => {
    const project = setIconBuildSettings(loadProject(), glass, "HelloWorld");
    const [config] = settingsByTarget(project).HelloWorld;
    expect(config.ASSETCATALOG_COMPILER_ALTERNATE_APPICON_NAMES).toBe(
      '"AppIcon-sun AppIcon-red"',
    );
  });

  it("adds the .icon to the Resources phase once and removes stale ones", () => {
    const project = loadProject();
    setGlassIconFiles(project, glass, "HelloWorld");
    setGlassIconFiles(project, glass, "HelloWorld");
    expect(glassRefs(project)).toEqual(["HelloWorld/AppIcon-sun.icon"]);
    const objects = project.hash.project.objects;
    const buildFiles = Object.entries<any>(objects.PBXBuildFile).filter(
      ([k, v]) =>
        !k.endsWith("_comment") &&
        /AppIcon-sun/.test(
          JSON.stringify(objects.PBXFileReference[v.fileRef] ?? ""),
        ),
    );
    expect(buildFiles).toHaveLength(1);
    const resourceFiles = Object.values<any>(objects.PBXResourcesBuildPhase)
      .flatMap((phase: any) => phase?.files ?? [])
      .map((f: any) => f.value);
    expect(resourceFiles).toContain(buildFiles[0][0]);

    setGlassIconFiles(project, { red: { ios: "./icon.png" } }, "HelloWorld");
    expect(glassRefs(project)).toEqual([]);
    const after = Object.values<any>(objects.PBXResourcesBuildPhase)
      .flatMap((phase: any) => phase?.files ?? [])
      .map((f: any) => f.value);
    expect(after).not.toContain(buildFiles[0][0]);
  });

  it("copies the .icon folder under the alternate name and writes no asset set for it", async () => {
    const root = await fs.promises.mkdtemp(path.join(os.tmpdir(), "edai-"));
    try {
      fs.mkdirSync(path.join(root, "sun.icon", "Assets"), { recursive: true });
      fs.writeFileSync(path.join(root, "sun.icon", "icon.json"), "{}");
      fs.writeFileSync(
        path.join(root, "sun.icon", "Assets", "a.svg"),
        "<svg/>",
      );
      fs.copyFileSync(
        path.join(FIXTURES, "icon.png"),
        path.join(root, "icon.png"),
      );
      const projectDir = path.join(root, "ios", "App");
      const assets = path.join(projectDir, "Images.xcassets");
      // A stale PNG set with the glass name must go (Xcode would ignore it anyway).
      fs.mkdirSync(path.join(assets, "AppIcon-sun.appiconset"), {
        recursive: true,
      });
      fs.writeFileSync(
        path.join(assets, "AppIcon-sun.appiconset", "Contents.json"),
        JSON.stringify({
          images: [{ filename: "AppIcon-sun-light-1024x1024@1x.png" }],
        }),
      );
      await writeIosIconsAsync(root, assets, glass);
      expect(fs.readdirSync(assets).sort()).toEqual(["AppIcon-red.appiconset"]);
      expect(
        fs.existsSync(
          path.join(projectDir, "AppIcon-sun.icon", "Assets", "a.svg"),
        ),
      ).toBe(true);

      await writeGlassIconsAsync(root, projectDir, {});
      expect(fs.existsSync(path.join(projectDir, "AppIcon-sun.icon"))).toBe(
        false,
      );
    } finally {
      await fs.promises.rm(root, { recursive: true, force: true });
    }
  });

  it("rejects a folder without icon.json", async () => {
    const root = await fs.promises.mkdtemp(path.join(os.tmpdir(), "edai-"));
    try {
      fs.mkdirSync(path.join(root, "sun.icon"));
      await expect(
        writeGlassIconsAsync(root, path.join(root, "ios", "App"), glass),
      ).rejects.toThrow(/icon\.json/);
    } finally {
      await fs.promises.rm(root, { recursive: true, force: true });
    }
  });
});
