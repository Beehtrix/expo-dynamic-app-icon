/**
 * `expo-dynamic-app-icon doctor`: validate the plugin config and every referenced image.
 */
import * as fs from 'fs';
import * as path from 'path';

import {
  AndroidIconInput,
  IconEntry,
  IosIconInput,
  findPluginEntry,
  installedPluginVersion,
  loadExpoConfig,
  LoadedConfig,
} from '../config';
import { alphaStats, contentOutsideCircle, ImageProbe, isAndroidHexColor, probeImage } from '../image';
import {
  ADAPTIVE,
  ANDROID_FOREGROUND_MIN,
  ANDROID_FOREGROUND_RENDER,
  ANDROID_LEGACY_SIZES,
  ANDROID_LEGACY_SIZES_3X,
  IOS_GLASS_ICON_BYTES,
  OPTION_KEYS,
  isOptionsForm,
  supports,
  findCollisions,
  IOS_ICON_SIZE,
  PACKAGE_NAME,
  validateKey,
} from '../rules';
import { checkFollowSystemTheme, checkPreviews } from '../previews';
import { formatBytes, Painter, plural, symbols } from '../ui';

export type Level = 'error' | 'warning' | 'info';
export type Platform = 'ios' | 'android' | 'config';

export type Issue = {
  level: Level;
  code: string;
  key: string | null;
  platform: Platform;
  file?: string;
  message: string;
  hint?: string;
};

export type ImageRole =
  | 'ios-light'
  | 'ios-dark'
  | 'ios-tinted'
  | 'android-legacy'
  | 'android-foreground'
  | 'android-background'
  | 'android-monochrome';

export type ImageReport = {
  role: ImageRole;
  platform: 'ios' | 'android';
  /** Path as written in the config. */
  path: string;
  exists: boolean;
  format?: string;
  width?: number;
  height?: number;
  /** File format carries an alpha channel. */
  alphaChannel?: boolean;
  /** Share of pixels that are not fully opaque (PNG only). */
  translucentRatio?: number;
  bytes?: number;
  status: Level | 'ok';
};

export type IconReport = {
  key: string;
  platforms: { ios: boolean; android: boolean };
  images: ImageReport[];
  /** Estimated bytes added to the app binary by this alternate icon. */
  sizeEstimate: { ios: number; android: number; total: number };
};

export type DoctorReport = {
  schemaVersion: 1;
  ok: boolean;
  projectRoot: string;
  configFile: string | null;
  configLoader: LoadedConfig['loader'] | null;
  plugin: { name: string | null; version: string | null; found: boolean };
  icons: IconReport[];
  issues: Issue[];
  summary: { errors: number; warnings: number; infos: number; iconCount: number; estimatedBytes: number };
};

const ROLE_LABEL: Record<ImageRole, string> = {
  'ios-light': 'iOS light',
  'ios-dark': 'iOS dark',
  'ios-tinted': 'iOS tinted',
  'android-legacy': 'Android icon',
  'android-foreground': 'Android foreground',
  'android-background': 'Android background',
  'android-monochrome': 'Android monochrome',
};

/** Pixels in the iOS renditions actool derives from the 1024px image (60@2x, 60@3x, 76@2x, 83.5@2x). */
const IOS_RENDITION_RATIO = (120 * 120 + 180 * 180 + 152 * 152 + 167 * 167) / (1024 * 1024);

export type DoctorOptions = { projectRoot: string };

