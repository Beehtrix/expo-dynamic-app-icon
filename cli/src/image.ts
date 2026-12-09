/**
 * Small, dependency-light image toolkit for the CLI.
 *
 * Everything works on plain RGBA buffers (straight, non-premultiplied alpha).
 * PNG decoding is done by `pngjs`; encoding and everything else is plain TS so
 * results are deterministic and the CLI never needs sharp or network access.
 */
import * as fs from 'fs';
import { PNG } from 'pngjs';
import * as zlib from 'zlib';

export type Rgba = {
  width: number;
  height: number;
  /** RGBA bytes, row-major, 4 bytes per pixel. */
  data: Uint8Array;
};

export type Color = { r: number; g: number; b: number; a: number };

export type ImageFormat = 'png' | 'jpeg' | 'webp' | 'gif' | 'unknown';

export type ImageProbe = {
  format: ImageFormat;
  width: number;
  height: number;
  /** The file format can carry transparency (PNG color type with alpha or tRNS chunk, WebP alpha). */
  hasAlphaChannel: boolean;
  /** Decoded pixels; only present for PNG. */
  pixels?: Rgba;
};

// ---------------------------------------------------------------------------
// Reading / writing
// ---------------------------------------------------------------------------

export function createImage(width: number, height: number, fill?: Color): Rgba {
  const data = new Uint8Array(width * height * 4);
  if (fill && (fill.r || fill.g || fill.b || fill.a)) {
    for (let i = 0; i < data.length; i += 4) {
      data[i] = fill.r;
      data[i + 1] = fill.g;
      data[i + 2] = fill.b;
      data[i + 3] = fill.a;
    }
  }
  return { width, height, data };
}

export function sniffFormat(buf: Uint8Array): ImageFormat {
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return 'png';
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg';
  if (
    buf.length >= 12 &&
    String.fromCharCode(buf[0], buf[1], buf[2], buf[3]) === 'RIFF' &&
    String.fromCharCode(buf[8], buf[9], buf[10], buf[11]) === 'WEBP'
  ) {
    return 'webp';
  }
  if (buf.length >= 6 && String.fromCharCode(buf[0], buf[1], buf[2]) === 'GIF') return 'gif';
  return 'unknown';
}

/** Reads the PNG header to learn whether the format carries alpha (color type 4/6 or a tRNS chunk). */
function pngHasAlphaChannel(buf: Buffer): boolean {
  const colorType = buf[25];
  if (colorType === 4 || colorType === 6) return true;
  let offset = 8;
  while (offset + 8 <= buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.toString('latin1', offset + 4, offset + 8);
    if (type === 'tRNS') return true;
    if (type === 'IDAT' || type === 'IEND') return false;
    offset += 12 + length;
  }
  return false;
}

function jpegSize(buf: Buffer): { width: number; height: number } | null {
  let offset = 2;
  while (offset + 9 < buf.length) {
    if (buf[offset] !== 0xff) {
      offset++;
      continue;
    }
    const marker = buf[offset + 1];
    // SOF0..SOF15 except DHT (C4), JPG (C8) and DAC (CC)
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: buf.readUInt16BE(offset + 5), width: buf.readUInt16BE(offset + 7) };
    }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }
    offset += 2 + buf.readUInt16BE(offset + 2);
  }
  return null;
}

function webpInfo(buf: Buffer): { width: number; height: number; alpha: boolean } | null {
  const chunk = buf.toString('latin1', 12, 16);
  if (chunk === 'VP8X' && buf.length >= 30) {
    const alpha = (buf[20] & 0x10) !== 0;
    const width = 1 + buf.readUIntLE(24, 3);
    const height = 1 + buf.readUIntLE(27, 3);
    return { width, height, alpha };
  }
  if (chunk === 'VP8L' && buf.length >= 25) {
    const bits = buf.readUInt32LE(21);
    return {
      width: (bits & 0x3fff) + 1,
      height: ((bits >> 14) & 0x3fff) + 1,
      alpha: ((bits >> 28) & 1) === 1,
    };
  }
  if (chunk === 'VP8 ' && buf.length >= 30) {
    return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff, alpha: false };
  }
  return null;
}

