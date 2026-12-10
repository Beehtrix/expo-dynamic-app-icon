import { AndroidConfig } from "expo/config-plugins";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";

import {
  META_DATA,
  isLauncherIntentFilter,
  removeStaleAndroidResourcesAsync,
  renderAdaptiveIconXml,
  setIconActivityAliases,
  writeAndroidIconsAsync,
} from "../android";
import { IconSet } from "../icons";

// Image resizing is @expo/image-utils' job; stub it so these tests stay fast.
jest.mock("@expo/image-utils", () => ({
  generateImageAsync: jest.fn(async (_options: unknown, image: any) => ({
    source: Buffer.from(
      `${image.width}x${image.height} transparent=${!image.removeTransparency}`,
    ),
    name: image.name,
  })),
  compositeImagesAsync: jest.fn(async () => Buffer.from("composite")),
}));

const FIXTURES = path.join(__dirname, "fixtures");
const PKG = "com.example.app";

const icons: IconSet = {
  red: { ios: "./icon.png", android: "./icon.png" },
  blue: {
    android: { foregroundImage: "./icon.png", backgroundColor: "#0000FF" },
  },
  iosOnly: { ios: "./icon.png" },
};

async function readManifest() {
  return AndroidConfig.Manifest.readAndroidManifestAsync(
    path.join(FIXTURES, "AndroidManifest.xml"),
  );
}

function aliasesOf(manifest: any): any[] {
  return (
    AndroidConfig.Manifest.getMainApplicationOrThrow(manifest)[
      "activity-alias"
    ] ?? []
  );
}

function metaOf(manifest: any): Record<string, string> {
  const app: any = AndroidConfig.Manifest.getMainApplicationOrThrow(manifest);
  return Object.fromEntries(
    (app["meta-data"] ?? []).map((m: any) => [
      m.$["android:name"],
      m.$["android:value"],
    ]),
  );
}

const DEEP_LINK = {
  action: [{ $: { "android:name": "android.intent.action.VIEW" } }],
  category: [
    { $: { "android:name": "android.intent.category.DEFAULT" } },
    { $: { "android:name": "android.intent.category.BROWSABLE" } },
  ],
  data: [{ $: { "android:scheme": "myapp" } }],
};

