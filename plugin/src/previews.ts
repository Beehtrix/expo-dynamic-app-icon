import { generateImageAsync } from "@expo/image-utils";
import { execFileSync } from "child_process";
import * as crypto from "crypto";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { PNG } from "pngjs";

import {
  ConfigPlugin,
  WarningAggregator,
  withDangerousMod,
} from "./configPlugins";
import {
  AndroidAdaptiveIconConfig,
  IconSet,
  IosIconSet,
  getGlassIconPath,
} from "./icons";

const WARNING_TAG = "@howincodes/expo-dynamic-app-icon";
const MODULE_NAME = "@howincodes/expo-dynamic-app-icon";
/** Bump when the rendering changes, so cached previews are rendered again. */
const RENDER_VERSION = 2;

/** Folder of the generated PNGs, relative to the project root. */
export const PREVIEWS_DIR = path.join(".expo-dynamic-app-icon", "previews");
const MANIFEST_FILE = "manifest.json";
const DEFAULT_KEY = "DEFAULT";
/** Android adaptive icons: 108dp layers, of which the launcher shows the middle 72dp. */
const ADAPTIVE_LAYER_DP = 108;
const ADAPTIVE_VIEWPORT_DP = 72;

/** Where a preview comes from. */
export type PreviewSource =
  /** An explicit `preview` image, kept as drawn (transparency included). */
  | { kind: "image"; file: string }
  /** iOS art or a legacy Android image: flattened onto white like the platform does. */
  | { kind: "flat"; file: string }
  /** Android adaptive layers, composited and cropped to the visible area. */
  | {
      kind: "adaptive";
      foreground: string;
      backgroundColor?: string;
      backgroundImage?: string;
    }
  /** An Icon Composer `.icon` folder, rendered with Xcode's `ictool`. */
  | { kind: "glass"; file: string };

export type PreviewEntry = {
  /** Icon name, or `"DEFAULT"`. */
  name: string;
  /** Preview used on iOS and web (and Android when `android` is not set). */
  base: PreviewSource | null;
  /** Android-only preview, when the Android art differs. */
  android: PreviewSource | null;
};

export type PreviewsResult = {
  /** Previews written in this run (others were unchanged). */
  written: string[];
  /** Icons without a preview, with the reason. */
  skipped: { name: string; reason: string }[];
  module: "written" | "unchanged";
};

type Manifest = {
  version: number;
  /** File name -> hash of what it was rendered from. */
  files: Record<string, string>;
  /**
   * File name -> the images it was rendered from (relative to the project
   * root) and a SHA-1 of their bytes. `expo-dynamic-app-icon doctor` uses it
   * to report stale previews without loading the plugin.
   */
  sources: Record<string, { icon: string; inputs: string[]; sha1: string }>;
};

function isAdaptive(android: unknown): android is AndroidAdaptiveIconConfig {
  return !!android && typeof android === "object";
}

/** The flat PNG of an iOS entry (string or `light`), or `null` for `.icon` and missing entries. */
function iosPng(ios: IosIconSet | undefined): string | null {
  if (!ios || getGlassIconPath(ios)) return null;
  if (typeof ios === "string") return ios;
  if ("light" in ios && typeof ios.light === "string") return ios.light;
  return null;
}

function androidSource(android: unknown): PreviewSource | null {
  if (typeof android === "string" && android) {
    return { kind: "flat", file: android };
  }
  if (isAdaptive(android) && android.foregroundImage) {
    return {
      kind: "adaptive",
      foreground: android.foregroundImage,
      backgroundColor: android.backgroundColor,
      backgroundImage: android.backgroundImage,
    };
  }
  return null;
}

/**
 * Pick the sources for one icon. Order for the shared preview: explicit
 * `preview`, iOS PNG, `.icon` (needs `ictool`), Android art. Android gets its
 * own preview from the Android art when the shared one came from iOS art.
 */
export function previewSourcesFor(
  name: string,
  entry: { ios?: IosIconSet; android?: unknown; preview?: string },
  hasIctool: boolean,
): PreviewEntry {
  const android = androidSource(entry.android);
  if (entry.preview) {
    return {
      name,
      base: { kind: "image", file: entry.preview },
      android: null,
    };
  }
  const png = iosPng(entry.ios);
  if (png) {
    // The same flat image on both platforms needs only one file.
    const same = android?.kind === "flat" && android.file === png;
    return {
      name,
      base: { kind: "flat", file: png },
      android: same ? null : android,
    };
  }
  const glass = getGlassIconPath(entry.ios);
  if (glass && hasIctool) {
    return { name, base: { kind: "glass", file: glass }, android };
  }
  return { name, base: android, android: null };
}