/**
 * Inspect an image file. PNG files are fully decoded (pixels included); JPEG and WebP
 * only have their header read. Throws a readable error for unsupported/corrupt files.
 */
export function probeImage(file: string): ImageProbe {
  const buf = fs.readFileSync(file);
  const format = sniffFormat(buf);
  if (format === 'png') {
    const pixels = decodePng(buf);
    return {
      format,
      width: pixels.width,
      height: pixels.height,
      hasAlphaChannel: pngHasAlphaChannel(buf),
      pixels,
    };
  }
  if (format === 'jpeg') {
    const size = jpegSize(buf);
    if (!size) throw new Error('corrupt JPEG (no frame header found)');
    return { format, ...size, hasAlphaChannel: false };
  }
  if (format === 'webp') {
    const info = webpInfo(buf);
    if (!info) throw new Error('unrecognised WebP header');
    return { format, width: info.width, height: info.height, hasAlphaChannel: info.alpha };
  }
  throw new Error(
    format === 'gif' ? 'GIF images are not supported, use PNG' : 'not a PNG, JPEG or WebP image'
  );
}

export function decodePng(buf: Buffer): Rgba {
  let png;
  try {
    png = PNG.sync.read(buf);
  } catch (e: any) {
    throw new Error(`corrupt PNG (${e?.message ?? e})`);
  }
  return { width: png.width, height: png.height, data: new Uint8Array(png.data) };
}

export function readPng(file: string): Rgba {
  const buf = fs.readFileSync(file);
  if (sniffFormat(buf) !== 'png') {
    throw new Error(`${file} is not a PNG file`);
  }
  return decodePng(buf);
}

/**
 * Encode RGBA pixels as PNG. With `opaque`, the file is written as RGB (color type 2)
 * so it has no alpha channel at all, which is what App Store icons need.
 *
 * A small purpose-built encoder: every row uses the "Sub" filter, which compresses icon
 * artwork about as well as adaptive filtering, and is much faster than the generic
 * per-pixel path in pngjs.
 */
export function encodePng(img: Rgba, opts: { opaque?: boolean; level?: number } = {}): Buffer {
  const { width, height, data } = img;
  const bpp = opts.opaque ? 3 : 4;
  const stride = width * bpp + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const row = y * stride;
    raw[row] = 1; // filter type: Sub
    let src = y * width * 4;
    let dst = row + 1;
    if (bpp === 4) {
      for (let x = 0; x < width; x++, src += 4, dst += 4) {
        if (x === 0) {
          raw[dst] = data[src];
          raw[dst + 1] = data[src + 1];
          raw[dst + 2] = data[src + 2];
          raw[dst + 3] = data[src + 3];
        } else {
          raw[dst] = (data[src] - data[src - 4]) & 255;
          raw[dst + 1] = (data[src + 1] - data[src - 3]) & 255;
          raw[dst + 2] = (data[src + 2] - data[src - 2]) & 255;
          raw[dst + 3] = (data[src + 3] - data[src - 1]) & 255;
        }
      }
    } else {
      for (let x = 0; x < width; x++, src += 4, dst += 3) {
        if (x === 0) {
          raw[dst] = data[src];
          raw[dst + 1] = data[src + 1];
          raw[dst + 2] = data[src + 2];
        } else {
          raw[dst] = (data[src] - data[src - 4]) & 255;
          raw[dst + 1] = (data[src + 1] - data[src - 3]) & 255;
          raw[dst + 2] = (data[src + 2] - data[src - 2]) & 255;
        }
      }
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = bpp === 4 ? 6 : 2; // color type: RGBA or RGB
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter method
  ihdr[12] = 0; // no interlace
  const idat = zlib.deflateSync(raw, { level: opts.level ?? 9 });
  return Buffer.concat([
    PNG_SIGNATURE,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, body: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(body.length, 0);
  head.write(type, 4, 'latin1');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])), 0);
  return Buffer.concat([head, body, crc]);
}

// ---------------------------------------------------------------------------
// Pixel statistics
// ---------------------------------------------------------------------------