describe(setIconActivityAliases, () => {
  it("moves the launcher to a MainActivityDefault alias and adds one alias per android icon", async () => {
    const manifest = setIconActivityAliases(await readManifest(), icons, {
      packageName: PKG,
    });
    const aliases = aliasesOf(manifest);
    expect(aliases.map((a) => a.$["android:name"])).toEqual([
      `${PKG}.MainActivityDefault`,
      `${PKG}.MainActivityred`,
      `${PKG}.MainActivityblue`,
    ]);
    expect(aliases[0].$).toEqual({
      "android:name": `${PKG}.MainActivityDefault`,
      "android:enabled": "true",
      "android:exported": "true",
      "android:targetActivity": ".MainActivity",
      "android:icon": "@mipmap/ic_launcher",
      "android:roundIcon": "@mipmap/ic_launcher_round",
      "android:label": "@string/app_name",
    });
    expect(aliases[1].$).toMatchObject({
      "android:enabled": "false",
      "android:exported": "true",
      "android:icon": "@mipmap/ic_launcher_dynamic_red",
      "android:roundIcon": "@mipmap/ic_launcher_dynamic_red_round",
      "android:targetActivity": ".MainActivity",
      "android:label": "@string/app_name",
    });
    expect(aliases[2].$).toMatchObject({
      "android:icon": "@mipmap/ic_launcher_adaptive_blue",
      "android:roundIcon": "@mipmap/ic_launcher_adaptive_blue_round",
    });
    for (const alias of aliases) {
      expect(alias["intent-filter"]).toHaveLength(1);
      expect(isLauncherIntentFilter(alias["intent-filter"][0])).toBe(true);
    }
  });

  it("keeps MainActivity enabled, without the launcher filter but with its deep links", async () => {
    const manifest = await readManifest();
    const main: any = AndroidConfig.Manifest.getMainActivityOrThrow(manifest);
    main["intent-filter"].push(DEEP_LINK);
    setIconActivityAliases(manifest, icons, { packageName: PKG });
    expect(main.$["android:enabled"]).toBeUndefined();
    expect(main.$["android:exported"]).toBe("true");
    expect(main["intent-filter"]).toEqual([DEEP_LINK]);
    // Deep links resolve to exactly one component: aliases only launch.
    for (const alias of aliasesOf(manifest)) {
      expect(alias["intent-filter"]).not.toContainEqual(DEEP_LINK);
    }
  });

  it("is still runnable for `expo run:android`", async () => {
    const manifest = setIconActivityAliases(await readManifest(), icons, {
      packageName: PKG,
    });
    const runnable = AndroidConfig.Manifest.getRunnableActivity(manifest);
    expect(runnable?.$["android:name"]).toBe(".MainActivity");
  });

  it("writes the icon registry meta-data", async () => {
    const manifest = setIconActivityAliases(await readManifest(), icons, {
      packageName: PKG,
      retiredIcons: ["old"],
      moveShortcuts: false,
    });
    expect(metaOf(manifest)).toEqual({
      [META_DATA.mainActivity]: `${PKG}.MainActivity`,
      [META_DATA.aliasPrefix]: `${PKG}.MainActivity`,
      [META_DATA.icons]: "red,blue",
      [META_DATA.retired]: "old",
      [META_DATA.moveShortcuts]: "false",
    });
  });

  it("writes the followSystemTheme default as meta-data, and removes it when unset", async () => {
    let manifest = setIconActivityAliases(await readManifest(), icons, {
      packageName: PKG,
      followSystemTheme: { light: "DEFAULT", dark: "blue" },
    });
    expect(metaOf(manifest)).toMatchObject({
      [META_DATA.themeLight]: "DEFAULT",
      [META_DATA.themeDark]: "blue",
    });
    manifest = setIconActivityAliases(manifest, icons, { packageName: PKG });
    expect(metaOf(manifest)).not.toHaveProperty(META_DATA.themeLight);
    expect(metaOf(manifest)).not.toHaveProperty(META_DATA.themeDark);
  });

  it("keeps retired aliases disabled", async () => {
    const manifest = setIconActivityAliases(await readManifest(), icons, {
      packageName: PKG,
      retiredIcons: ["old"],
    });
    const retired = aliasesOf(manifest).find(
      (a) => a.$["android:name"] === `${PKG}.MainActivityold`,
    );
    expect(retired.$).toMatchObject({
      "android:enabled": "false",
      "android:icon": "@mipmap/ic_launcher",
    });
  });

  it("uses the per-icon label", async () => {
    const manifest = setIconActivityAliases(
      await readManifest(),
      {
        night: {
          android: {
            foregroundImage: "./icon.png",
            backgroundColor: "#000000",
            label: "Night",
          },
        },
      },
      { packageName: PKG },
    );
    expect(aliasesOf(manifest)[1].$["android:label"]).toBe("Night");
  });

  it("copies static shortcuts to every launcher alias", async () => {
    const manifest = await readManifest();
    const main: any = AndroidConfig.Manifest.getMainActivityOrThrow(manifest);
    main["meta-data"] = [
      {
        $: {
          "android:name": "android.app.shortcuts",
          "android:resource": "@xml/shortcuts",
        },
      },
    ];
    setIconActivityAliases(manifest, icons, { packageName: PKG });
    for (const alias of aliasesOf(manifest)) {
      expect(alias["meta-data"][0].$["android:resource"]).toBe(
        "@xml/shortcuts",
      );
    }
  });

  it("is idempotent across repeated runs", async () => {
    const once = setIconActivityAliases(await readManifest(), icons, {
      packageName: PKG,
    });
    const snapshot = JSON.stringify(once);
    const twice = setIconActivityAliases(once, icons, { packageName: PKG });
    expect(JSON.stringify(twice)).toBe(snapshot);
  });

  it("replaces 3.x aliases that carried every intent filter", async () => {
    const manifest = await readManifest();
    const main: any = AndroidConfig.Manifest.getMainActivityOrThrow(manifest);
    main["intent-filter"].push(DEEP_LINK);
    const app: any = AndroidConfig.Manifest.getMainApplicationOrThrow(manifest);
    app["activity-alias"] = [
      {
        $: { "android:name": `${PKG}.MainActivityred` },
        "intent-filter": JSON.parse(JSON.stringify(main["intent-filter"])),
      },
    ];
    setIconActivityAliases(manifest, icons, { packageName: PKG });
    const red = aliasesOf(manifest).find(
      (a) => a.$["android:name"] === `${PKG}.MainActivityred`,
    );
    expect(red["intent-filter"]).toHaveLength(1);
  });

  it("drops aliases of removed icons but keeps unrelated aliases", async () => {
    const manifest = setIconActivityAliases(await readManifest(), icons, {
      packageName: PKG,
    });
    const app: any = AndroidConfig.Manifest.getMainApplicationOrThrow(manifest);
    app["activity-alias"].push({
      $: { "android:name": `${PKG}.MainActivity.Share` },
    });
    setIconActivityAliases(
      manifest,
      { green: { android: "./icon.png" } },
      { packageName: PKG },
    );
    expect(aliasesOf(manifest).map((a) => a.$["android:name"])).toEqual([
      `${PKG}.MainActivity.Share`,
      `${PKG}.MainActivityDefault`,
      `${PKG}.MainActivitygreen`,
    ]);
  });

  it("keeps only the default alias when no icon has an android entry", async () => {
    const manifest = setIconActivityAliases(
      await readManifest(),
      { iosOnly: { ios: "./icon.png" } },
      { packageName: PKG },
    );
    expect(aliasesOf(manifest).map((a) => a.$["android:name"])).toEqual([
      `${PKG}.MainActivityDefault`,
    ]);
    expect(metaOf(manifest)[META_DATA.icons]).toBe("");
  });
});

