import * as fs from 'fs';
import * as path from 'path';

import { runDoctor } from '../commands/doctor';
import { fitSafeZone, generateIcon, UsageError } from '../commands/generate';
import { alphaStats, contentOutsideCircle, probeImage, readPng } from '../image';
import { run } from '../index';
import { captureOutput, gradient, logo, makeProject, NAVY, removeDir, writePng } from './fixtures';

const dirs: string[] = [];
afterAll(() => dirs.forEach(removeDir));

/** Fixture source images are drawn once and copied into each project. */
let artCache: string | null = null;
function setup(extra: Parameters<typeof makeProject>[0] = {}) {
  const dir = makeProject({ pluginVersion: '4.0.0', ...extra });
  dirs.push(dir);
  if (!artCache) {
    artCache = makeProject();
    dirs.push(artCache);
    writePng(path.join(artCache, 'art/logo.png'), logo(1024, { radius: 0.4 }));
    writePng(path.join(artCache, 'art/solid.png'), logo(1024, { bg: NAVY, radius: 0.35 }), true);
    writePng(path.join(artCache, 'art/busy.png'), gradient(1024), true);
    writePng(path.join(artCache, 'art/small.png'), logo(256));
    writePng(path.join(artCache, 'art/wide.png'), logo(100, { width: 120 }));
  }
  fs.cpSync(path.join(artCache, 'art'), path.join(dir, 'art'), { recursive: true });
  return dir;
}