export type AlphaStats = {
  /** Pixels with alpha < 255. */
  translucent: number;
  /** Pixels with alpha === 0. */
  transparent: number;
  /** Pixels with alpha > 8 (counted as visible content). */
  covered: number;
  total: number;
};

export function alphaStats(img: Rgba): AlphaStats {
  let translucent = 0;
  let transparent = 0;
  let covered = 0;
  const d = img.data;
  for (let i = 3; i < d.length; i += 4) {
    const a = d[i];
    if (a < 255) translucent++;
    if (a === 0) transparent++;
    if (a > 8) covered++;
  }
  return { translucent, transparent, covered, total: img.width * img.height };
}

export type Box = { x0: number; y0: number; x1: number; y1: number };

/** Bounding box (exclusive end) of pixels with alpha > threshold, or null when empty. */
export function contentBounds(img: Rgba, threshold = 8): Box | null {
  const { width, height, data } = img;
  let x0 = width;
  let y0 = height;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < height; y++) {
    const row = y * width * 4;
    for (let x = 0; x < width; x++) {
      if (data[row + x * 4 + 3] > threshold) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return null;
  return { x0, y0, x1: x1 + 1, y1: y1 + 1 };
}

/**
 * Smallest circle (centered on the bounding-box center) that contains all content,
 * expressed as radius in pixels.
 */
export function contentRadius(img: Rgba, box: Box, threshold = 8): number {
  const cx = (box.x0 + box.x1) / 2;
  const cy = (box.y0 + box.y1) / 2;
  const { width, data } = img;
  let max2 = 0;
  for (let y = box.y0; y < box.y1; y++) {
    // In each row only the outermost covered pixels can be farthest from the center.
    let first = -1;
    let last = -1;
    for (let x = box.x0; x < box.x1; x++) {
      if (data[(y * width + x) * 4 + 3] > threshold) {
        first = x;
        break;
      }
    }
    if (first < 0) continue;
    for (let x = box.x1 - 1; x >= first; x--) {
      if (data[(y * width + x) * 4 + 3] > threshold) {
        last = x;
        break;
      }
    }
    const dy = Math.max(Math.abs(y - cy), Math.abs(y + 1 - cy));
    for (const x of [first, last]) {
      // farthest corner of the pixel
      const dx = Math.max(Math.abs(x - cx), Math.abs(x + 1 - cx));
      const d2 = dx * dx + dy * dy;
      if (d2 > max2) max2 = d2;
    }
  }
  return Math.sqrt(max2);
}

/**
 * Share of visible content (alpha-weighted) that lies outside a centered circle
 * of the given radius (as a fraction of the image width).
 */
export function contentOutsideCircle(img: Rgba, radiusFraction: number): number {
  const { width, height, data } = img;
  const cx = width / 2;
  const cy = height / 2;
  const r = radiusFraction * width;
  const r2 = r * r;
  let inside = 0;
  let outside = 0;
  for (let y = 0; y < height; y++) {
    const dy = y + 0.5 - cy;
    for (let x = 0; x < width; x++) {
      const a = data[(y * width + x) * 4 + 3];
      if (a <= 8) continue;
      const dx = x + 0.5 - cx;
      if (dx * dx + dy * dy > r2) outside += a;
      else inside += a;
    }
  }
  const total = inside + outside;
  return total === 0 ? 0 : outside / total;
}

/** Mean color and spread of the fully opaque pixels in a band along the image edges. */
export function edgeColor(
  img: Rgba,
  bandFraction = 0.06
): { color: Color; spread: number; samples: number; bandSamples: number } {
  const { width, height, data } = img;
  const band = Math.max(1, Math.round(Math.min(width, height) * bandFraction));
  const step = Math.max(1, Math.floor(Math.min(width, height) / 256));
  let n = 0;
  let r = 0;
  let g = 0;
  let b = 0;
  const pts: number[] = [];
  let bandSamples = 0;
  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      if (x >= band && x < width - band && y >= band && y < height - band) continue;
      bandSamples++;
      const i = (y * width + x) * 4;
      if (data[i + 3] < 255) continue;
      r += data[i];
      g += data[i + 1];
      b += data[i + 2];
      pts.push(i);
      n++;
    }
  }
  if (n === 0) return { color: { r: 255, g: 255, b: 255, a: 255 }, spread: Infinity, samples: 0, bandSamples };
  const color = { r: Math.round(r / n), g: Math.round(g / n), b: Math.round(b / n), a: 255 };
  // 95th percentile color distance from the mean
  const dists = pts.map((i) => colorDistance(data[i], data[i + 1], data[i + 2], color)).sort((a, b) => a - b);
  const spread = dists[Math.min(dists.length - 1, Math.floor(dists.length * 0.95))];
  return { color, spread, samples: n, bandSamples };
}