describe("library AndroidManifest.xml", () => {
  // Merged into every app by Gradle, next to the aliases the plugin writes.
  const LIBRARY_MANIFEST = path.join(
    __dirname,
    "..",
    "..",
    "..",
    "android",
    "src",
    "main",
    "AndroidManifest.xml",
  );

  async function libraryApplication(): Promise<any> {
    const manifest =
      await AndroidConfig.Manifest.readAndroidManifestAsync(LIBRARY_MANIFEST);
    return (manifest.manifest as any).application[0];
  }

  it("declares a non-exported MY_PACKAGE_REPLACED receiver that repairs installs right after an update", async () => {
    const receivers: any[] = (await libraryApplication()).receiver ?? [];
    const receiver = receivers.find(
      (r) =>
        r.$["android:name"] ===
        "expo.modules.dynamicappicon.PackageReplacedReceiver",
    );
    expect(receiver).toBeDefined();
    expect(receiver.$["android:exported"]).toBe("false");
    expect(receiver.$["android:enabled"]).toBe("true");
    const actions = (receiver["intent-filter"] ?? []).flatMap((filter: any) =>
      (filter.action ?? []).map((a: any) => a.$["android:name"]),
    );
    expect(actions).toEqual(["android.intent.action.MY_PACKAGE_REPLACED"]);
  });

  it("keeps the notification trampoline out of the launcher", async () => {
    const activities: any[] = (await libraryApplication()).activity ?? [];
    const trampoline = activities.find(
      (a) =>
        a.$["android:name"] ===
        "expo.modules.dynamicappicon.NotificationLauncherActivity",
    );
    expect(trampoline).toBeDefined();
    expect(trampoline["intent-filter"]).toBeUndefined();
  });
});