/** The primary icon, from the app config (`ios.icon`, `icon`, `android.adaptiveIcon`, `android.icon`). */
export function defaultIconEntry(config: any): {
  ios?: IosIconSet;
  android?: unknown;
} {
  const ios = config?.ios?.icon ?? config?.icon;
  const adaptive = config?.android?.adaptiveIcon;
  const android = adaptive?.foregroundImage
    ? {
        ...adaptive,
        backgroundColor: adaptive.backgroundImage
          ? adaptive.backgroundColor
          : (adaptive.backgroundColor ?? "#FFFFFF"),
      }
    : (config?.android?.icon ?? config?.icon);
  return { ios: ios ?? undefined, android: android ?? undefined };
}

// ------------------------------------------------------------------ ictool

/** Candidate paths of Xcode's Icon Composer command line tool. */
function ictoolCandidates(): string[] {
  const inApp = (xcode: string) =>
    path.join(
      xcode,
      "Contents",
      "Applications",
      "Icon Composer.app",
      "Contents",
      "Executables",
      "ictool",
    );
  const out: string[] = [];
  if (process.env.EXPO_DYNAMIC_APP_ICON_ICTOOL) {
    out.push(process.env.EXPO_DYNAMIC_APP_ICON_ICTOOL);
  }
  try {
    const developer = execFileSync("xcode-select", ["-p"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    // .../Xcode.app/Contents/Developer -> .../Xcode.app
    if (developer.endsWith(path.join("Contents", "Developer"))) {
      out.push(inApp(path.dirname(path.dirname(developer))));
    }
  } catch {
    // No Xcode tools.
  }
  out.push(inApp("/Applications/Xcode.app"));
  return out;
}

/** Path of `ictool`, or `null` (not macOS, or no Xcode 26+). */
export function findIctool(): string | null {
  if (process.env.EXPO_DYNAMIC_APP_ICON_ICTOOL === "") return null;
  if (
    process.platform !== "darwin" &&
    !process.env.EXPO_DYNAMIC_APP_ICON_ICTOOL
  ) {
    return null;
  }
  return ictoolCandidates().find((file) => fs.existsSync(file)) ?? null;
}

// --------------------------------------------------------------- rendering

async function render(
  projectRoot: string,
  file: string,
  size: number,
  options: { flatten: boolean; resizeMode: "cover" | "contain" },
): Promise<Buffer> {
  const { source } = await generateImageAsync(
    { projectRoot, cacheType: `expo-dynamic-app-icon-preview` },
    {
      src: file,
      width: size,
      height: size,
      resizeMode: options.resizeMode,
      removeTransparency: options.flatten,
      backgroundColor: options.flatten ? "#ffffff" : "transparent",
    },
  );
  return source;
}

function parseColor(hex: string): [number, number, number, number] {
  let value = hex.replace(/^#/, "");
  if (value.length === 3 || value.length === 4) {
    value = value
      .split("")
      .map((c) => c + c)
      .join("");
  }
  // Android colours are #RRGGBB or #AARRGGBB.
  const argb = value.length === 8 ? value : `ff${value}`;
  const n = (i: number) => parseInt(argb.slice(i, i + 2), 16);
  return [n(2), n(4), n(6), n(0)];
}

/** Source-over blend of `top` onto `bottom` (same size, RGBA). */
function blend(bottom: PNG, top: PNG) {
  const a = bottom.data;
  const b = top.data;
  for (let i = 0; i < a.length; i += 4) {
    const ta = b[i + 3] / 255;
    if (ta === 0) continue;
    const ba = a[i + 3] / 255;
    const outA = ta + ba * (1 - ta);
    for (let c = 0; c < 3; c++) {
      a[i + c] = Math.round(
        (b[i + c] * ta + a[i + c] * ba * (1 - ta)) / (outA || 1),
      );
    }
    a[i + 3] = Math.round(outA * 255);
  }
}

function crop(image: PNG, size: number): PNG {
  const out = new PNG({ width: size, height: size });
  const offset = Math.floor((image.width - size) / 2);
  for (let y = 0; y < size; y++) {
    const from = ((y + offset) * image.width + offset) * 4;
    image.data.copy(out.data, y * size * 4, from, from + size * 4);
  }
  return out;
}

async function renderAdaptive(
  projectRoot: string,
  source: Extract<PreviewSource, { kind: "adaptive" }>,
  size: number,
): Promise<Buffer> {
  const layer = Math.round((size * ADAPTIVE_LAYER_DP) / ADAPTIVE_VIEWPORT_DP);
  const canvas = new PNG({ width: layer, height: layer });
  if (source.backgroundImage) {
    const bg = PNG.sync.read(
      await render(
        projectRoot,
        path.resolve(projectRoot, source.backgroundImage),
        layer,
        {
          flatten: false,
          resizeMode: "cover",
        },
      ),
    );
    blend(canvas, bg);
  } else {
    const [r, g, b, a] = parseColor(source.backgroundColor ?? "#FFFFFF");
    for (let i = 0; i < canvas.data.length; i += 4) {
      canvas.data[i] = r;
      canvas.data[i + 1] = g;
      canvas.data[i + 2] = b;
      canvas.data[i + 3] = a;
    }
  }
  const fg = PNG.sync.read(
    await render(
      projectRoot,
      path.resolve(projectRoot, source.foreground),
      layer,
      {
        flatten: false,
        resizeMode: "contain",
      },
    ),
  );
  blend(canvas, fg);
  return PNG.sync.write(crop(canvas, size));
}

function renderGlass(ictool: string, file: string, size: number): Buffer {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "edai-preview-"));
  const out = path.join(dir, "preview.png");
  try {
    execFileSync(
      ictool,
      [
        file,
        "--export-image",
        "--output-file",
        out,
        "--platform",
        "iOS",
        "--rendition",
        "Default",
        "--width",
        String(size),
        "--height",
        String(size),
        "--scale",
        "1",
      ],
      { stdio: ["ignore", "ignore", "pipe"], timeout: 60_000 },
    );
    // ictool writes 16-bit PNGs; re-encode as 8-bit RGBA (a third of the size).
    return PNG.sync.write(PNG.sync.read(fs.readFileSync(out)));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

export type PreviewRenderer = (
  source: PreviewSource,
  size: number,
) => Promise<Buffer>;

/** Render a preview source to a PNG buffer of `size` x `size`. */
export function createRenderer(
  projectRoot: string,
  ictool: string | null,
): PreviewRenderer {
  return async (source, size) => {
    switch (source.kind) {
      case "image":
        return render(
          projectRoot,
          path.resolve(projectRoot, source.file),
          size,
          {
            flatten: false,
            resizeMode: "contain",
          },
        );
      case "flat":
        return render(
          projectRoot,
          path.resolve(projectRoot, source.file),
          size,
          {
            flatten: true,
            resizeMode: "cover",
          },
        );
      case "adaptive":
        return renderAdaptive(projectRoot, source, size);
      case "glass":
        if (!ictool) throw new Error("ictool is not available");
        return renderGlass(
          ictool,
          path.resolve(projectRoot, source.file),
          size,
        );
    }
  };
}

// ------------------------------------------------------------------ hashing

function hashPath(hash: crypto.Hash, file: string) {
  const stat = fs.statSync(file);
  if (stat.isDirectory()) {
    for (const child of fs.readdirSync(file).sort()) {
      hash.update(`\0${child}\0`);
      hashPath(hash, path.join(file, child));
    }
  } else {
    hash.update(fs.readFileSync(file));
  }
}

/** The image files (or `.icon` folders) a preview source reads. */
export function sourceInputs(source: PreviewSource): string[] {
  return source.kind === "adaptive"
    ? [source.foreground, source.backgroundImage].filter(
        (f): f is string => !!f,
      )
    : [source.file];
}

/**
 * SHA-1 of the bytes of `inputs` (folders: every file, in sorted order).
 * Mirrored by the CLI doctor; keep both in step.
 */
export function hashInputs(projectRoot: string, inputs: string[]): string {
  const hash = crypto.createHash("sha1");
  for (const file of inputs) hashPath(hash, path.resolve(projectRoot, file));
  return hash.digest("hex");
}

/** Hash of everything a preview is rendered from. Throws when a source file is missing. */
export function hashSource(
  projectRoot: string,
  source: PreviewSource,
  size: number,
): string {
  const hash = crypto.createHash("sha1");
  hash.update(JSON.stringify({ v: RENDER_VERSION, size, source }));
  for (const file of sourceInputs(source)) {
    hashPath(hash, path.resolve(projectRoot, file));
  }
  return hash.digest("hex");
}

// ------------------------------------------------------------------ module

function toPosix(file: string) {
  return file.split(path.sep).join("/");
}

/** Contents of the generated previews module. */
export function renderPreviewsModule(
  entries: { name: string; base: string; android?: string }[],
  moduleFile: string,
  previewsDir: string,
): string {
  const typescript = /\.tsx?$/.test(moduleFile);
  const moduleDir = path.dirname(moduleFile);
  const req = (file: string) => {
    let rel = toPosix(path.relative(moduleDir, path.join(previewsDir, file)));
    // ".expo-dynamic-app-icon/..." is not relative for Metro: it needs "./".
    if (!rel.startsWith("./") && !rel.startsWith("../")) rel = `./${rel}`;
    return `require(${JSON.stringify(rel)})`;
  };
  const lines = entries.map(({ name, base, android }) => {
    const value = android
      ? `Platform.OS === "android" ? ${req(android)} : ${req(base)}`
      : req(base);
    return `  ${JSON.stringify(name)}: ${value},`;
  });
  const usesPlatform = entries.some((entry) => entry.android);
  return [
    "// Generated by @howincodes/expo-dynamic-app-icon at prebuild. Do not edit.",
    "// Import it once, for example at the top of App.tsx:",
    `//   import "./${toPosix(path.basename(moduleFile)).replace(/\.(tsx?|jsx?)$/, "")}";`,
    "// Commit it together with the .expo-dynamic-app-icon/previews folder.",
    "/* eslint-disable */",
    ...(usesPlatform ? ['import { Platform } from "react-native";'] : []),
    `import { registerIconPreviews } from "${MODULE_NAME}";`,
    ...(typescript
      ? [`import type { IconPreviews } from "${MODULE_NAME}";`]
      : []),
    "",
    `export const iconPreviews${typescript ? ": IconPreviews" : ""} = {`,
    ...lines,
    "};",
    "",
    "registerIconPreviews(iconPreviews);",
    "",
    "export default iconPreviews;",
    "",
  ].join("\n");
}

function writeIfChanged(file: string, content: Buffer | string): boolean {
  const next = Buffer.isBuffer(content) ? content : Buffer.from(content);
  if (fs.existsSync(file) && fs.readFileSync(file).equals(next)) return false;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, next);
  fs.renameSync(tmp, file);
  return true;
}

function readManifest(dir: string): Manifest {
  try {
    const raw = JSON.parse(
      fs.readFileSync(path.join(dir, MANIFEST_FILE), "utf8"),
    );
    if (raw && typeof raw.files === "object") {
      return { ...raw, sources: raw.sources ?? {} };
    }
  } catch {
    // First run, or an unreadable manifest: render everything.
  }
  return { version: RENDER_VERSION, files: {}, sources: {} };
}

export type GeneratePreviewsOptions = {
  projectRoot: string;
  /** The app config, for the primary icon. */
  config: any;
  icons: IconSet;
  module: string;
  size: number;
  /** Path of `ictool`; default: {@link findIctool}. `null` = not available. */
  ictool?: string | null;
  /** Default: renders with @expo/image-utils, pngjs and ictool. */
  renderer?: PreviewRenderer;
  warn?: (message: string) => void;
};

/**
 * Render a preview per icon (and the primary icon) into
 * `.expo-dynamic-app-icon/previews` and write the module that registers them.
 * Unchanged sources are not rendered again; files are written only when
 * their content changes; previews of removed icons are deleted.
 */
export async function generatePreviewsAsync(
  options: GeneratePreviewsOptions,
): Promise<PreviewsResult> {
  const { projectRoot, size, icons } = options;
  const warn = options.warn ?? (() => {});
  const ictool = options.ictool === undefined ? findIctool() : options.ictool;
  const renderer = options.renderer ?? createRenderer(projectRoot, ictool);
  const dir = path.join(projectRoot, PREVIEWS_DIR);
  const previous = readManifest(dir);
  const manifest: Manifest = {
    version: RENDER_VERSION,
    files: {},
    sources: {},
  };
  const result: PreviewsResult = {
    written: [],
    skipped: [],
    module: "unchanged",
  };

  const entries = [
    previewSourcesFor(DEFAULT_KEY, defaultIconEntry(options.config), !!ictool),
    ...Object.keys(icons).map((name) =>
      previewSourcesFor(name, icons[name], !!ictool),
    ),
  ];

  const produce = async (
    icon: string,
    fileName: string,
    source: PreviewSource,
  ) => {
    const file = path.join(dir, fileName);
    const hash = hashSource(projectRoot, source, size);
    if (previous.files[fileName] !== hash || !fs.existsSync(file)) {
      const png = await renderer(source, size);
      if (writeIfChanged(file, png)) result.written.push(fileName);
    }
    const inputs = sourceInputs(source);
    manifest.files[fileName] = hash;
    manifest.sources[fileName] = {
      icon,
      inputs,
      sha1: hashInputs(projectRoot, inputs),
    };
  };

  const moduleEntries: { name: string; base: string; android?: string }[] = [];
  for (const entry of entries) {
    if (!entry.base) {
      const glass =
        entry.name === DEFAULT_KEY
          ? getGlassIconPath(defaultIconEntry(options.config).ios)
          : getGlassIconPath(icons[entry.name]?.ios);
      const reason = glass
        ? `"${glass}" is an Icon Composer file and Xcode's ictool was not found. Add a "preview" image to the icon, or prebuild on a Mac with Xcode 26+.`
        : "no image to render it from";
      result.skipped.push({ name: entry.name, reason });
      if (entry.name !== DEFAULT_KEY || glass) {
        warn(`No picker preview for "${entry.name}": ${reason}`);
      }
      continue;
    }
    try {
      const base = `${entry.name}.png`;
      await produce(entry.name, base, entry.base);
      let android: string | undefined;
      if (entry.android) {
        android = `${entry.name}.android.png`;
        await produce(entry.name, android, entry.android);
      }
      moduleEntries.push({ name: entry.name, base, android });
    } catch (error: any) {
      const reason = error?.message ?? String(error);
      result.skipped.push({ name: entry.name, reason });
      warn(`No picker preview for "${entry.name}": ${reason}`);
    }
  }

  // Remove previews this plugin wrote before for icons that are gone.
  for (const fileName of Object.keys(previous.files)) {
    if (
      !(fileName in manifest.files) &&
      !fileName.includes("/") &&
      !fileName.includes("\\")
    ) {
      fs.rmSync(path.join(dir, fileName), { force: true });
    }
  }
  if (
    Object.keys(manifest.files).length ||
    Object.keys(previous.files).length
  ) {
    writeIfChanged(
      path.join(dir, MANIFEST_FILE),
      JSON.stringify(manifest, null, 2) + "\n",
    );
  }

  const moduleFile = path.resolve(projectRoot, options.module);
  const content = renderPreviewsModule(moduleEntries, moduleFile, dir);
  result.module = writeIfChanged(moduleFile, content) ? "written" : "unchanged";
  return result;
}

/**
 * Generate the previews at prebuild. Registered for both platforms so it runs
 * whichever platform is prebuilt; the second run finds nothing to do.
 */
const warned = new Set<string>();

export const withIconPreviews: ConfigPlugin<{
  icons: IconSet;
  module: string;
  size: number;
}> = (config, props) => {
  for (const platform of ["ios", "android"] as const) {
    config = withDangerousMod(config, [
      platform,
      async (config) => {
        if (process.env.EXPO_DYNAMIC_APP_ICON_SKIP_PREVIEWS === "1") {
          return config;
        }
        const warn = (message: string) => {
          // Both platform runs find the same problems; say each once.
          if (warned.has(message)) return;
          warned.add(message);
          if (platform === "ios") {
            WarningAggregator.addWarningIOS(WARNING_TAG, message);
          } else {
            WarningAggregator.addWarningAndroid(WARNING_TAG, message);
          }
        };
        try {
          await generatePreviewsAsync({
            projectRoot: config.modRequest.projectRoot,
            config,
            icons: props.icons,
            module: props.module,
            size: props.size,
            warn,
          });
        } catch (error: any) {
          warn(
            `Picker previews were not generated (${error?.message ?? error}). Set "previews": false to turn them off.`,
          );
        }
        return config;
      },
    ]);
  }
  return config;
};