export function colorDistance(r: number, g: number, b: number, c: Color): number {
  const dr = r - c.r;
  const dg = g - c.g;
  const db = b - c.b;
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

// ---------------------------------------------------------------------------
// Transforms
// ---------------------------------------------------------------------------

/** Build per-destination-pixel weights for area-average resampling along one axis. */
function axisWeights(srcSize: number, dstSize: number): { start: Int32Array; count: Int32Array; w: Float32Array; stride: number } {
  const scale = srcSize / dstSize;
  // Down-scaling: integrate over the source footprint (box filter).
  // Up-scaling: linear interpolation between the two nearest source pixels.
  const stride = scale > 1 ? Math.ceil(scale) + 2 : 2;
  const start = new Int32Array(dstSize);
  const count = new Int32Array(dstSize);
  const w = new Float32Array(dstSize * stride);
  for (let i = 0; i < dstSize; i++) {
    if (scale > 1) {
      const s0 = i * scale;
      const s1 = s0 + scale;
      const first = Math.floor(s0);
      const last = Math.min(srcSize - 1, Math.ceil(s1) - 1);
      start[i] = first;
      count[i] = last - first + 1;
      let sum = 0;
      for (let k = 0; k < count[i]; k++) {
        const p0 = Math.max(s0, first + k);
        const p1 = Math.min(s1, first + k + 1);
        const weight = Math.max(0, p1 - p0);
        w[i * stride + k] = weight;
        sum += weight;
      }
      for (let k = 0; k < count[i]; k++) w[i * stride + k] /= sum;
    } else {
      const center = (i + 0.5) * scale - 0.5;
      let first = Math.floor(center);
      let t = center - first;
      if (first < 0) {
        first = 0;
        t = 0;
      }
      if (first >= srcSize - 1) {
        first = srcSize - 1;
        t = 0;
      }
      start[i] = first;
      count[i] = t > 0 ? 2 : 1;
      w[i * stride] = 1 - t;
      w[i * stride + 1] = t;
    }
  }
  return { start, count, w, stride };
}

/**
 * Resize with alpha-correct (premultiplied) area averaging when shrinking and
 * bilinear filtering when enlarging.
 */
export function resize(img: Rgba, width: number, height: number): Rgba {
  if (img.width === width && img.height === height) {
    return { width, height, data: new Uint8Array(img.data) };
  }
  const sw = img.width;
  const sh = img.height;
  const src = img.data;
  // premultiply into float buffer
  const pre = new Float32Array(sw * sh * 4);
  for (let i = 0; i < src.length; i += 4) {
    const a = src[i + 3] / 255;
    pre[i] = src[i] * a;
    pre[i + 1] = src[i + 1] * a;
    pre[i + 2] = src[i + 2] * a;
    pre[i + 3] = src[i + 3];
  }
  // horizontal pass
  const hx = axisWeights(sw, width);
  const tmp = new Float32Array(width * sh * 4);
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < width; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      const s = hx.start[x];
      for (let k = 0; k < hx.count[x]; k++) {
        const wt = hx.w[x * hx.stride + k];
        const i = (y * sw + s + k) * 4;
        r += pre[i] * wt;
        g += pre[i + 1] * wt;
        b += pre[i + 2] * wt;
        a += pre[i + 3] * wt;
      }
      const o = (y * width + x) * 4;
      tmp[o] = r;
      tmp[o + 1] = g;
      tmp[o + 2] = b;
      tmp[o + 3] = a;
    }
  }
  // vertical pass
  const vy = axisWeights(sh, height);
  const out = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const s = vy.start[y];
    for (let x = 0; x < width; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let k = 0; k < vy.count[y]; k++) {
        const wt = vy.w[y * vy.stride + k];
        const i = ((s + k) * width + x) * 4;
        r += tmp[i] * wt;
        g += tmp[i + 1] * wt;
        b += tmp[i + 2] * wt;
        a += tmp[i + 3] * wt;
      }
      const o = (y * width + x) * 4;
      const alpha = Math.round(a);
      out[o + 3] = clamp(alpha);
      if (a > 0) {
        // un-premultiply: channels were stored as value * (alpha / 255)
        const inv = 255 / a;
        out[o] = clamp(Math.round(r * inv));
        out[o + 1] = clamp(Math.round(g * inv));
        out[o + 2] = clamp(Math.round(b * inv));
      }
    }
  }
  return { width, height, data: out };
}