export function runDoctor({ projectRoot }: DoctorOptions): DoctorReport {
  const issues: Issue[] = [];
  const icons: IconReport[] = [];
  const add = (issue: Issue) => issues.push(issue);
  const report: DoctorReport = {
    schemaVersion: 1,
    ok: false,
    projectRoot,
    configFile: null,
    configLoader: null,
    plugin: { name: null, version: null, found: false },
    icons,
    issues,
    summary: { errors: 0, warnings: 0, infos: 0, iconCount: 0, estimatedBytes: 0 },
  };

  let loaded: LoadedConfig;
  try {
    loaded = loadExpoConfig(projectRoot);
  } catch (e: any) {
    add({ level: 'error', code: 'config-unreadable', key: null, platform: 'config', message: e.message });
    return finish(report);
  }
  report.configFile = loaded.dynamicConfigPath ?? loaded.staticConfigPath;
  report.configLoader = loaded.loader;

  const entry = findPluginEntry(loaded.exp, projectRoot);
  report.plugin.found = entry.count > 0;
  report.plugin.name = entry.name;
  report.plugin.version = installedPluginVersion(projectRoot, entry.name);

  if (entry.count === 0) {
    add({
      level: 'error',
      code: 'plugin-missing',
      key: null,
      platform: 'config',
      message: `${PACKAGE_NAME} is not listed in "plugins".`,
      hint: `Add ["${PACKAGE_NAME}", { "myIcon": { "ios": "./icon.png", "android": { ... } } }] to expo.plugins, or run "generate --write".`,
    });
    return finish(report);
  }
  if (entry.count > 1) {
    add({
      level: 'warning',
      code: 'plugin-duplicate',
      key: null,
      platform: 'config',
      message: `The plugin is listed ${entry.count} times in "plugins"; only one entry should configure icons.`,
    });
  }

  const options = entry.options;
  if (Array.isArray(options)) {
    add({
      level: 'error',
      code: 'options-array-form',
      key: null,
      platform: 'config',
      message: 'The array form of plugin options is not supported (it generates icons with no images).',
      hint: 'Use an object: { "myIcon": { "ios": "./a.png", "android": { "foregroundImage": "./b.png", "backgroundColor": "#FFFFFF" } } }.',
    });
    return finish(report);
  }
  if (options === undefined || options === null || typeof options !== 'object') {
    add({
      level: options === undefined ? 'warning' : 'error',
      code: 'options-missing',
      key: null,
      platform: 'config',
      message: 'The plugin has no icon options, so no alternate icons are generated.',
      hint: `Use ["${PACKAGE_NAME}", { ... }] or run "expo-dynamic-app-icon generate <image> --name <key> --write".`,
    });
    return finish(report);
  }

  const version = report.plugin.version;
  let iconMap = options as Record<string, IconEntry>;
  if (isOptionsForm(options)) {
    if (!supports(version, 'v4Options')) {
      add({
        level: 'error',
        code: 'options-form-unsupported',
        key: null,
        platform: 'config',
        message: `Plugin ${version} does not understand the { "icons": ... } options form (supported from 4.0.0); it would treat "icons" as an icon name.`,
        hint: 'Upgrade the package, or list the icons directly in the plugin options.',
      });
    }
    for (const extra of Object.keys(options).filter((k) => !OPTION_KEYS.includes(k))) {
      add({
        level: 'error',
        code: 'unknown-option',
        key: null,
        platform: 'config',
        message: `Unknown plugin option "${extra}". With the "icons" form, every icon goes inside "icons".`,
      });
    }
    const ios = (options as Record<string, any>).ios;
    if (ios !== undefined && (typeof ios !== 'object' || ios === null || Array.isArray(ios))) {
      add({ level: 'error', code: 'option-invalid', key: null, platform: 'ios', message: '"ios" options must be an object.' });
    } else if (ios?.allowSilent === true) {
      add({
        level: 'info',
        code: 'ios-allow-silent',
        key: null,
        platform: 'ios',
        message:
          'ios.allowSilent compiles in a private UIKit API (App Review guideline 2.5.1 allows public APIs only); users report the alert shows on iOS 26.1+ anyway.',
      });
    }
    const android = (options as Record<string, any>).android;
    if (android !== undefined && (typeof android !== 'object' || android === null || Array.isArray(android))) {
      add({ level: 'error', code: 'option-invalid', key: null, platform: 'android', message: '"android" options must be an object.' });
    }
    iconMap = options.icons as Record<string, IconEntry>;
    if (android?.followSystemTheme !== undefined && supports(version, 'v4Options')) {
      checkFollowSystemTheme(android.followSystemTheme, iconMap).forEach(add);
    }
  }
  const keys = Object.keys(iconMap);
  if (keys.length === 0) {
    add({
      level: 'warning',
      code: 'options-empty',
      key: null,
      platform: 'config',
      message: 'No alternate icons are configured.',
    });
  }

  for (const c of findCollisions(keys)) {
    add({
      level: 'error',
      code: 'key-collision',
      key: null,
      platform: 'config',
      message: `Icon keys ${c.keys.map((k) => `"${k}"`).join(' and ')} ${c.reason}.`,
      hint: 'Rename one of them.',
    });
  }

  const legacyPlugin = !supports(version, 'singlePlatformKeys');
  const preMonochromePlugin = !supports(version, 'v4Options');
  const legacySizes = preMonochromePlugin ? ANDROID_LEGACY_SIZES_3X : ANDROID_LEGACY_SIZES;
  const probeCache = new Map<string, { probe?: ImageProbe; error?: string; bytes: number; isDir: boolean; exists: boolean }>();

  for (const key of keys) {
    const icon = iconMap[key];
    const iconReport: IconReport = {
      key,
      platforms: { ios: false, android: false },
      images: [],
      sizeEstimate: { ios: 0, android: 0, total: 0 },
    };
    icons.push(iconReport);

    if (!icon || typeof icon !== 'object' || Array.isArray(icon)) {
      add({
        level: 'error',
        code: 'icon-invalid',
        key,
        platform: 'config',
        message: `Icon "${key}" must be an object with "ios" and/or "android".`,
      });
      continue;
    }

    const legacyAndroid = typeof icon.android === 'string';
    for (const p of validateKey(key, { legacyAndroid })) {
      add({ ...p, key, platform: 'config' });
    }
    if (icon.preview !== undefined && !preMonochromePluginFor(version)) {
      if (typeof icon.preview !== 'string' || !icon.preview) {
        add({ level: 'error', code: 'image-path-invalid', key, platform: 'config', message: '"preview" must be an image path.' });
      } else if (!fs.existsSync(path.resolve(projectRoot, icon.preview))) {
        add({
          level: 'error',
          code: 'image-missing',
          key,
          platform: 'config',
          file: icon.preview,
          message: `Preview image not found: ${icon.preview}`,
          hint: `Resolved to ${path.resolve(projectRoot, icon.preview)}`,
        });
      }
    }
    const knownIconKeys = preMonochromePluginFor(version) ? ['ios', 'android'] : ['ios', 'android', 'preview'];
    for (const extra of Object.keys(icon).filter((k) => !knownIconKeys.includes(k))) {
      add({
        level: 'warning',
        code: 'unknown-option',
        key,
        platform: 'config',
        message: `Unknown option "${extra}" is ignored.`,
      });
    }

    const hasIos = icon.ios !== undefined && icon.ios !== null;
    const hasAndroid = icon.android !== undefined && icon.android !== null;
    iconReport.platforms = { ios: hasIos, android: hasAndroid };

    if (!hasIos && !hasAndroid) {
      add({ level: 'error', code: 'icon-empty', key, platform: 'config', message: 'Neither "ios" nor "android" is set.' });
      continue;
    }
    if (!hasAndroid) {
      add({
        level: legacyPlugin ? 'error' : preMonochromePlugin ? 'warning' : 'info',
        code: 'key-ios-only',
        key,
        platform: 'android',
        message: legacyPlugin
          ? `iOS only. Plugin ${version} still adds an Android launcher alias for it with no icon resource, which fails the Android build.`
          : 'iOS only: this icon is not available on Android.',
        hint: 'Add an "android" entry, or run "generate" to create one from the same artwork.',
      });
    }
    if (!hasIos) {
      add({
        level: preMonochromePlugin ? 'warning' : 'info',
        code: 'key-android-only',
        key,
        platform: 'ios',
        message: legacyPlugin
          ? `Android only. Plugin ${version} still lists "AppIcon-${key}" as an iOS alternate with no images.`
          : 'Android only: this icon is not available on iOS.',
        hint: 'Add an "ios" entry.',
      });
    }

    const inspect = (role: ImageRole, rel: unknown): ImageReport | null => {
      const platform = role.startsWith('ios') ? 'ios' : 'android';
      if (typeof rel !== 'string' || rel.length === 0) {
        add({
          level: 'error',
          code: 'image-path-invalid',
          key,
          platform,
          message: `${ROLE_LABEL[role]} path must be a non-empty string.`,
        });
        return null;
      }
      const abs = path.resolve(projectRoot, rel);
      let info = probeCache.get(abs);
      if (!info) {
        info = { exists: false, isDir: false, bytes: 0 };
        try {
          const st = fs.statSync(abs);
          info.exists = true;
          info.isDir = st.isDirectory();
          info.bytes = st.size;
          if (!info.isDir) info.probe = probeImage(abs);
        } catch (e: any) {
          if (info.exists) info.error = e.message;
        }
        probeCache.set(abs, info);
      }
      const img: ImageReport = { role, platform, path: rel, exists: info.exists, status: 'ok' };
      iconReport.images.push(img);
      const issue = (level: Level, code: string, message: string, hint?: string) => {
        add({ level, code, key, platform, file: rel, message, hint });
      };

      if (!info.exists) {
        issue('error', 'image-missing', `${ROLE_LABEL[role]} image not found: ${rel}`, `Resolved to ${abs}`);
        return img;
      }
      if (info.isDir) {
        if (role.startsWith('ios') && rel.endsWith('.icon')) {
          issue(
            preMonochromePlugin ? 'error' : 'info',
            'ios-icon-composer',
            preMonochromePlugin
              ? `Icon Composer (.icon) alternates are not supported by plugin ${version}.`
              : 'Icon Composer (.icon) file: doctor does not inspect its layers.',
            preMonochromePlugin ? 'Export a 1024px PNG from Icon Composer instead.' : undefined
          );
        } else {
          issue('error', 'image-is-directory', `${ROLE_LABEL[role]} path is a directory: ${rel}`);
        }
        return img;
      }
      if (info.error || !info.probe) {
        issue('error', 'image-unreadable', `Cannot read ${rel}: ${info.error ?? 'unknown error'}`);
        return img;
      }
      const pr = info.probe;
      img.format = pr.format;
      img.width = pr.width;
      img.height = pr.height;
      img.alphaChannel = pr.hasAlphaChannel;
      img.bytes = info.bytes;
      let translucent = 0;
      if (pr.pixels) {
        const st = alphaStats(pr.pixels);
        translucent = st.translucent / st.total;
        img.translucentRatio = round(translucent, 4);
      }

      if (pr.format !== 'png') {
        issue(
          pr.format === 'webp' ? 'error' : 'warning',
          'image-format',
          `${rel} is ${pr.format.toUpperCase()}; ${pr.format === 'webp' ? 'the plugin image pipeline cannot read WebP' : 'PNG is recommended (doctor cannot inspect pixels of other formats)'}.`,
          'Convert it to PNG.'
        );
      }
      if (pr.width !== pr.height) {
        issue(
          'error',
          'image-not-square',
          `${rel} is ${pr.width}×${pr.height}; icons must be square (the plugin would crop it).`,
          'Pad or crop the artwork to a square canvas.'
        );
      }
      const side = Math.min(pr.width, pr.height);

      if (platform === 'ios') {
        if (side < IOS_ICON_SIZE) {
          issue('warning', 'ios-too-small', `${rel} is ${side}px; iOS icons should be ${IOS_ICON_SIZE}×${IOS_ICON_SIZE} (it will be upscaled and look blurry).`);
        }
        if (role === 'ios-light' && translucent > 0) {
          issue(
            'warning',
            'ios-transparency',
            `${rel} has transparent pixels (${pct(translucent)}); iOS icons must be opaque, so the plugin flattens them onto white.`,
            'Fill the background in the artwork, or use "generate --background <hex>".'
          );
        } else if (role === 'ios-light' && pr.hasAlphaChannel) {
          issue('info', 'ios-alpha-channel', `${rel} has an alpha channel but every pixel is opaque; the plugin strips it.`);
        } else if (role === 'ios-tinted' && translucent > 0 && preMonochromePlugin) {
          issue(
            'info',
            'ios-tinted-flattened',
            `Plugin ${version} flattens tinted icons onto white, so the transparent areas of ${rel} become white.`
          );
        }
      }

      if (role === 'android-foreground' || role === 'android-monochrome') {
        if (side < ANDROID_FOREGROUND_MIN) {
          issue('warning', 'android-too-small', `${rel} is ${side}px; use at least ${ANDROID_FOREGROUND_MIN}×${ANDROID_FOREGROUND_MIN} for adaptive icon layers.`);
        }
        if (pr.pixels && translucent === 0) {
          issue(
            'warning',
            role === 'android-foreground' ? 'android-foreground-opaque' : 'android-monochrome-opaque',
            role === 'android-foreground'
              ? `${rel} has no transparent pixels: the whole layer is masked by the launcher and the edges get cut off.`
              : `${rel} has no transparent pixels, so the themed icon is a plain filled shape.`,
            'Use the logo on a transparent background with padding; "generate" does this for you.'
          );
        } else if (!pr.pixels && !pr.hasAlphaChannel) {
          issue('warning', 'android-foreground-opaque', `${rel} has no alpha channel: the whole layer is masked by the launcher.`);
        }
        if (pr.pixels && translucent > 0 && pr.width === pr.height) {
          const outside = contentOutsideCircle(pr.pixels, ADAPTIVE.safeZone / 2 / ADAPTIVE.canvas);
          if (outside > 0.01) {
            issue(
              'warning',
              'android-safe-zone',
              `${pct(outside)} of the artwork in ${rel} lies outside the ${ADAPTIVE.safeZone}dp safe zone and may be clipped by launcher masks.`,
              `Keep the logo inside the central ${Math.round((ADAPTIVE.safeZone / ADAPTIVE.canvas) * 100)}% circle (${ADAPTIVE.safeZone} of ${ADAPTIVE.canvas}dp).`
            );
          }
        }
      }
      if (role === 'android-legacy' && side < ANDROID_FOREGROUND_RENDER) {
        issue('warning', 'android-too-small', `${rel} is ${side}px; the plugin renders it up to ${ANDROID_FOREGROUND_RENDER}px.`);
      }
      return img;
    };

    // ----- iOS -----
    const glassPath =
      typeof icon.ios === 'string' && /\.icon\/?$/.test(icon.ios)
        ? icon.ios
        : icon.ios && typeof icon.ios === 'object' && 'icon' in icon.ios
          ? (icon.ios as { icon?: unknown }).icon
          : undefined;
    if (hasIos && glassPath !== undefined) {
      checkGlassIcon(glassPath, {
        projectRoot,
        supported: !preMonochromePlugin,
        version,
        mixed: typeof icon.ios === 'object' && Object.keys(icon.ios as object).length > 1,
        add: (issue) => add({ ...issue, key, platform: 'ios' }),
      });
      iconReport.images.push({
        role: 'ios-light',
        platform: 'ios',
        path: String(glassPath),
        exists: typeof glassPath === 'string' && fs.existsSync(path.resolve(projectRoot, glassPath)),
        status: 'ok',
      });
      if (!preMonochromePlugin) iconReport.sizeEstimate.ios += IOS_GLASS_ICON_BYTES;
    } else if (hasIos) {
      const ios = icon.ios as IosIconInput;
      let variants: Partial<Record<'light' | 'dark' | 'tinted', unknown>>;
      if (typeof ios === 'string') {
        variants = { light: ios };
      } else if (typeof ios === 'object' && !Array.isArray(ios)) {
        variants = { light: ios.light, dark: ios.dark, tinted: ios.tinted };
        for (const extra of Object.keys(ios).filter((k) => !['light', 'dark', 'tinted'].includes(k))) {
          add({ level: 'warning', code: 'unknown-option', key, platform: 'ios', message: `Unknown iOS option "${extra}" is ignored.` });
        }
        if (ios.light === undefined) {
          add({
            level: 'error',
            code: 'ios-light-missing',
            key,
            platform: 'ios',
            message: '"ios" object has no "light" image, which is required.',
          });
          delete variants.light;
        }
        if (ios.dark === undefined) delete variants.dark;
        if (ios.tinted === undefined) delete variants.tinted;
      } else {
        add({ level: 'error', code: 'ios-invalid', key, platform: 'ios', message: '"ios" must be a path or { light, dark, tinted }.' });
        variants = {};
      }
      for (const v of ['light', 'dark', 'tinted'] as const) {
        if (v in variants) {
          const img = inspect(`ios-${v}` as ImageRole, variants[v]);
          if (img?.bytes && img.width) {
            iconReport.sizeEstimate.ios += scaleBytes(img, IOS_ICON_SIZE * IOS_ICON_SIZE * (1 + IOS_RENDITION_RATIO));
          }
        }
      }
      const missing = (['dark', 'tinted'] as const).filter((v) => !(v in variants));
      if (missing.length) {
        add({
          level: 'warning',
          code: 'ios-variants-missing',
          key,
          platform: 'ios',
          message: `No ${missing.join(' or ')} variant: iOS 18+ ${missing.length === 2 ? 'dark and tinted modes fall' : `${missing[0]} mode falls`} back to an automatic version of the light icon.`,
          hint: 'Use { "light": ..., "dark": ..., "tinted": ... }; "generate" creates all three.',
        });
      }
    }

    // ----- Android -----
    if (hasAndroid) {
      const android = icon.android as AndroidIconInput;
      if (typeof android === 'string') {
        const img = inspect('android-legacy', android);
        if (img?.bytes && img.width) {
          const px = legacySizes.reduce((s, n) => s + n * n, 0) * 2;
          iconReport.sizeEstimate.android += scaleBytes(img, px);
        }
        add({
          level: 'warning',
          code: 'android-not-adaptive',
          key,
          platform: 'android',
          file: android,
          message: 'Plain PNG icon, not an adaptive icon: launchers show it shrunk inside a white shape, and it has no monochrome layer (Android 13+ themed icons).',
          hint: 'Use { "foregroundImage", "backgroundColor", "monochromeImage" }; "generate" creates them.',
        });
      } else if (typeof android === 'object' && !Array.isArray(android)) {
        const known = ['foregroundImage', 'backgroundColor', 'backgroundImage', 'monochromeImage', 'label'];
        for (const extra of Object.keys(android).filter((k) => !known.includes(k))) {
          add({ level: 'warning', code: 'unknown-option', key, platform: 'android', message: `Unknown Android option "${extra}" is ignored.` });
        }
        if (android.foregroundImage === undefined) {
          add({ level: 'error', code: 'android-foreground-missing', key, platform: 'android', message: '"android" object has no "foregroundImage".' });
        } else {
          const img = inspect('android-foreground', android.foregroundImage);
          if (img?.bytes && img.width) {
            iconReport.sizeEstimate.android += scaleBytes(img, ANDROID_FOREGROUND_RENDER * ANDROID_FOREGROUND_RENDER) + 600;
          }
        }
        if (android.backgroundColor === undefined && (preMonochromePlugin || android.backgroundImage === undefined)) {
          add({
            level: 'error',
            code: 'android-background-color-missing',
            key,
            platform: 'android',
            message: preMonochromePlugin
              ? '"android" object has no "backgroundColor" (the plugin requires it).'
              : '"android" object has neither "backgroundColor" nor "backgroundImage".',
            hint: 'Add for example "backgroundColor": "#FFFFFF".',
          });
        } else if (android.backgroundColor !== undefined && !isAndroidHexColor(android.backgroundColor)) {
          add({
            level: 'error',
            code: 'android-background-color-invalid',
            key,
            platform: 'android',
            message: `backgroundColor ${JSON.stringify(android.backgroundColor)} is not a valid Android color.`,
            hint: 'Use #RGB, #ARGB, #RRGGBB or #AARRGGBB.',
          });
        }
        if (android.backgroundImage !== undefined) {
          inspect('android-background', android.backgroundImage);
          if (preMonochromePlugin) {
            add({ level: 'info', code: 'option-unsupported', key, platform: 'android', message: `"backgroundImage" is ignored by plugin ${version}.` });
          }
        }
        if (android.label !== undefined && preMonochromePlugin) {
          add({ level: 'info', code: 'option-unsupported', key, platform: 'android', message: `"label" is ignored by plugin ${version} (supported from 4.0.0).` });
        } else if (android.label !== undefined && (typeof android.label !== 'string' || !android.label.trim())) {
          add({ level: 'error', code: 'android-label-invalid', key, platform: 'android', message: '"label" must be a non-empty string.' });
        }
        if (android.monochromeImage !== undefined) {
          const img = inspect('android-monochrome', android.monochromeImage);
          if (img?.bytes && img.width && !preMonochromePlugin) {
            iconReport.sizeEstimate.android += scaleBytes(img, ANDROID_FOREGROUND_RENDER * ANDROID_FOREGROUND_RENDER);
          }
          if (preMonochromePlugin) {
            add({ level: 'info', code: 'option-unsupported', key, platform: 'android', message: `"monochromeImage" is ignored by plugin ${version} (supported from 4.0.0).` });
          }
        } else {
          add({
            level: 'warning',
            code: 'android-monochrome-missing',
            key,
            platform: 'android',
            message: 'No monochrome layer: Android 13+ themed icons skip it, and Android 16 QPR2+ auto-themes it, which can look wrong.',
            hint: 'Add "monochromeImage" (a white silhouette on transparency); "generate" creates one.',
          });
        }
      } else {
        add({ level: 'error', code: 'android-invalid', key, platform: 'android', message: '"android" must be a path or { foregroundImage, backgroundColor }.' });
      }
    }

    iconReport.sizeEstimate.total = iconReport.sizeEstimate.ios + iconReport.sizeEstimate.android;
  }

  if (supports(version, 'v4Options')) {
    checkPreviews({
      projectRoot,
      exp: loaded.exp,
      options: options as Record<string, any>,
      iconMap,
      optionsForm: isOptionsForm(options),
    }).forEach(add);
  }

  // Attach the worst status to each image row.
  const rank: Record<Level | 'ok', number> = { ok: 0, info: 1, warning: 2, error: 3 };
  for (const icon of icons) {
    for (const img of icon.images) {
      for (const i of issues) {
        if (
          i.level !== 'info' &&
          i.key === icon.key &&
          i.file === img.path &&
          i.platform === img.platform &&
          rank[i.level] > rank[img.status]
        ) {
          img.status = i.level;
        }
      }
    }
  }
  return finish(report);
}

