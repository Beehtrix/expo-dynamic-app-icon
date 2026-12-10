import * as fs from 'fs';
import * as path from 'path';

import { runDoctor, formatDoctor } from '../commands/doctor';
import { createImage } from '../image';
import { run } from '../index';
import { hashInputs, PREVIEWS_DIR } from '../previews';
import { painter } from '../ui';
import { captureOutput, jpegHeader, logo, makeProject, NAVY, removeDir, writePng } from './fixtures';

const dirs: string[] = [];
afterAll(() => dirs.forEach(removeDir));

/** Write the standard set of fixture images once, then copy them into each project. */
let imageCache: string | null = null;
function writeImages(dir: string) {
  if (!imageCache) {
    imageCache = makeProject();
    dirs.push(imageCache);
    drawImages(imageCache);
  }
  fs.cpSync(path.join(imageCache, 'img'), path.join(dir, 'img'), { recursive: true });
}

function drawImages(dir: string) {
  writePng(path.join(dir, 'img/ios.png'), logo(1024, { bg: NAVY }), true);
  writePng(path.join(dir, 'img/ios-dark.png'), logo(1024));
  writePng(path.join(dir, 'img/ios-tinted.png'), logo(1024));
  writePng(path.join(dir, 'img/fg.png'), logo(512, { radius: 0.25 }));
  writePng(path.join(dir, 'img/mono.png'), logo(512, { radius: 0.25, color: { r: 255, g: 255, b: 255, a: 255 } }));
  writePng(path.join(dir, 'img/fg-big.png'), logo(512, { radius: 0.48 }));
  writePng(path.join(dir, 'img/fg-opaque.png'), logo(512, { bg: NAVY }), true);
  writePng(path.join(dir, 'img/small.png'), logo(256, { bg: NAVY }), true);
  writePng(path.join(dir, 'img/wide.png'), logo(512, { bg: NAVY, width: 640 }), true);
  writePng(path.join(dir, 'img/ios-alpha.png'), logo(1024));
  fs.writeFileSync(path.join(dir, 'img/photo.jpg'), jpegHeader(1024, 1024));
}

const good = {
  ios: { light: './img/ios.png', dark: './img/ios-dark.png', tinted: './img/ios-tinted.png' },
  android: { foregroundImage: './img/fg.png', backgroundColor: '#0B1F3A', monochromeImage: './img/mono.png' },
};

function doctor(options: unknown, extra: Parameters<typeof makeProject>[0] = {}) {
  const dir = makeProject({ pluginVersion: '4.0.0', options, ...extra });
  dirs.push(dir);
  writeImages(dir);
  return runDoctor({ projectRoot: dir });
}
const codesOf = (r: ReturnType<typeof runDoctor>, level?: string) =>
  r.issues.filter((i) => !level || i.level === level).map((i) => i.code);