function clamp(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

export function crop(img: Rgba, box: Box): Rgba {
  const w = box.x1 - box.x0;
  const h = box.y1 - box.y0;
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const srcStart = ((box.y0 + y) * img.width + box.x0) * 4;
    out.set(img.data.subarray(srcStart, srcStart + w * 4), y * w * 4);
  }
  return { width: w, height: h, data: out };
}

/** Source-over composite of `top` onto `base` at integer offset (in place on base). */
export function drawOver(base: Rgba, top: Rgba, dx: number, dy: number): Rgba {
  for (let y = 0; y < top.height; y++) {
    const by = y + dy;
    if (by < 0 || by >= base.height) continue;
    for (let x = 0; x < top.width; x++) {
      const bx = x + dx;
      if (bx < 0 || bx >= base.width) continue;
      const ti = (y * top.width + x) * 4;
      const tA = top.data[ti + 3];
      if (tA === 0) continue;
      const bi = (by * base.width + bx) * 4;
      if (tA === 255 || base.data[bi + 3] === 0) {
        // nothing to blend: copy
        base.data[bi] = top.data[ti];
        base.data[bi + 1] = top.data[ti + 1];
        base.data[bi + 2] = top.data[ti + 2];
        base.data[bi + 3] = tA;
        continue;
      }
      const ta = tA / 255;
      const ba = base.data[bi + 3] / 255;
      const oa = ta + ba * (1 - ta);
      for (let c = 0; c < 3; c++) {
        const v = (top.data[ti + c] * ta + base.data[bi + c] * ba * (1 - ta)) / oa;
        base.data[bi + c] = clamp(Math.round(v));
      }
      base.data[bi + 3] = clamp(Math.round(oa * 255));
    }
  }
  return base;
}

/** Flatten onto a solid color; the result is fully opaque. */
export function flatten(img: Rgba, bg: Color): Rgba {
  const base = createImage(img.width, img.height, { ...bg, a: 255 });
  return drawOver(base, img, 0, 0);
}

/** Luminance-only copy (Rec. 709), alpha preserved. With `stretch`, contrast is normalised to 0..255. */
export function grayscale(img: Rgba, opts: { stretch?: boolean } = {}): Rgba {
  const out = new Uint8Array(img.data.length);
  const d = img.data;
  const lum = new Float32Array(img.width * img.height);
  let lo = 255;
  let hi = 0;
  for (let i = 0, p = 0; i < d.length; i += 4, p++) {
    const l = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
    lum[p] = l;
    if (d[i + 3] > 128) {
      if (l < lo) lo = l;
      if (l > hi) hi = l;
    }
  }
  // Stretch the visible range to 0..255. Single-tone artwork (no real range) is
  // brightened so its lightest tone becomes white instead.
  const stretch = opts.stretch && hi - lo > 16;
  const brighten = opts.stretch && !stretch && hi > 0 ? 255 / hi : 1;
  for (let i = 0, p = 0; i < d.length; i += 4, p++) {
    let l = lum[p] * brighten;
    if (stretch) l = ((l - lo) / (hi - lo)) * 255;
    const v = clamp(Math.round(l));
    out[i] = v;
    out[i + 1] = v;
    out[i + 2] = v;
    out[i + 3] = d[i + 3];
  }
  return { width: img.width, height: img.height, data: out };
}

