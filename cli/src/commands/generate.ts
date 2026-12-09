/**
 * `expo-dynamic-app-icon generate`: one source image -> every layer the plugin needs.
 */
import * as fs from 'fs';
import * as path from 'path';

import { IconEntry, writeIconToStaticConfig, WriteResult } from '../config';
import {
  Color,
  contentBounds,
  contentRadius,
  createImage,
  crop,
  drawOver,
  edgeColor,
  encodePng,
  flatten,
  grayscale,
  keyOut,
  mask,
  parseHexColor,
  readPng,
  resize,
  Rgba,
  silhouette,
  sniffFormat,
  toHex,
} from '../image';
import { ADAPTIVE, IOS_ICON_SIZE, validateKey } from '../rules';
import { formatBytes, Painter, symbols } from '../ui';

/** How the foreground was separated from the background. */
export type SourceMode =
  /** The source already has a transparent background. */
  | 'transparent'
  /** Opaque source on a solid color: the color was keyed out. */
  | 'solid-background'
  /** Opaque artwork with a busy background: no foreground could be separated. */
  | 'full-bleed';

export type GeneratedFile = {
  role: 'ios-light' | 'ios-dark' | 'ios-tinted' | 'android-foreground' | 'android-monochrome' | 'android-round-preview' | 'preview';
  file: string;
  /** Path relative to the project root, "./" prefixed, POSIX separators. */
  configPath: string;
  width: number;
  height: number;
  bytes: number;
  description: string;
};

export type GenerateOptions = {
  projectRoot: string;
  source: string;
  name: string;
  background?: string;
  out?: string;
  force?: boolean;
  write?: boolean;
};

export type GenerateResult = {
  name: string;
  source: { path: string; width: number; height: number; mode: SourceMode };
  backgroundColor: string;
  outDir: string;
  files: GeneratedFile[];
  entry: IconEntry;
  warnings: string[];
  written: WriteResult | null;
};

export class UsageError extends Error {}

export const DEFAULT_OUT = 'assets/icons';
const PREVIEW_SIZE = 192; // 64pt @3x
const ROUND_PREVIEW_SIZE = 512;
const OUTPUT_FILES = [
  'ios-light.png',
  'ios-dark.png',
  'ios-tinted.png',
  'android-foreground.png',
  'android-monochrome.png',
  'android-round-preview.png',
  'preview.png',
];