describe("android resources", () => {
  let projectRoot: string;
  let resPath: string;

  beforeEach(async () => {
    projectRoot = await fs.promises.mkdtemp(path.join(os.tmpdir(), "edai-"));
    resPath = path.join(projectRoot, "android", "app", "src", "main", "res");
    await fs.promises.copyFile(
      path.join(FIXTURES, "icon.png"),
      path.join(projectRoot, "icon.png"),
    );
  });

  afterEach(async () => {
    await fs.promises.rm(projectRoot, { recursive: true, force: true });
  });

  const list = (folder: string) =>
    fs.readdirSync(path.join(resPath, folder)).sort();

  it("writes legacy and adaptive icons and nothing for ios-only keys", async () => {
    await writeAndroidIconsAsync(projectRoot, resPath, icons);
    expect(list("mipmap-hdpi")).toEqual([
      "ic_launcher_adaptive_blue.png",
      "ic_launcher_adaptive_blue_fg.png",
      "ic_launcher_adaptive_blue_round.png",
      "ic_launcher_dynamic_red.png",
      "ic_launcher_dynamic_red_round.png",
    ]);
    expect(list("drawable")).toEqual(["ic_launcher_adaptive_blue_bg.xml"]);
    expect(list("mipmap-anydpi-v26")).toEqual([
      "ic_launcher_adaptive_blue.xml",
      "ic_launcher_adaptive_blue_round.xml",
    ]);
    expect(
      fs.readFileSync(
        path.join(resPath, "drawable", "ic_launcher_adaptive_blue_bg.xml"),
        "utf8",
      ),
    ).toContain('android:color="#0000FF"');
  });

  it("renders launcher icons at 48dp and adaptive layers at 108dp per density", async () => {
    await writeAndroidIconsAsync(projectRoot, resPath, icons);
    const read = (folder: string, file: string) =>
      fs.readFileSync(path.join(resPath, folder, file), "utf8");
    expect(read("mipmap-mdpi", "ic_launcher_dynamic_red.png")).toMatch(
      /^48x48/,
    );
    expect(read("mipmap-xxxhdpi", "ic_launcher_dynamic_red.png")).toMatch(
      /^192x192/,
    );
    expect(read("mipmap-mdpi", "ic_launcher_adaptive_blue_fg.png")).toMatch(
      /^108x108 transparent=true/,
    );
    expect(read("mipmap-xxxhdpi", "ic_launcher_adaptive_blue_fg.png")).toMatch(
      /^432x432/,
    );
    expect(read("mipmap-xhdpi", "ic_launcher_adaptive_blue.png")).toMatch(
      /^96x96 transparent=false/,
    );
  });

  it("adds monochrome and background image layers", async () => {
    await writeAndroidIconsAsync(projectRoot, resPath, {
      themed: {
        android: {
          foregroundImage: "./icon.png",
          backgroundImage: "./icon.png",
          monochromeImage: "./icon.png",
        },
      },
    });
    expect(list("mipmap-hdpi")).toEqual([
      "ic_launcher_adaptive_themed.png",
      "ic_launcher_adaptive_themed_bgimg.png",
      "ic_launcher_adaptive_themed_fg.png",
      "ic_launcher_adaptive_themed_mono.png",
      "ic_launcher_adaptive_themed_round.png",
    ]);
    expect(fs.existsSync(path.join(resPath, "drawable"))).toBe(false);
    const xml = fs.readFileSync(
      path.join(
        resPath,
        "mipmap-anydpi-v26",
        "ic_launcher_adaptive_themed.xml",
      ),
      "utf8",
    );
    expect(xml).toContain(
      '<background android:drawable="@mipmap/ic_launcher_adaptive_themed_bgimg" />',
    );
    expect(xml).toContain(
      '<monochrome android:drawable="@mipmap/ic_launcher_adaptive_themed_mono" />',
    );
    expect(
      fs.readFileSync(
        path.join(resPath, "mipmap-hdpi", "ic_launcher_adaptive_themed.png"),
        "utf8",
      ),
    ).toBe("composite");
  });

  it("renders the adaptive XML without a monochrome layer when none is set", () => {
    const xml = renderAdaptiveIconXml("ic_launcher_adaptive_x", {
      hasMonochrome: false,
      hasBackgroundImage: false,
    });
    expect(xml).toContain('@drawable/ic_launcher_adaptive_x_bg"');
    expect(xml).not.toContain("monochrome");
  });

  it("removes 3.x adaptive files from drawable", async () => {
    fs.mkdirSync(path.join(resPath, "drawable"), { recursive: true });
    fs.writeFileSync(
      path.join(resPath, "drawable", "ic_launcher_adaptive_blue_fg.png"),
      "",
    );
    await writeAndroidIconsAsync(projectRoot, resPath, icons);
    expect(list("drawable")).toEqual(["ic_launcher_adaptive_blue_bg.xml"]);
  });

  it("removes files of renamed icons and keeps the app's own files", async () => {
    await writeAndroidIconsAsync(projectRoot, resPath, icons);
    fs.writeFileSync(path.join(resPath, "mipmap-hdpi", "ic_launcher.webp"), "");
    fs.writeFileSync(path.join(resPath, "drawable", "splash.xml"), "");
    // A file written by a release before 4.0 for a key that is still configured.
    fs.writeFileSync(path.join(resPath, "mipmap-hdpi", "red.png"), "");

    const renamed: IconSet = { crimson: { android: "./icon.png" } };
    await writeAndroidIconsAsync(projectRoot, resPath, renamed);
    await removeStaleAndroidResourcesAsync(resPath, renamed, ["red"]);

    expect(list("mipmap-hdpi")).toEqual([
      "ic_launcher.webp",
      "ic_launcher_dynamic_crimson.png",
      "ic_launcher_dynamic_crimson_round.png",
    ]);
    expect(list("drawable")).toEqual(["splash.xml"]);
    expect(list("mipmap-anydpi-v26")).toEqual([]);
  });

  it("fails with a clear message when an image is missing", async () => {
    await expect(
      writeAndroidIconsAsync(projectRoot, resPath, {
        red: { android: "./missing.png" },
      }),
    ).rejects.toThrow(/Icon "red" references image "\.\/missing\.png"/);
  });
});