describe('generate', () => {
  // One full transparent-source run shared by several assertions keeps the suite fast.
  let dir: string;
  let result: ReturnType<typeof generateIcon>;
  beforeAll(() => {
    dir = setup();
    result = generateIcon({ projectRoot: dir, source: 'art/logo.png', name: 'summer', background: '#FFCC00' });
  });

  it('creates every layer in <out>/<name>/', () => {
    expect(result.source.mode).toBe('transparent');
    expect(result.files.map((f) => path.relative(dir, f.file))).toEqual(
      [
        'ios-light.png',
        'ios-dark.png',
        'ios-tinted.png',
        'android-foreground.png',
        'android-monochrome.png',
        'android-round-preview.png',
        'preview.png',
      ].map((f) => path.join('assets', 'icons', 'summer', f))
    );
    for (const f of result.files) {
      const probe = probeImage(f.file);
      expect([probe.width, probe.height]).toEqual([f.width, f.height]);
    }
  });

  it('makes an opaque iOS light icon on the chosen background', () => {
    const probe = probeImage(path.join(result.outDir, 'ios-light.png'));
    expect(probe.hasAlphaChannel).toBe(false);
    expect([probe.width, probe.height]).toEqual([1024, 1024]);
    expect(Array.from(probe.pixels!.data.slice(0, 3))).toEqual([255, 204, 0]);
  });

  it('keeps dark and tinted transparent, tinted in grayscale', () => {
    const dark = readPng(path.join(result.outDir, 'ios-dark.png'));
    expect(dark.data[3]).toBe(0);
    const tinted = readPng(path.join(result.outDir, 'ios-tinted.png'));
    expect(tinted.data[3]).toBe(0);
    const c = (512 * 1024 + 512) * 4;
    expect(tinted.data[c]).toBe(tinted.data[c + 1]);
    expect(tinted.data[c + 1]).toBe(tinted.data[c + 2]);
  });

  it('pads the Android foreground into the 66dp safe zone', () => {
    const fg = readPng(path.join(result.outDir, 'android-foreground.png'));
    expect(contentOutsideCircle(fg, 33 / 108)).toBe(0);
    // and uses most of it (not shrunk to nothing)
    expect(contentOutsideCircle(fg, 28 / 108)).toBeGreaterThan(0.05);
  });

  it('derives a white monochrome silhouette from the foreground alpha', () => {
    const fg = readPng(path.join(result.outDir, 'android-foreground.png'));
    const mono = readPng(path.join(result.outDir, 'android-monochrome.png'));
    const c = (512 * 1024 + 512) * 4;
    expect(Array.from(mono.data.slice(c, c + 4))).toEqual([255, 255, 255, 255]);
    for (let i = 3; i < fg.data.length; i += 4 * 97) expect(mono.data[i]).toBe(fg.data[i]);
  });

  it('makes round and picker previews with transparent corners', () => {
    for (const name of ['android-round-preview.png', 'preview.png']) {
      const img = readPng(path.join(result.outDir, name));
      expect(img.data[3]).toBe(0);
      expect(alphaStats(img).covered).toBeGreaterThan(img.width * img.height * 0.7);
    }
  });

  it('returns the plugin config entry with project-relative paths', () => {
    expect(result.entry).toEqual({
      ios: {
        light: './assets/icons/summer/ios-light.png',
        dark: './assets/icons/summer/ios-dark.png',
        tinted: './assets/icons/summer/ios-tinted.png',
      },
      android: {
        foregroundImage: './assets/icons/summer/android-foreground.png',
        backgroundColor: '#FFCC00',
        monochromeImage: './assets/icons/summer/android-monochrome.png',
      },
    });
  });

  it('produces output that passes doctor with no errors or warnings', () => {
    fs.writeFileSync(
      path.join(dir, 'app.json'),
      JSON.stringify({ expo: { name: 'x', slug: 'x', plugins: [['./fake-plugin', { summer: result.entry }]] } })
    );
    const report = runDoctor({ projectRoot: dir });
    expect(report.issues).toEqual([]);
  });

  it('refuses to overwrite files without --force', () => {
    expect(() => generateIcon({ projectRoot: dir, source: 'art/logo.png', name: 'summer' })).toThrow(/--force/);
  });

  it('keys out a solid background and reuses its color', () => {
    const r = generateIcon({ projectRoot: dir, source: 'art/solid.png', name: 'solid' });
    expect(r.source.mode).toBe('solid-background');
    expect(r.backgroundColor).toBe('#0B1F3A');
    const dark = readPng(path.join(r.outDir, 'ios-dark.png'));
    expect(dark.data[3]).toBe(0);
    expect(r.entry.android).toHaveProperty('monochromeImage');
  });

  it('handles busy full-bleed art without inventing dark or monochrome layers', () => {
    const r = generateIcon({ projectRoot: dir, source: 'art/busy.png', name: 'busy' });
    expect(r.source.mode).toBe('full-bleed');
    expect(r.entry).toEqual({
      ios: { light: './assets/icons/busy/ios-light.png', tinted: './assets/icons/busy/ios-tinted.png' },
      android: { foregroundImage: './assets/icons/busy/android-foreground.png', backgroundColor: r.backgroundColor },
    });
    expect(r.warnings.join(' ')).toMatch(/no foreground could be separated/);
  });

  it('warns about small sources and rejects bad input', () => {
    const r = generateIcon({ projectRoot: dir, source: 'art/small.png', name: 'small', out: 'icons' });
    expect(r.warnings.join(' ')).toMatch(/upscaled/);
    expect(r.outDir).toBe(path.join(dir, 'icons', 'small'));
    expect(() => generateIcon({ projectRoot: dir, source: 'art/wide.png', name: 'w' })).toThrow(/square/);
    expect(() => generateIcon({ projectRoot: dir, source: 'art/nope.png', name: 'w' })).toThrow(/not found/);
    expect(() => generateIcon({ projectRoot: dir, source: 'art/logo.png', name: 'my-icon' })).toThrow(UsageError);
    expect(() => generateIcon({ projectRoot: dir, source: 'art/logo.png', name: 'x', background: 'red' })).toThrow(/hex/);
  });

  it('fits content by its bounding circle', () => {
    const out = fitSafeZone(logo(200, { radius: 0.1 }), 216);
    expect(contentOutsideCircle(out, 33 / 108)).toBe(0);
    expect(contentOutsideCircle(out, 30 / 108)).toBeGreaterThan(0);
  });
});