function preMonochromePluginFor(version: string | null) {
  return !supports(version, 'v4Options');
}

function finish(report: DoctorReport): DoctorReport {
  const s = report.summary;
  s.errors = report.issues.filter((i) => i.level === 'error').length;
  s.warnings = report.issues.filter((i) => i.level === 'warning').length;
  s.infos = report.issues.filter((i) => i.level === 'info').length;
  s.iconCount = report.icons.length;
  s.estimatedBytes = report.icons.reduce((n, i) => n + i.sizeEstimate.total, 0);
  report.ok = s.errors === 0;
  return report;
}

/** Proxy for PNG size: bytes scale with pixel count. */
function scaleBytes(img: ImageReport, outPixels: number): number {
  const srcPixels = (img.width ?? 1) * (img.height ?? 1);
  return Math.round(((img.bytes ?? 0) * outPixels) / srcPixels);
}

function round(n: number, digits: number) {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}

function pct(r: number): string {
  const v = r * 100;
  return `${v < 1 ? v.toFixed(1) : Math.round(v)}%`;
}

// ---------------------------------------------------------------------------
// Text output
// ---------------------------------------------------------------------------

export function formatDoctor(report: DoctorReport, c: Painter, sym = symbols()): string {
  const lines: string[] = [];
  const mark = (level: Level | 'ok') =>
    level === 'ok' ? c.green(sym.ok) : level === 'error' ? c.red(sym.error) : level === 'warning' ? c.yellow(sym.warn) : c.blue(sym.info);
  const issueLines = (i: Issue, indent: string) => {
    lines.push(`${indent}${mark(i.level)} ${i.message}`);
    if (i.hint) lines.push(`${indent}  ${c.dim(`${sym.arrow} ${i.hint}`)}`);
  };

  lines.push('');
  lines.push(`${c.bold('expo-dynamic-app-icon doctor')}`);
  lines.push('');
  const rel = (p: string | null) => (p ? path.relative(process.cwd(), p) || '.' : '-');
  lines.push(`  ${c.dim('Project')}  ${rel(report.projectRoot)}${report.configFile ? c.dim(` (${path.basename(report.configFile)})`) : ''}`);
  if (report.plugin.found) {
    lines.push(`  ${c.dim('Plugin ')}  ${PACKAGE_NAME}${report.plugin.version ? ` ${report.plugin.version}` : ''}`);
    lines.push(`  ${c.dim('Icons  ')}  ${report.icons.length ? report.icons.map((i) => i.key).join(', ') : 'none'}`);
  }
  lines.push('');

  for (const i of report.issues.filter((x) => x.key === null)) issueLines(i, '  ');
  if (report.issues.some((x) => x.key === null)) lines.push('');

  for (const icon of report.icons) {
    const keyIssues = report.issues.filter((i) => i.key === icon.key);
    const worst = keyIssues.some((i) => i.level === 'error')
      ? 'error'
      : keyIssues.some((i) => i.level === 'warning')
        ? 'warning'
        : 'ok';
    lines.push(`  ${mark(worst)} ${c.bold(icon.key)}`);
    const roleLabel = (im: ImageReport) =>
      im.platform === 'ios' && /\.icon\/?$/.test(im.path) ? 'iOS Liquid Glass' : ROLE_LABEL[im.role];
    const width = Math.max(0, ...icon.images.map((im) => roleLabel(im).length));
    for (const im of icon.images) {
      const label = roleLabel(im).padEnd(width);
      const facts: string[] = [];
      if (im.width) facts.push(`${im.width}×${im.height}`);
      if (im.format) facts.push(im.format.toUpperCase());
      if (im.translucentRatio !== undefined) {
        facts.push(im.translucentRatio > 0 ? `${pct(im.translucentRatio)} transparent` : 'opaque');
      }
      lines.push(`      ${mark(im.status)} ${label}  ${im.path}${facts.length ? c.dim(`  ${facts.join(' · ')}`) : ''}`);
    }
    for (const i of keyIssues) issueLines(i, '      ');
    if (icon.sizeEstimate.total > 0) {
      const parts = [];
      if (icon.sizeEstimate.ios) parts.push(`iOS ${formatBytes(icon.sizeEstimate.ios)}`);
      if (icon.sizeEstimate.android) parts.push(`Android ${formatBytes(icon.sizeEstimate.android)}`);
      lines.push(`      ${c.dim(`≈ ${formatBytes(icon.sizeEstimate.total)} app size (${parts.join(', ')})`)}`);
    }
    lines.push('');
  }

  const s = report.summary;
  const counts = [
    s.errors ? c.red(plural(s.errors, 'error')) : c.green('0 errors'),
    s.warnings ? c.yellow(plural(s.warnings, 'warning')) : '0 warnings',
  ];
  if (s.infos) counts.push(c.blue(plural(s.infos, 'note')));
  lines.push(`  ${counts.join(c.dim(' · '))}`);
  if (s.iconCount > 0 && s.estimatedBytes > 0) {
    lines.push(
      c.dim(`  Estimated app-size cost of ${plural(s.iconCount, 'alternate icon')}: ≈ ${formatBytes(s.estimatedBytes)} (before App Store / Play compression)`)
    );
  }
  lines.push('');
  return lines.join('\n');
}