describe('doctor', () => {
  it('passes a complete, valid config', () => {
    const r = doctor({ summer: good });
    expect(r.issues).toEqual([]);
    expect(r.ok).toBe(true);
    expect(r.plugin).toEqual({ name: './fake-plugin', version: '4.0.0', found: true });
    expect(r.icons[0].images.map((i) => i.role)).toEqual([
      'ios-light',
      'ios-dark',
      'ios-tinted',
      'android-foreground',
      'android-monochrome',
    ]);
    expect(r.icons[0].images.every((i) => i.status === 'ok')).toBe(true);
    expect(r.icons[0].sizeEstimate.ios).toBeGreaterThan(0);
    expect(r.icons[0].sizeEstimate.android).toBeGreaterThan(0);
    expect(r.summary.estimatedBytes).toBe(r.icons[0].sizeEstimate.total);
  });

  it('reports a missing plugin entry', () => {
    const r = doctor(undefined, { noPlugin: true });
    expect(codesOf(r)).toEqual(['plugin-missing']);
    expect(r.ok).toBe(false);
  });

  it('reports a bare plugin entry and the dead array form', () => {
    expect(codesOf(doctor(undefined, { bareString: true }))).toEqual(['options-missing']);
    expect(codesOf(doctor(['./img/ios.png']))).toEqual(['options-array-form']);
  });

  it('flags invalid, reserved and colliding keys', () => {
    const r = doctor({ 'my-icon': good, default: good, Dark: good, dark: good });
    const errors = codesOf(r, 'error');
    expect(errors).toContain('key-invalid-chars');
    expect(errors).toContain('key-reserved');
    expect(errors).toContain('key-collision');
    expect(r.issues.find((i) => i.code === 'key-collision')!.message).toMatch(/"Dark" and "dark"/);
  });

  it('flags missing, unreadable, non-square and non-PNG images', () => {
    const r = doctor({
      a: { ...good, ios: './img/nope.png' },
      b: { ...good, ios: './img/wide.png' },
      c: { ...good, ios: './img/photo.jpg' },
    });
    const byKey = (k: string) => r.issues.filter((i) => i.key === k).map((i) => i.code);
    expect(byKey('a')).toContain('image-missing');
    expect(byKey('b')).toContain('image-not-square');
    expect(byKey('c')).toContain('image-format');
    expect(r.icons[0].images[0]).toMatchObject({ exists: false, status: 'error' });
  });

  it('checks iOS size, transparency and missing variants', () => {
    const r = doctor({
      small: { ...good, ios: './img/small.png' },
      alpha: { ...good, ios: { light: './img/ios-alpha.png', dark: './img/ios-dark.png', tinted: './img/ios-tinted.png' } },
      noLight: { ...good, ios: { dark: './img/ios-dark.png' } },
    });
    const byKey = (k: string) => r.issues.filter((i) => i.key === k).map((i) => `${i.level}:${i.code}`);
    expect(byKey('small')).toEqual(['warning:ios-too-small', 'warning:ios-variants-missing']);
    expect(byKey('alpha')).toEqual(['warning:ios-transparency']);
    expect(byKey('noLight')).toContain('error:ios-light-missing');
    // dark variants are allowed to be transparent
    expect(r.issues.some((i) => i.file === './img/ios-dark.png')).toBe(false);
  });

  it('checks Android safe zone, opacity, monochrome and background color', () => {
    const r = doctor({
      big: { ...good, android: { ...good.android, foregroundImage: './img/fg-big.png' } },
      opaque: { ...good, android: { ...good.android, foregroundImage: './img/fg-opaque.png' } },
      noMono: { ...good, android: { foregroundImage: './img/fg.png', backgroundColor: '#FFF' } },
      badColor: { ...good, android: { ...good.android, backgroundColor: '#12345' } },
      noColor: { ...good, android: { foregroundImage: './img/fg.png', monochromeImage: './img/mono.png' } },
      legacy: { ...good, android: './img/ios.png' },
    });
    const byKey = (k: string) => r.issues.filter((i) => i.key === k).map((i) => `${i.level}:${i.code}`);
    expect(byKey('big')).toEqual(['warning:android-safe-zone']);
    expect(byKey('opaque')).toEqual(['warning:android-foreground-opaque']);
    expect(byKey('noMono')).toEqual(['warning:android-monochrome-missing']);
    expect(byKey('badColor')).toEqual(['error:android-background-color-invalid']);
    expect(byKey('noColor')).toEqual(['error:android-background-color-missing']);
    expect(byKey('legacy')).toEqual(['warning:android-not-adaptive']);
  });

  it('warns about single-platform keys, as an error on plugins that break the Android build', () => {
    const modern = doctor({ iosOnly: { ios: good.ios }, androidOnly: { android: good.android } });
    expect(codesOf(modern)).toEqual(['key-ios-only', 'key-android-only']);
    expect(modern.ok).toBe(true);

    const legacy = doctor({ iosOnly: { ios: good.ios }, full: good }, { pluginVersion: '3.0.2' });
    expect(legacy.issues.find((i) => i.code === 'key-ios-only')!.level).toBe('error');
    // 3.0.2 ignores monochromeImage
    expect(codesOf(legacy, 'info')).toContain('option-unsupported');
  });

  it('flags unknown options', () => {
    const r = doctor({ x: { ...good, web: './a.png', ios: { ...good.ios, glass: './a.icon' } } });
    expect(codesOf(r)).toEqual(['unknown-option', 'unknown-option']);
  });

  it('treats a corrupt image as a finding, not a crash', () => {
    const dir = makeProject({ pluginVersion: '4.0.0', options: { x: good } });
    dirs.push(dir);
    writeImages(dir);
    fs.writeFileSync(path.join(dir, 'img/ios.png'), 'not an image');
    const r = runDoctor({ projectRoot: dir });
    expect(codesOf(r)).toEqual(['image-unreadable']);
  });

  it('reports an unreadable config', () => {
    const dir = makeProject({ appJsonText: '{ "expo": ' });
    dirs.push(dir);
    const r = runDoctor({ projectRoot: dir });
    expect(codesOf(r)).toEqual(['config-unreadable']);
  });

  it('reads the plugin options from a dynamic app.config.js through expo/config', () => {
    const dir = makeProject({ pluginVersion: '4.0.0', options: { fromJson: good } });
    dirs.push(dir);
    writeImages(dir);
    // let the project resolve this repo's expo / @expo/config
    fs.symlinkSync(path.resolve(__dirname, '..', '..', '..', 'node_modules'), path.join(dir, 'node_modules'), 'dir');
    fs.writeFileSync(
      path.join(dir, 'app.config.js'),
      `module.exports = ({ config }) => ({
        ...config,
        plugins: [['./fake-plugin', { fromJs: ${JSON.stringify(good)} }]],
      });\n`
    );
    const r = runDoctor({ projectRoot: dir });
    expect(r.configLoader).toBe('expo/config');
    expect(path.basename(r.configFile!)).toBe('app.config.js');
    expect(r.icons.map((i) => i.key)).toEqual(['fromJs']);
    expect(r.issues).toEqual([]);
  });

  it('formats readable text', () => {
    const r = doctor({ summer: good, broken: { ios: './img/nope.png' } });
    const text = formatDoctor(r, painter(false));
    expect(text).toContain('✓ summer');
    expect(text).toContain('✗ broken');
    expect(text).toMatch(/1 error/);
    expect(text).toContain('Estimated app-size cost of 2 alternate icons');
    expect(text).not.toMatch(/\u001b\[/);
  });

  it('exits 1 on errors, 0 on warnings, 1 on warnings with --strict, and prints pure JSON', async () => {
    // One warning: no dark/tinted variants. (iOS-only is only a note on 4.0.)
    const dir = makeProject({ pluginVersion: '4.0.0', options: { summer: { ios: good.ios.light } } });
    dirs.push(dir);
    writeImages(dir);
    const ok = captureOutput();
    expect(await run(['doctor', '--project', dir], ok.io)).toBe(0);
    expect(await run(['doctor', '--project', dir, '--strict'], captureOutput().io)).toBe(1);
    const json = captureOutput();
    expect(await run(['doctor', '--project', dir, '--json'], json.io)).toBe(0);
    const parsed = JSON.parse(json.out);
    expect(parsed).toMatchObject({ schemaVersion: 1, ok: true, summary: { errors: 0, warnings: 1 } });

    fs.writeFileSync(path.join(dir, 'img/ios.png'), createImage(1, 1).data);
    expect(await run(['doctor', '--project', dir], captureOutput().io)).toBe(1);
  });

  it('reads the 4.0 { icons, ios, android } form', () => {
    const r = doctor({ icons: { summer: good }, ios: { allowSilent: true }, android: { retiredIcons: ['old'] } });
    expect(r.icons.map((i) => i.key)).toEqual(['summer']);
    expect(r.issues.map((i) => i.code)).toEqual(['ios-allow-silent']);
  });

  it('treats a 3.x icon named icons as an icon', () => {
    const r = doctor({ icons: good });
    expect(r.icons.map((i) => i.key)).toEqual(['icons']);
  });

  it('flags unknown top-level options in the icons form', () => {
    const r = doctor({ icons: { summer: good }, summer2: good });
    expect(r.issues).toContainEqual(expect.objectContaining({ level: 'error', code: 'unknown-option' }));
  });

  it('treats single-platform keys as notes from 4.0', () => {
    const r = doctor({ summer: good, onlyIos: { ios: good.ios } });
    expect(r.issues).toContainEqual(expect.objectContaining({ level: 'info', code: 'key-ios-only' }));
  });

  it('accepts label and backgroundImage without backgroundColor on 4.0', () => {
    const r = doctor({
      summer: {
        ...good,
        android: {
          foregroundImage: './img/fg.png',
          backgroundImage: './img/fg.png',
          monochromeImage: './img/mono.png',
          label: 'Summer',
        },
      },
    });
    expect(r.issues.filter((i) => i.level === 'error')).toEqual([]);
    expect(r.issues.map((i) => i.code)).not.toContain('unknown-option');
  });

  describe('Icon Composer (.icon) alternates', () => {
    const writeIcon = (dir: string, json: unknown, assets: string[] = []) => {
      fs.mkdirSync(path.join(dir, 'img/sun.icon/Assets'), { recursive: true });
      fs.writeFileSync(path.join(dir, 'img/sun.icon/icon.json'), JSON.stringify(json));
      for (const a of assets) fs.writeFileSync(path.join(dir, 'img/sun.icon/Assets', a), '<svg/>');
    };
    const iconJson = { groups: [{ layers: [{ 'image-name': 'sun.svg' }] }] };
    const run4 = (dir: string) => runDoctor({ projectRoot: dir });

    it('accepts a valid .icon and notes the size cost', () => {
      const dir = makeProject({ pluginVersion: '4.0.0', options: { sun: { ios: { icon: './img/sun.icon' } } } });
      dirs.push(dir);
      writeIcon(dir, iconJson, ['sun.svg']);
      const r = run4(dir);
      expect(r.issues.filter((i) => i.level !== 'info')).toEqual([]);
      expect(r.issues).toContainEqual(expect.objectContaining({ code: 'ios-icon-composer', level: 'info' }));
      expect(r.icons[0].sizeEstimate.ios).toBeGreaterThan(1_000_000);
    });

    it('reports a missing icon.json, missing assets and plugin versions without support', () => {
      const dir = makeProject({ pluginVersion: '4.0.0', options: { sun: { ios: './img/sun.icon' } } });
      dirs.push(dir);
      writeIcon(dir, iconJson);
      expect(run4(dir).issues).toContainEqual(expect.objectContaining({ code: 'ios-icon-composer-asset-missing' }));
      fs.rmSync(path.join(dir, 'img/sun.icon/icon.json'));
      expect(run4(dir).issues).toContainEqual(expect.objectContaining({ code: 'ios-icon-composer-invalid' }));

      const old = makeProject({ pluginVersion: '3.0.2', options: { sun: { ios: { icon: './img/sun.icon' } } } });
      dirs.push(old);
      writeIcon(old, iconJson, ['sun.svg']);
      expect(run4(old).issues).toContainEqual(expect.objectContaining({ code: 'ios-icon-composer', level: 'error' }));
    });
  });

  describe('picker previews and theme following (4.0)', () => {
    const icons = { summer: good };
    const setup = (options: unknown = { icons }) => {
      const dir = makeProject({ pluginVersion: '4.0.0', options });
      dirs.push(dir);
      writeImages(dir);
      return dir;
    };
    /** Write previews the way the plugin does. */
    const writePreviews = (dir: string, names = ['summer']) => {
      const previews = path.join(dir, PREVIEWS_DIR);
      fs.mkdirSync(previews, { recursive: true });
      const sources: Record<string, unknown> = {};
      for (const name of names) {
        fs.writeFileSync(path.join(previews, `${name}.png`), 'png');
        const inputs = ['./img/ios.png'];
        sources[`${name}.png`] = { icon: name, inputs, sha1: hashInputs(dir, inputs) };
      }
      fs.writeFileSync(path.join(previews, 'manifest.json'), JSON.stringify({ version: 1, files: {}, sources }));
      fs.writeFileSync(
        path.join(dir, 'expo-dynamic-app-icon-previews.ts'),
        names.map((n) => `  ${JSON.stringify(n)}: require("./x.png"),`).join('\n')
      );
    };

    it('says nothing before the first prebuild, and warns once the project is prebuilt', () => {
      const dir = setup();
      expect(codesOf(runDoctor({ projectRoot: dir }))).toEqual([]);
      fs.mkdirSync(path.join(dir, 'android'));
      expect(codesOf(runDoctor({ projectRoot: dir }))).toEqual(['previews-missing']);
    });

    it('accepts up-to-date previews and reports stale ones', () => {
      const dir = setup();
      writePreviews(dir);
      // The fixture config has no primary icon image, so there is no DEFAULT preview to check.
      expect(codesOf(runDoctor({ projectRoot: dir }))).toEqual([]);

      fs.writeFileSync(path.join(dir, 'img/ios.png'), 'changed');
      const stale = runDoctor({ projectRoot: dir });
      expect(stale.issues).toContainEqual(
        expect.objectContaining({ code: 'preview-stale', key: 'summer', level: 'warning' })
      );
    });

    it('reports a missing module, a missing PNG, a renamed image and orphans', () => {
      const dir = setup();
      writePreviews(dir, ['summer', 'gone']);
      fs.rmSync(path.join(dir, PREVIEWS_DIR, 'summer.png'));
      let r = runDoctor({ projectRoot: dir });
      expect(r.issues).toContainEqual(expect.objectContaining({ code: 'preview-stale', key: 'summer' }));
      expect(r.issues).toContainEqual(expect.objectContaining({ code: 'preview-orphan', level: 'info' }));

      writePreviews(dir);
      fs.rmSync(path.join(dir, 'expo-dynamic-app-icon-previews.ts'));
      r = runDoctor({ projectRoot: dir });
      expect(codesOf(r)).toEqual(['previews-module-missing']);

      const moved = setup({ icons: { summer: { ...good, ios: './img/ios-dark.png' } } });
      writePreviews(moved);
      expect(runDoctor({ projectRoot: moved }).issues).toContainEqual(
        expect.objectContaining({ code: 'preview-stale', message: expect.stringMatching(/other images/) })
      );
    });

    it('skips the check with previews: false and accepts a preview image per icon', () => {
      const dir = setup({ icons: { summer: { ...good, preview: './img/ios.png' } }, previews: false });
      fs.mkdirSync(path.join(dir, 'android'));
      expect(codesOf(runDoctor({ projectRoot: dir }))).toEqual([]);
      const missing = setup({ icons: { summer: { ...good, preview: './img/nope.png' } }, previews: false });
      expect(codesOf(runDoctor({ projectRoot: missing }))).toEqual(['image-missing']);
    });

    it('validates android.followSystemTheme', () => {
      const night = { ios: good.ios };
      const codes = (followSystemTheme: unknown) =>
        codesOf(runDoctor({ projectRoot: setup({ icons: { summer: good, night }, android: { followSystemTheme } }) }), 'error');
      expect(codes({ dark: 'summer' })).toEqual([]);
      expect(codes({ light: 'summer', dark: null })).toEqual([]);
      expect(codes({ dark: 'night' })).toEqual(['android-theme-invalid']);
      expect(codes({ dark: 'typo' })).toEqual(['android-theme-invalid']);
      expect(codes({ light: 'summer', dark: 'summer' })).toEqual(['android-theme-invalid']);
      expect(codes('summer')).toEqual(['android-theme-invalid']);
    });

    it('hashes like the plugin', () => {
      const dir = setup();
      fs.writeFileSync(path.join(dir, 'abc.txt'), 'abc');
      fs.mkdirSync(path.join(dir, 'x.icon'));
      fs.writeFileSync(path.join(dir, 'x.icon', 'icon.json'), '{}');
      // Same literals as plugin/src/__tests__/previews-test.ts.
      expect(hashInputs(dir, ['./abc.txt'])).toBe('a9993e364706816aba3e25717850c26c9cd0d89d');
      expect(hashInputs(dir, ['./abc.txt', './x.icon'])).toBe('f945306eafa80a438859f6a3a08a9d15ae5eb927');
    });
  });
});
