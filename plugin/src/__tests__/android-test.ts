import { AndroidConfig } from "expo/config-plugins";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";

import {
  removeStaleAndroidResourcesAsync,
  setIconActivityAliases,
  writeAndroidIconsAsync,
} from "../android";
import { IconSet } from "../icons";

// Image resizing is @expo/image-utils' job; stub it so these tests stay fast.
jest.mock("@expo/image-utils", () => ({
  generateImageAsync: jest.fn(async (_options: unknown, image: any) => ({
    source: Buffer.from(`${image.width}x${image.height}`),
    name: image.name,
  })),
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

describe(setIconActivityAliases, () => {
  it("adds one alias per icon with an android entry only", async () => {
    const manifest = setIconActivityAliases(await readManifest(), icons, {
      packageName: PKG,
    });
    const aliases = aliasesOf(manifest);
    expect(aliases.map((a) => a.$["android:name"])).toEqual([
      `${PKG}.MainActivityred`,
      `${PKG}.MainActivityblue`,
    ]);
    expect(aliases[0].$).toMatchObject({
      "android:enabled": "false",
      "android:exported": "true",
      "android:icon": "@mipmap/ic_launcher_dynamic_red",
      "android:roundIcon": "@mipmap/ic_launcher_dynamic_red_round",
      "android:targetActivity": ".MainActivity",
      "android:label": "@string/app_name",
    });
    expect(aliases[1].$["android:icon"]).toBe(
      "@mipmap/ic_launcher_adaptive_blue",
    );
  });

  it("copies the main activity intent filters", async () => {
    const manifest = await readManifest();
    const main: any = AndroidConfig.Manifest.getMainActivityOrThrow(manifest);
    main["intent-filter"].push({
      action: [{ $: { "android:name": "android.intent.action.VIEW" } }],
      data: [{ $: { "android:scheme": "myapp" } }],
    });
    const aliases = aliasesOf(
      setIconActivityAliases(manifest, icons, { packageName: PKG }),
    );
    expect(aliases[0]["intent-filter"]).toEqual(main["intent-filter"]);
    expect(aliases[0]["intent-filter"]).not.toBe(main["intent-filter"]);
  });

  it("is idempotent across repeated runs", async () => {
    const once = setIconActivityAliases(await readManifest(), icons, {
      packageName: PKG,
    });
    const snapshot = JSON.stringify(once);
    const twice = setIconActivityAliases(once, icons, { packageName: PKG });
    expect(JSON.stringify(twice)).toBe(snapshot);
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
      `${PKG}.MainActivitygreen`,
    ]);
  });

  it("adds no aliases when no icon has an android entry", async () => {
    const manifest = setIconActivityAliases(
      await readManifest(),
      { iosOnly: { ios: "./icon.png" } },
      { packageName: PKG },
    );
    expect(aliasesOf(manifest)).toEqual([]);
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
      "ic_launcher_dynamic_red.png",
      "ic_launcher_dynamic_red_round.png",
    ]);
    expect(list("drawable")).toEqual([
      "ic_launcher_adaptive_blue_bg.xml",
      "ic_launcher_adaptive_blue_fg.png",
    ]);
    expect(list("mipmap-anydpi-v26")).toEqual([
      "ic_launcher_adaptive_blue.xml",
    ]);
    expect(
      fs.readFileSync(
        path.join(resPath, "drawable", "ic_launcher_adaptive_blue_bg.xml"),
        "utf8",
      ),
    ).toContain('android:color="#0000FF"');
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
