/**
 * Fixture images and projects, drawn in code so tests stay small, fast and deterministic.
 */
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { Color, createImage, encodePng, Rgba } from '../../image';

export const RED: Color = { r: 232, g: 69, b: 44, a: 255 };
export const NAVY: Color = { r: 11, g: 31, b: 58, a: 255 };

/** A red disc (radius = `radius` × size) with anti-aliased edges, on transparency or a solid background. */
export function logo(size: number, opts: { bg?: Color; radius?: number; color?: Color; width?: number } = {}): Rgba {
  const width = opts.width ?? size;
  const img = createImage(width, size, opts.bg);
  const color = opts.color ?? RED;
  const r = (opts.radius ?? 0.3) * size;
  const cx = width / 2;
  const cy = size / 2;
  // only visit the disc's bounding square
  const y0 = Math.max(0, Math.floor(cy - r - 1));
  const y1 = Math.min(size, Math.ceil(cy + r + 1));
  const x0 = Math.max(0, Math.floor(cx - r - 1));
  const x1 = Math.min(width, Math.ceil(cx + r + 1));
  for (let y = y0; y < y1; y++) {
    const dy = y + 0.5 - cy;
    for (let x = x0; x < x1; x++) {
      const dx = x + 0.5 - cx;
      const d = Math.sqrt(dx * dx + dy * dy);
      const cover = r - d + 0.5 >= 1 ? 1 : r - d + 0.5;
      if (cover <= 0) continue;
      const i = (y * width + x) * 4;
      const ba = img.data[i + 3] / 255;
      const oa = cover + ba * (1 - cover);
      const keep = ba * (1 - cover);
      img.data[i] = Math.round((color.r * cover + img.data[i] * keep) / oa);
      img.data[i + 1] = Math.round((color.g * cover + img.data[i + 1] * keep) / oa);
      img.data[i + 2] = Math.round((color.b * cover + img.data[i + 2] * keep) / oa);
      img.data[i + 3] = Math.round(oa * 255);
    }
  }
  return img;
}

/** Busy full-bleed artwork: diagonal gradient with a pattern, fully opaque. */
export function gradient(size: number): Rgba {
  const img = createImage(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      img.data[i] = Math.round((x / size) * 255);
      img.data[i + 1] = Math.round((y / size) * 255);
      img.data[i + 2] = ((x >> 4) + (y >> 4)) % 2 ? 200 : 40;
      img.data[i + 3] = 255;
    }
  }
  return img;
}

export function writePng(file: string, img: Rgba, opaque = false) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  // fast compression keeps fixture writing cheap
  fs.writeFileSync(file, encodePng(img, { opaque, level: 1 }));
}

/** Smallest valid-looking JPEG header with a SOF0 frame of the given size. */
export function jpegHeader(width: number, height: number): Buffer {
  return Buffer.from([
    0xff, 0xd8, // SOI
    0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, // APP0
    0xff, 0xc0, 0x00, 0x11, 0x08, height >> 8, height & 0xff, width >> 8, width & 0xff, 0x03,
    0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01, // SOF0
    0xff, 0xd9,
  ]);
}

export function tmpDir(prefix = 'edai-cli-'): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

export function removeDir(dir: string) {
  fs.rmSync(dir, { recursive: true, force: true });
}

/**
 * A throwaway Expo project. `plugin` is written as `plugins: [[pluginRef, options]]`.
 * `pluginVersion` creates a local fake plugin package so version-dependent rules can be tested.
 */
export function makeProject(opts: {
  options?: unknown;
  pluginVersion?: string;
  bareString?: boolean;
  noPlugin?: boolean;
  appJsonText?: string;
} = {}): string {
  const dir = tmpDir();
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'fixture-app', version: '1.0.0' }));
  let ref = '@howincodes/expo-dynamic-app-icon';
  if (opts.pluginVersion) {
    const pluginDir = path.join(dir, 'fake-plugin');
    fs.mkdirSync(pluginDir);
    fs.writeFileSync(
      path.join(pluginDir, 'package.json'),
      JSON.stringify({ name: '@howincodes/expo-dynamic-app-icon', version: opts.pluginVersion })
    );
    ref = './fake-plugin';
  }
  if (opts.appJsonText !== undefined) {
    fs.writeFileSync(path.join(dir, 'app.json'), opts.appJsonText);
    return dir;
  }
  const plugins = opts.noPlugin ? [] : [opts.bareString ? ref : [ref, opts.options ?? {}]];
  const app = { expo: { name: 'fixture', slug: 'fixture', android: { package: 'com.example.fixture' }, plugins } };
  fs.writeFileSync(path.join(dir, 'app.json'), JSON.stringify(app, null, 2) + '\n');
  return dir;
}

/** Output collector for run(). */
export function captureOutput() {
  let out = '';
  let err = '';
  return {
    io: { write: (t: string) => void (out += t), error: (t: string) => void (err += t), color: false },
    get out() {
      return out;
    },
    get err() {
      return err;
    },
  };
}
