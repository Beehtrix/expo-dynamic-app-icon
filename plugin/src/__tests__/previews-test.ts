import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { PNG } from "pngjs";

import { IconSet } from "../icons";
import {
  PREVIEWS_DIR,
  PreviewSource,
  createRenderer,
  defaultIconEntry,
  generatePreviewsAsync,
  hashInputs,
  previewSourcesFor,
  renderPreviewsModule,
} from "../previews";

const FIXTURES = path.join(__dirname, "fixtures");

/** 48 px PNG, transparent except a white 16 px square in the middle. */
function centredDot(): Buffer {
  const png = new PNG({ width: 48, height: 48 });
  for (let y = 16; y < 32; y++) {
    for (let x = 16; x < 32; x++) {
      png.data.fill(255, (y * 48 + x) * 4, (y * 48 + x) * 4 + 4);
    }
  }
  return PNG.sync.write(png);
}

function tempProject(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "edai-previews-"));
  fs.copyFileSync(path.join(FIXTURES, "icon.png"), path.join(root, "icon.png"));
  fs.copyFileSync(
    path.join(FIXTURES, "icon.png"),
    path.join(root, "other.png"),
  );
  fs.writeFileSync(path.join(root, "dot.png"), centredDot());
  fs.mkdirSync(path.join(root, "sun.icon"));
  fs.writeFileSync(path.join(root, "sun.icon", "icon.json"), "{}");
  return root;
}

/** Fake renderer: a PNG-ish buffer that names its source. */
const fakeRenderer = jest.fn(async (source: PreviewSource, size: number) =>
  Buffer.from(`${source.kind}:${JSON.stringify(source)}@${size}`),
);

const appConfig = {
  icon: "./icon.png",
  android: {
    adaptiveIcon: { foregroundImage: "./icon.png", backgroundColor: "#112233" },
  },
};

const icons: IconSet = {
  red: { ios: "./icon.png", android: "./icon.png" },
  blue: {
    android: { foregroundImage: "./icon.png", backgroundColor: "#0000FF" },
  },
  sun: { ios: { icon: "./sun.icon" }, android: "./other.png" },
  moon: { ios: "./sun.icon" },
  custom: { ios: { icon: "./sun.icon" }, preview: "./other.png" },
};