describe('generate --write', () => {
  const entryFor = (dir: string) => JSON.parse(fs.readFileSync(path.join(dir, 'app.json'), 'utf8')).expo.plugins;

  it('adds the icon to an existing plugin entry and preserves formatting', () => {
    const dir = setup({ options: { existing: { ios: './a.png' } } });
    const text = fs.readFileSync(path.join(dir, 'app.json'), 'utf8').replace(/\n {2}/g, '\n    ');
    fs.writeFileSync(path.join(dir, 'app.json'), text.replace(/\n {4}/g, '\n    ')); // 4-space indent
    const r = generateIcon({ projectRoot: dir, source: 'art/logo.png', name: 'summer', write: true });
    expect(r.written).toMatchObject({ created: false, replaced: false });
    const written = fs.readFileSync(path.join(dir, 'app.json'), 'utf8');
    expect(written.endsWith('}\n')).toBe(true);
    expect(written).toMatch(/^\{\n {4}"expo"/);
    const plugins = entryFor(dir);
    expect(Object.keys(plugins[0][1])).toEqual(['existing', 'summer']);
    expect(plugins[0][1].summer).toEqual(r.entry);
  });

  it('adds the icon inside `icons` when the plugin uses the 4.0 options form', () => {
    const dir = setup({ options: { icons: { existing: { ios: './a.png' } }, ios: { allowSilent: false } } });
    const r = generateIcon({ projectRoot: dir, source: 'art/logo.png', name: 'summer', write: true });
    const options = entryFor(dir)[0][1];
    expect(Object.keys(options)).toEqual(['icons', 'ios']);
    expect(Object.keys(options.icons)).toEqual(['existing', 'summer']);
    expect(options.icons.summer).toEqual(r.entry);
  });

  it('converts a bare string entry, creates a missing entry, and refuses duplicates without --force', () => {
    const bare = setup({ bareString: true });
    generateIcon({ projectRoot: bare, source: 'art/solid.png', name: 'solid', write: true });
    expect(entryFor(bare)[0]).toEqual(['./fake-plugin', { solid: expect.any(Object) }]);
    expect(() =>
      generateIcon({ projectRoot: bare, source: 'art/solid.png', name: 'Solid', write: true, force: false })
    ).toThrow();

    const none = setup({ noPlugin: true });
    const r = generateIcon({ projectRoot: none, source: 'art/solid.png', name: 'solid', write: true });
    expect(r.written!.created).toBe(true);
    expect(entryFor(none)).toEqual([['@howincodes/expo-dynamic-app-icon', { solid: r.entry }]]);

    // --force replaces files and the key (case-insensitively)
    generateIcon({ projectRoot: none, source: 'art/logo.png', name: 'Solid', write: true, force: true });
    expect(Object.keys(entryFor(none)[0][1])).toEqual(['Solid']);
  });

  it('refuses to edit a dynamic config', () => {
    const dir = setup();
    fs.writeFileSync(path.join(dir, 'app.config.js'), 'module.exports = ({ config }) => config;\n');
    expect(() => generateIcon({ projectRoot: dir, source: 'art/logo.png', name: 'dyn', write: true })).toThrow(
      /dynamic config/
    );
  });
});

describe('generate via run()', () => {
  it('prints the snippet and exits 0, or exits 2 on usage errors', async () => {
    const dir = setup();
    const ok = captureOutput();
    expect(await run(['generate', path.join(dir, 'art/solid.png'), '--name', 'cli', '--project', dir], ok.io)).toBe(0);
    expect(ok.out).toContain('"cli": {');
    expect(ok.out).toContain('"foregroundImage": "./assets/icons/cli/android-foreground.png"');
    expect(ok.out).toContain('--write');

    const missingName = captureOutput();
    expect(await run(['generate', 'x.png'], missingName.io)).toBe(2);
    expect(missingName.err).toContain('Missing --name');
    expect(await run(['generate', '--name', 'x'], captureOutput().io)).toBe(2);
    expect(await run(['generate', 'a.png', '--name', 'x', '--bogus'], captureOutput().io)).toBe(2);
  });
});