export function generateIcon(opts: GenerateOptions): GenerateResult {
  const warnings: string[] = [];
  const { projectRoot, name } = opts;

  const keyProblems = validateKey(name);
  const keyErrors = keyProblems.filter((p) => p.level === 'error');
  if (keyErrors.length) {
    throw new UsageError(keyErrors.map((p) => `${p.message}${p.hint ? ` ${p.hint}` : ''}`).join('\n'));
  }
  warnings.push(...keyProblems.map((p) => p.message));

  let userBg: Color | null = null;
  if (opts.background !== undefined) {
    try {
      userBg = parseHexColor(opts.background);
    } catch {
      throw new UsageError(`--background "${opts.background}" is not a hex color like #FFFFFF.`);
    }
    if (userBg.a !== 255) {
      throw new UsageError('--background must be opaque (#RGB or #RRGGBB).');
    }
  }

  const sourceAbs = path.resolve(projectRoot, opts.source);
  if (!fs.existsSync(sourceAbs)) throw new UsageError(`Source image not found: ${opts.source}`);
  const head = fs.readFileSync(sourceAbs).subarray(0, 16);
  if (sniffFormat(head) !== 'png') throw new UsageError(`Source must be a PNG file: ${opts.source}`);
  const src = readPng(sourceAbs);
  if (src.width !== src.height) {
    throw new UsageError(`Source must be square, got ${src.width}×${src.height}. Pad it to a square canvas first.`);
  }
  if (src.width < IOS_ICON_SIZE) {
    warnings.push(`Source is ${src.width}px; it is upscaled to ${IOS_ICON_SIZE}px and may look soft. Use a 1024px source.`);
  }

  const outDir = path.resolve(projectRoot, opts.out ?? DEFAULT_OUT, name);

  // Fail fast, before any image work: existing files, and whether app.json can be edited.
  const existing = OUTPUT_FILES.map((f) => path.join(outDir, f)).filter((f) => fs.existsSync(f));
  if (existing.length && !opts.force) {
    throw new UsageError(
      `${existing.length} output file(s) already exist in ${path.relative(projectRoot, outDir) || outDir}. Use --force to overwrite.`
    );
  }
  if (opts.write) {
    try {
      writeIconToStaticConfig(projectRoot, name, {}, { force: opts.force, dryRun: true });
    } catch (e: any) {
      throw new UsageError(e.message);
    }
  }
  const S = IOS_ICON_SIZE;
  const work = resize(src, S, S);

  // ----- Separate foreground from background -----
  const edge = edgeColor(work);
  let mode: SourceMode;
  let fg: Rgba;
  let detectedBg: Color | null = null;
  if (edge.samples < edge.bandSamples * 0.5) {
    mode = 'transparent';
    fg = work;
  } else if (edge.spread <= 24) {
    mode = 'solid-background';
    detectedBg = edge.color;
    fg = keyOut(work, edge.color);
  } else {
    mode = 'full-bleed';
    detectedBg = edge.color;
    fg = work;
    warnings.push(
      'The source has a busy, opaque background, so no foreground could be separated: dark mode uses the light artwork, and no Android monochrome layer is generated. For best results use a logo on a transparent background.'
    );
  }
  const bg: Color = userBg ?? detectedBg ?? { r: 255, g: 255, b: 255, a: 255 };
  const bgHex = toHex(bg);

  if (mode !== 'full-bleed' && !contentBounds(fg)) {
    throw new UsageError('The source image is empty (fully transparent after removing the background).');
  }

  // ----- Build every layer -----
  type Layer = { role: GeneratedFile['role']; file: string; img: Rgba; opaque?: boolean; description: string };
  const layers: Layer[] = [];

  const light = flatten(mode === 'full-bleed' ? work : fg, bg);
  layers.push({ role: 'ios-light', file: 'ios-light.png', img: light, opaque: true, description: `iOS light, opaque on ${bgHex}` });
  if (mode !== 'full-bleed') {
    layers.push({ role: 'ios-dark', file: 'ios-dark.png', img: fg, description: 'iOS dark, artwork on transparency' });
  }
  const tinted = grayscale(mode === 'full-bleed' ? light : fg, { stretch: true });
  layers.push({
    role: 'ios-tinted',
    file: 'ios-tinted.png',
    img: tinted,
    opaque: mode === 'full-bleed',
    description: mode === 'full-bleed' ? 'iOS tinted, grayscale' : 'iOS tinted, grayscale on transparency',
  });

  const androidFg = mode === 'full-bleed' ? fitViewport(work) : fitSafeZone(fg);
  layers.push({
    role: 'android-foreground',
    file: 'android-foreground.png',
    img: androidFg,
    description: mode === 'full-bleed' ? 'Android adaptive foreground, fills the 72dp viewport' : 'Android adaptive foreground, inside the 66dp safe zone',
  });
  if (mode !== 'full-bleed') {
    layers.push({
      role: 'android-monochrome',
      file: 'android-monochrome.png',
      img: silhouette(androidFg),
      description: 'Android monochrome (themed icons), white silhouette',
    });
  }
  layers.push({
    role: 'android-round-preview',
    file: 'android-round-preview.png',
    img: roundPreview(androidFg, bg),
    description: 'Round launcher preview (not used by the build)',
  });
  layers.push({
    role: 'preview',
    file: 'preview.png',
    img: mask(resize(light, PREVIEW_SIZE, PREVIEW_SIZE), 'squircle'),
    description: `In-app picker preview, ${PREVIEW_SIZE}px`,
  });

  fs.mkdirSync(outDir, { recursive: true });
  const files: GeneratedFile[] = layers.map((l) => {
    const file = path.join(outDir, l.file);
    const buf = encodePng(l.img, { opaque: l.opaque });
    fs.writeFileSync(file, buf);
    return {
      role: l.role,
      file,
      configPath: toConfigPath(projectRoot, file),
      width: l.img.width,
      height: l.img.height,
      bytes: buf.length,
      description: l.description,
    };
  });

  const pathOf = (role: GeneratedFile['role']) => files.find((f) => f.role === role)?.configPath;
  const ios: Record<string, string> = { light: pathOf('ios-light')! };
  if (pathOf('ios-dark')) ios.dark = pathOf('ios-dark')!;
  ios.tinted = pathOf('ios-tinted')!;
  const android: Record<string, string> = {
    foregroundImage: pathOf('android-foreground')!,
    backgroundColor: bgHex,
  };
  if (pathOf('android-monochrome')) android.monochromeImage = pathOf('android-monochrome')!;
  const entry: IconEntry = { ios, android };

  let written: WriteResult | null = null;
  if (opts.write) {
    written = writeIconToStaticConfig(projectRoot, name, entry, { force: opts.force });
  }

  return {
    name,
    source: { path: opts.source, width: src.width, height: src.height, mode },
    backgroundColor: bgHex,
    outDir,
    files,
    entry,
    warnings,
    written,
  };
}

