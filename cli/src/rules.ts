/**
 * Naming rules mirrored from plugin/src/withDynamicIcon.ts.
 *
 * The CLI deliberately does not import the plugin: it must keep working against
 * any installed plugin version, and must never trigger the plugin's side effects.
 * If the plugin's naming scheme changes, update this file (and its tests).
 */

export const PACKAGE_NAME = '@howincodes/expo-dynamic-app-icon';
/** Names under which the plugin may be referenced in `plugins`. */
export const PLUGIN_NAMES = [PACKAGE_NAME, 'expo-dynamic-app-icon'];

/** Value returned by getAppIcon() for the primary icon, so it cannot be an alternate key. */
export const RESERVED_KEYS = ['default'];

/** Android adaptive-icon geometry (dp). */
export const ADAPTIVE = {
  canvas: 108,
  /** Visible viewport after the launcher mask (72dp of 108dp). */
  viewport: 72,
  /** Safe zone: a 66dp diameter circle that no mask shape will clip. */
  safeZone: 66,
} as const;

/** iOS alternate icons are rendered from one 1024px marketing-size image. */
export const IOS_ICON_SIZE = 1024;
/** Expo recommends adaptive foregrounds of at least 512px; the plugin renders 432px (108dp @ xxxhdpi). */
export const ANDROID_FOREGROUND_MIN = 512;
export const ANDROID_FOREGROUND_RENDER = 432;
/** Legacy (non-adaptive) icon sizes the plugin renders per density, square + round. */
export const ANDROID_LEGACY_SIZES = [162, 108, 216, 324, 432];

/** Same transform as the plugin's getSafeResourceName(). */
export function androidResourceName(key: string): string {
  return key.replace(/[^a-zA-Z0-9_]/g, '_').toLowerCase();
}

/** Asset-catalog set name the plugin generates for a key (`AppIcon-<key>`). */
export function iosIconName(key: string): string {
  return `AppIcon-${key}`;
}

/** Name of the generated `<activity-alias>` (appended to `<package>.MainActivity`). */
export function androidAliasSuffix(key: string): string {
  return `MainActivity${key}`;
}

export type KeyProblem = {
  level: 'error' | 'warning';
  code: string;
  message: string;
  hint?: string;
};

/**
 * Validate a single icon key. `legacyAndroid` is true when the key uses the string
 * (non-adaptive) Android form, which names a mipmap resource after the key itself.
 */
export function validateKey(key: string, opts: { legacyAndroid?: boolean } = {}): KeyProblem[] {
  const problems: KeyProblem[] = [];
  if (key.length === 0) {
    return [{ level: 'error', code: 'key-empty', message: 'Icon key is empty.' }];
  }
  if (RESERVED_KEYS.includes(key.toLowerCase())) {
    problems.push({
      level: 'error',
      code: 'key-reserved',
      message: `"${key}" is reserved: getAppIcon() returns "DEFAULT" for the primary icon.`,
      hint: 'Pick another name, for example "classic".',
    });
  }
  if (!/^[A-Za-z0-9_]+$/.test(key)) {
    problems.push({
      level: 'error',
      code: 'key-invalid-chars',
      message: `"${key}" has characters that are not allowed in an Android component name or the iOS build setting.`,
      hint: `Use letters, digits and "_" only, for example "${suggestKey(key)}".`,
    });
  }
  if (/^[0-9]/.test(key)) {
    problems.push({
      level: opts.legacyAndroid ? 'error' : 'warning',
      code: 'key-leading-digit',
      message: opts.legacyAndroid
        ? `"${key}" starts with a digit, so its Android mipmap resource name is invalid.`
        : `"${key}" starts with a digit, which breaks Android resource names if you ever switch to a plain PNG icon.`,
      hint: 'Start the key with a letter.',
    });
  }
  const res = androidResourceName(key);
  if (opts.legacyAndroid && (res === 'ic_launcher' || res === 'ic_launcher_round' || res.startsWith('ic_launcher_'))) {
    problems.push({
      level: 'error',
      code: 'key-shadows-launcher',
      message: `"${key}" maps to the Android resource "@mipmap/${res}", which overwrites the app's primary launcher icon.`,
      hint: 'Rename the key.',
    });
  }
  return problems;
}

/** Find keys that collide after case-folding (iOS file systems) or Android resource sanitising. */
export function findCollisions(keys: string[]): { keys: string[]; reason: string }[] {
  const out: { keys: string[]; reason: string }[] = [];
  const seen = new Set<string>();
  const group = (fn: (k: string) => string, reason: string) => {
    const map = new Map<string, string[]>();
    for (const k of keys) {
      const n = fn(k);
      map.set(n, [...(map.get(n) ?? []), k]);
    }
    for (const [, ks] of map) {
      const id = [...ks].sort().join('\u0000');
      if (ks.length > 1 && !seen.has(id)) {
        seen.add(id);
        out.push({ keys: ks, reason });
      }
    }
  };
  group((k) => k.toLowerCase(), 'differ only by letter case (iOS asset names and Android resources are case-insensitive)');
  group(androidResourceName, 'map to the same Android resource name');
  return out;
}

export function suggestKey(key: string): string {
  let s = key
    .trim()
    .replace(/[^A-Za-z0-9]+(.)?/g, (_, c: string | undefined) => (c ? c.toUpperCase() : ''));
  if (/^[0-9]/.test(s)) s = `icon${s}`;
  if (!s) s = 'myIcon';
  return s.charAt(0).toLowerCase() + s.slice(1);
}

/** Minimal semver compare (major.minor.patch, pre-release ignored). Returns -1, 0 or 1. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(/[.-]/).slice(0, 3).map((n) => parseInt(n, 10) || 0);
  const pb = b.split(/[.-]/).slice(0, 3).map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] < pb[i] ? -1 : 1;
  }
  return 0;
}