/** Solid-color silhouette that keeps only the alpha channel of the source. */
export function silhouette(img: Rgba, color: Color = { r: 255, g: 255, b: 255, a: 255 }): Rgba {
  const out = new Uint8Array(img.data.length);
  for (let i = 0; i < out.length; i += 4) {
    out[i] = color.r;
    out[i + 1] = color.g;
    out[i + 2] = color.b;
    out[i + 3] = img.data[i + 3];
  }
  return { width: img.width, height: img.height, data: out };
}

/**
 * Make pixels close to `bg` transparent (chroma key). Distance below `inner` becomes
 * fully transparent, above `outer` keeps its alpha, with a smooth ramp in between.
 */
export function keyOut(img: Rgba, bg: Color, inner = 14, outer = 56): Rgba {
  const out = new Uint8Array(img.data);
  for (let i = 0; i < out.length; i += 4) {
    const d = colorDistance(out[i], out[i + 1], out[i + 2], bg);
    let k: number;
    if (d <= inner) k = 0;
    else if (d >= outer) k = 1;
    else {
      const t = (d - inner) / (outer - inner);
      k = t * t * (3 - 2 * t);
    }
    out[i + 3] = Math.round(out[i + 3] * k);
  }
  return { width: img.width, height: img.height, data: out };
}

/**
 * Multiply alpha by an anti-aliased mask: "circle", or "squircle" (iOS-style continuous
 * rounded rect, approximated by a superellipse with n = 5). Edge coverage is computed
 * from the distance to the shape outline, which is accurate to well under a pixel.
 */
export function mask(img: Rgba, shape: 'circle' | 'squircle'): Rgba {
  const { width, height } = img;
  const out = new Uint8Array(img.data);
  const cx = width / 2;
  const cy = height / 2;
  const r = Math.min(width, height) / 2;
  for (let y = 0; y < height; y++) {
    const ny = Math.abs(y + 0.5 - cy) / r;
    const ny5 = ny * ny * ny * ny * ny;
    for (let x = 0; x < width; x++) {
      const nx = Math.abs(x + 0.5 - cx) / r;
      let f: number; // normalised "radius" of this pixel: 1 on the outline
      if (shape === 'circle') {
        f = Math.sqrt(nx * nx + ny * ny);
      } else {
        const nx5 = nx * nx * nx * nx * nx;
        f = Math.pow(nx5 + ny5, 0.2);
      }
      const coverage = (1 - f) * r + 0.5;
      if (coverage >= 1) continue;
      const i = (y * width + x) * 4 + 3;
      out[i] = coverage <= 0 ? 0 : Math.round(out[i] * coverage);
    }
  }
  return { width, height, data: out };
}

// ---------------------------------------------------------------------------
// Colors
// ---------------------------------------------------------------------------

const HEX_RE = /^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

/** True for colors Android resources accept: #RGB, #ARGB, #RRGGBB, #AARRGGBB. */
export function isAndroidHexColor(value: unknown): value is string {
  return typeof value === 'string' && HEX_RE.test(value);
}

/** Parse an Android-style hex color (#RGB, #ARGB, #RRGGBB, #AARRGGBB). */
export function parseHexColor(value: string): Color {
  if (!isAndroidHexColor(value)) throw new Error(`invalid hex color "${value}"`);
  let hex = value.slice(1);
  if (hex.length <= 4) hex = hex.split('').map((c) => c + c).join('');
  let a = 255;
  if (hex.length === 8) {
    a = parseInt(hex.slice(0, 2), 16);
    hex = hex.slice(2);
  }
  return {
    r: parseInt(hex.slice(0, 2), 16),
    g: parseInt(hex.slice(2, 4), 16),
    b: parseInt(hex.slice(4, 6), 16),
    a,
  };
}

export function toHex(c: Color): string {
  const h = (n: number) => n.toString(16).padStart(2, '0').toUpperCase();
  return `#${h(c.r)}${h(c.g)}${h(c.b)}`;
}