let root: string;
beforeEach(() => {
  root = tempProject();
  fakeRenderer.mockClear();
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

describe(previewSourcesFor, () => {
  it("prefers an explicit preview, then iOS art, then Android art", () => {
    expect(previewSourcesFor("custom", icons.custom, true).base).toEqual({
      kind: "image",
      file: "./other.png",
    });
    expect(previewSourcesFor("red", icons.red, false)).toEqual({
      name: "red",
      base: { kind: "flat", file: "./icon.png" },
      android: null,
    });
    expect(previewSourcesFor("blue", icons.blue, false)).toEqual({
      name: "blue",
      base: {
        kind: "adaptive",
        foreground: "./icon.png",
        backgroundColor: "#0000FF",
        backgroundImage: undefined,
      },
      android: null,
    });
  });

  it("renders .icon alternates with ictool and falls back to Android art without it", () => {
    expect(previewSourcesFor("sun", icons.sun, true)).toEqual({
      name: "sun",
      base: { kind: "glass", file: "./sun.icon" },
      android: { kind: "flat", file: "./other.png" },
    });
    expect(previewSourcesFor("sun", icons.sun, false)).toEqual({
      name: "sun",
      base: { kind: "flat", file: "./other.png" },
      android: null,
    });
    expect(previewSourcesFor("moon", icons.moon, false).base).toBeNull();
  });

  it("reads the primary icon from the app config", () => {
    expect(defaultIconEntry(appConfig)).toEqual({
      ios: "./icon.png",
      android: { foregroundImage: "./icon.png", backgroundColor: "#112233" },
    });
    expect(
      defaultIconEntry({
        ios: { icon: { light: "./l.png" } },
        icon: "./x.png",
      }),
    ).toEqual({ ios: { light: "./l.png" }, android: "./x.png" });
    expect(defaultIconEntry({})).toEqual({
      ios: undefined,
      android: undefined,
    });
  });
});

describe(renderPreviewsModule, () => {
  it("requires every preview relative to the module, with an Android branch when needed", () => {
    const content = renderPreviewsModule(
      [
        { name: "DEFAULT", base: "DEFAULT.png" },
        { name: "sun", base: "sun.png", android: "sun.android.png" },
      ],
      path.join(root, "src", "previews.ts"),
      path.join(root, PREVIEWS_DIR),
    );
    expect(content).toContain(
      '"DEFAULT": require("../.expo-dynamic-app-icon/previews/DEFAULT.png"),',
    );
    expect(content).toContain(
      '"sun": Platform.OS === "android" ? require("../.expo-dynamic-app-icon/previews/sun.android.png") : require("../.expo-dynamic-app-icon/previews/sun.png"),',
    );
    expect(content).toContain('import { Platform } from "react-native";');
    expect(content).toContain("export const iconPreviews: IconPreviews = {");
    expect(content).toContain("registerIconPreviews(iconPreviews);");
  });

  it("writes plain JavaScript for .js modules", () => {
    const content = renderPreviewsModule(
      [{ name: "red", base: "red.png" }],
      path.join(root, "previews.js"),
      path.join(root, PREVIEWS_DIR),
    );
    expect(content).toContain(
      '"red": require("./.expo-dynamic-app-icon/previews/red.png"),',
    );
    expect(content).not.toContain("import type");
    expect(content).toContain("export const iconPreviews = {");
    expect(content).not.toContain("Platform");
  });
});

describe(generatePreviewsAsync, () => {
  const run = (
    overrides: Partial<Parameters<typeof generatePreviewsAsync>[0]> = {},
  ) =>
    generatePreviewsAsync({
      projectRoot: root,
      config: appConfig,
      icons,
      module: "expo-dynamic-app-icon-previews.ts",
      size: 64,
      ictool: null,
      renderer: fakeRenderer,
      ...overrides,
    });

  it("writes a preview per icon, a manifest and the module", async () => {
    const warn = jest.fn();
    const result = await run({ warn });
    expect(result.written.sort()).toEqual([
      "DEFAULT.android.png",
      "DEFAULT.png",
      "blue.png",
      "custom.png",
      "red.png",
      "sun.png",
    ]);
    expect(result.skipped).toEqual([
      { name: "moon", reason: expect.stringMatching(/ictool was not found/) },
    ]);
    expect(warn).toHaveBeenCalledWith(
      expect.stringMatching(/No picker preview for "moon"/),
    );
    expect(result.module).toBe("written");
    const dir = path.join(root, PREVIEWS_DIR);
    expect(fs.readdirSync(dir).sort()).toEqual([
      "DEFAULT.android.png",
      "DEFAULT.png",
      "blue.png",
      "custom.png",
      "manifest.json",
      "red.png",
      "sun.png",
    ]);
    const manifest = JSON.parse(
      fs.readFileSync(path.join(dir, "manifest.json"), "utf8"),
    );
    expect(manifest.sources["blue.png"]).toEqual({
      icon: "blue",
      inputs: ["./icon.png"],
      sha1: hashInputs(root, ["./icon.png"]),
    });
    expect(manifest.sources["DEFAULT.android.png"].icon).toBe("DEFAULT");
    const module = fs.readFileSync(
      path.join(root, "expo-dynamic-app-icon-previews.ts"),
      "utf8",
    );
    expect(module).toContain('"red": require(');
    expect(module).not.toContain('"moon"');
  });

  it("renders nothing again when the sources are unchanged", async () => {
    await run();
    fakeRenderer.mockClear();
    const result = await run();
    expect(fakeRenderer).not.toHaveBeenCalled();
    expect(result.written).toEqual([]);
    expect(result.module).toBe("unchanged");
  });

  it("renders again when a source image or the size changes", async () => {
    await run();
    fakeRenderer.mockClear();
    fs.writeFileSync(path.join(root, "other.png"), "changed");
    await run();
    expect(
      fakeRenderer.mock.calls.map(([source]) => (source as any).file).sort(),
    ).toEqual(["./other.png", "./other.png"]);
    fakeRenderer.mockClear();
    await run({ size: 96 });
    expect(fakeRenderer).toHaveBeenCalledTimes(6);
  });

  it("deletes previews of removed icons and keeps other files", async () => {
    await run();
    const dir = path.join(root, PREVIEWS_DIR);
    fs.writeFileSync(path.join(dir, "mine.png"), "user file");
    const { red: _red, ...rest } = icons;
    await run({ icons: rest });
    expect(fs.existsSync(path.join(dir, "red.png"))).toBe(false);
    expect(fs.existsSync(path.join(dir, "mine.png"))).toBe(true);
  });

  it("skips an icon whose image is missing, with a warning", async () => {
    const warn = jest.fn();
    const result = await run({
      icons: { gone: { ios: "./missing.png" } },
      warn,
    });
    expect(result.skipped).toEqual([
      { name: "gone", reason: expect.stringMatching(/ENOENT|no such file/) },
    ]);
    expect(warn).toHaveBeenCalledTimes(1);
  });
});

describe(createRenderer, () => {
  // Real rendering with @expo/image-utils and pngjs.
  it("composites adaptive layers and crops to the visible area", async () => {
    const render = createRenderer(root, null);
    const png = PNG.sync.read(
      await render(
        {
          kind: "adaptive",
          foreground: "./dot.png",
          backgroundColor: "#FF0000",
        },
        72,
      ),
    );
    expect(png.width).toBe(72);
    expect(png.height).toBe(72);
    const pixel = (x: number, y: number) =>
      Array.from(png.data.subarray((y * 72 + x) * 4, (y * 72 + x) * 4 + 4));
    // Corner: background colour. Centre: the foreground, scaled to the 108dp
    // layer and cropped to the 72dp viewport (16/48 of 108 = 36 px wide).
    expect(pixel(0, 0)).toEqual([255, 0, 0, 255]);
    expect(pixel(36, 36)).toEqual([255, 255, 255, 255]);
    expect(pixel(36, 16)).toEqual([255, 0, 0, 255]);
  });

  it("flattens iOS art onto an opaque square", async () => {
    const render = createRenderer(root, null);
    const png = PNG.sync.read(
      await render({ kind: "flat", file: "./icon.png" }, 48),
    );
    expect(png.width).toBe(48);
    for (let i = 3; i < png.data.length; i += 4) {
      expect(png.data[i]).toBe(255);
    }
  });

  it("needs ictool for .icon sources", async () => {
    const render = createRenderer(root, null);
    await expect(
      render({ kind: "glass", file: "./sun.icon" }, 48),
    ).rejects.toThrow(/ictool/);
  });
});

describe(hashInputs, () => {
  it("hashes file bytes and folder contents like the CLI doctor", () => {
    fs.writeFileSync(path.join(root, "abc.txt"), "abc");
    fs.mkdirSync(path.join(root, "x.icon"));
    fs.writeFileSync(path.join(root, "x.icon", "icon.json"), "{}");
    // Same literals as cli/src/tests/doctor-test.ts.
    expect(hashInputs(root, ["./abc.txt"])).toBe(
      "a9993e364706816aba3e25717850c26c9cd0d89d",
    );
    expect(hashInputs(root, ["./abc.txt", "./x.icon"])).toBe(
      "f945306eafa80a438859f6a3a08a9d15ae5eb927",
    );
  });
});