type GlassIssue = { level: Level; code: string; message: string; hint?: string; file?: string };

/**
 * Checks for an Icon Composer `.icon` alternate (plugin 4.0+): the folder exists
 * and has an icon.json, every image it names is in Assets/, and it is not mixed
 * with PNG variants (Xcode ignores a same-named PNG set).
 */
function checkGlassIcon(
  rel: unknown,
  ctx: {
    projectRoot: string;
    supported: boolean;
    version: string | null;
    mixed: boolean;
    add: (issue: GlassIssue) => void;
  }
) {
  if (typeof rel !== 'string' || !rel) {
    ctx.add({ level: 'error', code: 'image-path-invalid', message: 'The iOS "icon" path must be a non-empty string.' });
    return;
  }
  if (!ctx.supported) {
    ctx.add({
      level: 'error',
      code: 'ios-icon-composer',
      file: rel,
      message: `Icon Composer (.icon) alternates are not supported by plugin ${ctx.version} (supported from 4.0.0).`,
      hint: 'Upgrade the package, or export a 1024px PNG from Icon Composer.',
    });
    return;
  }
  if (ctx.mixed) {
    ctx.add({
      level: 'error',
      code: 'ios-icon-composer-mixed',
      file: rel,
      message: 'An iOS "icon" (.icon) cannot be combined with "light", "dark" or "tinted": Xcode generates the flat fallbacks itself.',
    });
  }
  const abs = path.resolve(ctx.projectRoot, rel);
  const jsonPath = path.join(abs, 'icon.json');
  if (!fs.existsSync(abs) || !fs.statSync(abs).isDirectory()) {
    ctx.add({ level: 'error', code: 'image-missing', file: rel, message: `Icon Composer folder not found: ${rel}`, hint: `Resolved to ${abs}` });
    return;
  }
  if (!fs.existsSync(jsonPath)) {
    ctx.add({
      level: 'error',
      code: 'ios-icon-composer-invalid',
      file: rel,
      message: `${rel} has no icon.json, so it is not an Icon Composer file.`,
      hint: 'Save the icon from Icon Composer (Xcode 26) and point "ios.icon" at the .icon folder.',
    });
    return;
  }
  try {
    const json = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
    const names = new Set<string>();
    for (const group of Array.isArray(json?.groups) ? json.groups : []) {
      for (const layer of Array.isArray(group?.layers) ? group.layers : []) {
        if (typeof layer?.['image-name'] === 'string') names.add(layer['image-name']);
      }
    }
    for (const name of names) {
      if (!fs.existsSync(path.join(abs, 'Assets', name))) {
        ctx.add({
          level: 'error',
          code: 'ios-icon-composer-asset-missing',
          file: rel,
          message: `icon.json uses "${name}", which is not in ${rel}/Assets.`,
        });
      }
    }
  } catch (e: any) {
    ctx.add({ level: 'error', code: 'ios-icon-composer-invalid', file: rel, message: `Cannot read ${rel}/icon.json: ${e.message}` });
    return;
  }
  ctx.add({
    level: 'info',
    code: 'ios-icon-composer',
    file: rel,
    message:
      'Liquid Glass (.icon) alternate: needs Xcode 26.4+ to build. Xcode adds flat light/dark/tinted fallbacks for iOS 18 and older, so each one adds about 1-3 MB to the app.',
  });
}