/** Scale the content so its bounding circle fits the 66dp safe zone, centered on a 108dp canvas. */
export function fitSafeZone(fg: Rgba, size = IOS_ICON_SIZE): Rgba {
  const box = contentBounds(fg)!;
  const radius = contentRadius(fg, box);
  // 1px margin so resampling never bleeds over the safe-zone edge
  const target = (size * (ADAPTIVE.safeZone / 2)) / ADAPTIVE.canvas - 1;
  const scale = target / radius;
  const piece = crop(fg, box);
  const w = Math.max(1, Math.round(piece.width * scale));
  const h = Math.max(1, Math.round(piece.height * scale));
  const scaled = resize(piece, w, h);
  const canvas = createImage(size, size);
  return drawOver(canvas, scaled, Math.round((size - w) / 2), Math.round((size - h) / 2));
}

/** Full-bleed artwork: fill the 72dp visible viewport, centered on a 108dp canvas. */
function fitViewport(img: Rgba, size = IOS_ICON_SIZE): Rgba {
  const w = Math.round((size * ADAPTIVE.viewport) / ADAPTIVE.canvas);
  const canvas = createImage(size, size);
  return drawOver(canvas, resize(img, w, w), Math.round((size - w) / 2), Math.round((size - w) / 2));
}

/** What a round launcher shows: background + foreground, cropped to the 72dp viewport, circle mask. */
function roundPreview(foreground: Rgba, bg: Color): Rgba {
  const size = foreground.width;
  const composed = drawOver(createImage(size, size, { ...bg, a: 255 }), foreground, 0, 0);
  const vp = Math.round((size * ADAPTIVE.viewport) / ADAPTIVE.canvas);
  const o = Math.round((size - vp) / 2);
  const view = crop(composed, { x0: o, y0: o, x1: o + vp, y1: o + vp });
  return mask(resize(view, ROUND_PREVIEW_SIZE, ROUND_PREVIEW_SIZE), 'circle');
}

function toConfigPath(projectRoot: string, file: string): string {
  const rel = path.relative(projectRoot, file).split(path.sep).join('/');
  return rel.startsWith('.') ? rel : `./${rel}`;
}

// ---------------------------------------------------------------------------
// Text output
// ---------------------------------------------------------------------------

const MODE_TEXT: Record<SourceMode, string> = {
  transparent: 'artwork on a transparent background',
  'solid-background': 'artwork on a solid background (keyed out)',
  'full-bleed': 'full-bleed artwork (no separable background)',
};

export function formatGenerate(result: GenerateResult, projectRoot: string, c: Painter, sym = symbols()): string {
  const lines: string[] = [];
  const rel = (p: string) => path.relative(projectRoot, p) || '.';
  lines.push('');
  lines.push(c.bold('expo-dynamic-app-icon generate'));
  lines.push('');
  lines.push(`  ${c.dim('Icon  ')}  ${result.name}`);
  lines.push(`  ${c.dim('Source')}  ${result.source.path}${c.dim(`  ${result.source.width}×${result.source.height} · ${MODE_TEXT[result.source.mode]}`)}`);
  lines.push(`  ${c.dim('Output')}  ${rel(result.outDir)}/`);
  lines.push('');
  const width = Math.max(...result.files.map((f) => path.basename(f.file).length));
  for (const f of result.files) {
    lines.push(
      `  ${c.green(sym.ok)} ${path.basename(f.file).padEnd(width)}  ${c.dim(`${`${f.width}×${f.height}`.padEnd(9)} ${formatBytes(f.bytes).padStart(7)}`)}  ${f.description}`
    );
  }
  if (result.warnings.length) {
    lines.push('');
    for (const w of result.warnings) lines.push(`  ${c.yellow(sym.warn)} ${w}`);
  }
  lines.push('');
  if (result.written) {
    const file = path.basename(result.written.file);
    lines.push(
      `  ${c.green(sym.ok)} ${result.written.replaced ? 'Replaced' : 'Added'} "${result.name}" in ${file}${result.written.created ? ' (plugin entry created)' : ''}.`
    );
    lines.push(c.dim(`  Run "npx expo prebuild --clean" to apply it, then "expo-dynamic-app-icon doctor" to check.`));
  } else {
    lines.push('  Add this to the plugin options in app.json:');
    lines.push('');
    const snippet = `${JSON.stringify(result.name)}: ${JSON.stringify(result.entry, null, 2)}`;
    for (const l of snippet.split('\n')) lines.push(`    ${c.cyan(l)}`);
    lines.push('');
    lines.push(c.dim('  or re-run with --write to add it to app.json for you.'));
  }
  lines.push('');
  return lines.join('\n');
}
