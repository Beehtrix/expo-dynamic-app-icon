/**
 * Doctor checks for the plugin-generated picker previews and for
 * `android.followSystemTheme`. Mirrors plugin/src/previews.ts without
 * importing it (the CLI must work against any installed plugin version).
 */
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';

/** Mirrors the plugin: folder of the generated PNGs and the default module. */
export const PREVIEWS_DIR = path.join('.expo-dynamic-app-icon', 'previews');
export const DEFAULT_PREVIEWS_MODULE = 'expo-dynamic-app-icon-previews.ts';

export type CheckIssue = {
  level: 'error' | 'warning' | 'info';
  code: string;
  key: string | null;
  platform: 'ios' | 'android' | 'config';
  file?: string;
  message: string;
  hint?: string;
};

type Manifest = {
  files?: Record<string, string>;
  sources?: Record<string, { icon?: string; inputs?: string[]; sha1?: string }>;
};

const PREBUILD_HINT = 'Run "npx expo prebuild" to generate them again, then commit the previews folder and module.';

function isPlainObject(value: unknown): value is Record<string, any> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/** Same bytes-only hash as the plugin's `hashInputs`. */
export function hashInputs(projectRoot: string, inputs: string[]): string {
  const hash = crypto.createHash('sha1');
  const walk = (file: string) => {
    if (fs.statSync(file).isDirectory()) {
      for (const child of fs.readdirSync(file).sort()) {
        hash.update(`\0${child}\0`);
        walk(path.join(file, child));
      }
    } else {
      hash.update(fs.readFileSync(file));
    }
  };
  for (const input of inputs) walk(path.resolve(projectRoot, input));
  return hash.digest('hex');
}

/** Every string value inside `value` (image paths of an icon entry). */
function stringsIn(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string') out.push(value);
  else if (isPlainObject(value)) Object.values(value).forEach((v) => stringsIn(v, out));
  return out;
}

/** The image paths of the primary icon in the app config. */
function defaultIconPaths(exp: Record<string, any>): string[] {
  return stringsIn({ icon: exp.icon, ios: exp.ios?.icon, android: exp.android?.icon, adaptive: exp.android?.adaptiveIcon });
}

/** `true` for an icon whose only preview source is an iOS `.icon` folder (needs Xcode's ictool). */
function glassOnly(entry: unknown): boolean {
  if (!isPlainObject(entry) || entry.preview || entry.android) return false;
  const ios = entry.ios;
  return (typeof ios === 'string' && /\.icon\/?$/.test(ios)) || (isPlainObject(ios) && 'icon' in ios);
}

/**
 * Check the generated previews: present for every icon, made from the
 * current art, and listed in the generated module. Skipped when previews are
 * off, and in projects that were never prebuilt (nothing generated yet).
 */
export function checkPreviews(ctx: {
  projectRoot: string;
  exp: Record<string, any>;
  /** Plugin options (either form). */
  options: Record<string, any>;
  iconMap: Record<string, unknown>;
  optionsForm: boolean;
}): CheckIssue[] {
  const issues: CheckIssue[] = [];
  const add = (issue: Omit<CheckIssue, 'platform'> & { platform?: CheckIssue['platform'] }) =>
    issues.push({ platform: 'config', ...issue });
  const setting = ctx.optionsForm ? ctx.options.previews : undefined;
  if (setting === false) return issues;
  const moduleRel =
    isPlainObject(setting) && typeof setting.module === 'string' ? setting.module : DEFAULT_PREVIEWS_MODULE;

  const { projectRoot } = ctx;
  const dir = path.join(projectRoot, PREVIEWS_DIR);
  const manifestPath = path.join(dir, 'manifest.json');
  const modulePath = path.resolve(projectRoot, moduleRel);
  const prebuilt = ['ios', 'android'].some((d) => fs.existsSync(path.join(projectRoot, d)));
  if (!fs.existsSync(manifestPath) && !fs.existsSync(modulePath)) {
    if (prebuilt) {
      add({
        level: 'warning',
        code: 'previews-missing',
        key: null,
        message: `Picker previews have not been generated (${toPosix(PREVIEWS_DIR)} is missing).`,
        hint: 'Run "npx expo prebuild", or set "previews": false in the plugin options if you do not use them.',
      });
    }
    return issues;
  }

  let manifest: Manifest = {};
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  } catch {
    add({
      level: 'warning',
      code: 'previews-missing',
      key: null,
      file: toPosix(path.relative(projectRoot, manifestPath)),
      message: `${toPosix(path.join(PREVIEWS_DIR, 'manifest.json'))} is missing or unreadable, so the previews cannot be checked.`,
      hint: PREBUILD_HINT,
    });
    return issues;
  }
  const sources = isPlainObject(manifest.sources) ? manifest.sources : {};
  const byIcon = new Map<string, string[]>();
  for (const [file, source] of Object.entries(sources)) {
    const icon = source?.icon ?? file.replace(/(\.android)?\.png$/, '');
    byIcon.set(icon, [...(byIcon.get(icon) ?? []), file]);
  }

  let moduleText: string | null = null;
  try {
    moduleText = fs.readFileSync(modulePath, 'utf8');
  } catch {
    add({
      level: 'warning',
      code: 'previews-module-missing',
      key: null,
      file: moduleRel,
      message: `The generated previews module ${moduleRel} is missing, so getIconPreview() has nothing to return.`,
      hint: PREBUILD_HINT,
    });
  }

  const names = ['DEFAULT', ...Object.keys(ctx.iconMap)];
  for (const name of names) {
    const key = name === 'DEFAULT' ? null : name;
    const files = byIcon.get(name);
    // No primary icon in the app config: the plugin has nothing to render.
    if (name === 'DEFAULT' && !files?.length && !defaultIconPaths(ctx.exp).length) continue;
    if (!files?.length) {
      const glass = glassOnly(ctx.iconMap[name]);
      add({
        level: glass ? 'info' : 'warning',
        code: 'preview-missing',
        key,
        message: glass
          ? `No picker preview for "${name}": it is an Icon Composer (.icon) file and was prebuilt without Xcode 26's ictool.`
          : `No picker preview for "${name}".`,
        hint: glass ? 'Add a "preview" image to the icon, or prebuild on a Mac with Xcode 26+.' : PREBUILD_HINT,
      });
      continue;
    }
    const referenced = new Set(
      (name === 'DEFAULT' ? defaultIconPaths(ctx.exp) : stringsIn(ctx.iconMap[name])).map((p) => path.resolve(projectRoot, p))
    );
    for (const file of files) {
      const source = sources[file];
      const inputs = Array.isArray(source?.inputs) ? source.inputs : [];
      let stale: string | null = null;
      if (!fs.existsSync(path.join(dir, file))) {
        stale = `${toPosix(path.join(PREVIEWS_DIR, file))} is missing`;
      } else if (!inputs.length || inputs.some((i) => !referenced.has(path.resolve(projectRoot, i)))) {
        stale = 'the icon now uses other images';
      } else {
        try {
          if (hashInputs(projectRoot, inputs) !== source?.sha1) stale = `${inputs.join(', ')} changed`;
        } catch {
          stale = `${inputs.join(', ')} is missing`;
        }
      }
      if (stale) {
        add({
          level: 'warning',
          code: 'preview-stale',
          key,
          file: toPosix(path.join(PREVIEWS_DIR, file)),
          message: `The picker preview of "${name}" is out of date: ${stale}.`,
          hint: PREBUILD_HINT,
        });
        break;
      }
    }
    if (moduleText !== null && !moduleText.includes(`${JSON.stringify(name)}:`)) {
      add({
        level: 'warning',
        code: 'preview-stale',
        key,
        file: moduleRel,
        message: `${moduleRel} does not list "${name}".`,
        hint: PREBUILD_HINT,
      });
    }
  }
  for (const icon of byIcon.keys()) {
    if (!names.includes(icon)) {
      add({
        level: 'info',
        code: 'preview-orphan',
        key: null,
        message: `There is a picker preview for "${icon}", which is no longer an icon; the next prebuild removes it.`,
      });
    }
  }
  return issues;
}

/** Check `android.followSystemTheme`: names are "DEFAULT" or icons with an `android` entry. */
export function checkFollowSystemTheme(value: unknown, iconMap: Record<string, unknown>): CheckIssue[] {
  if (value === undefined || value === null || value === false) return [];
  const issue = (message: string): CheckIssue => ({
    level: 'error',
    code: 'android-theme-invalid',
    key: null,
    platform: 'android',
    message,
    hint: 'Use { "light"?: "<icon>" | "DEFAULT", "dark": "<icon>" | "DEFAULT" } with icons that have an "android" entry.',
  });
  if (!isPlainObject(value) || !('dark' in value)) {
    return [issue('"android.followSystemTheme" must be an object with a "dark" icon.')];
  }
  const out: CheckIssue[] = [];
  const names: Record<string, string> = {};
  for (const k of ['light', 'dark'] as const) {
    const raw = value[k] ?? 'DEFAULT';
    if (typeof raw !== 'string' || !raw) {
      out.push(issue(`"android.followSystemTheme.${k}" must be an icon name or "DEFAULT".`));
      continue;
    }
    const name = raw.toLowerCase() === 'default' ? 'DEFAULT' : raw;
    names[k] = name;
    const entry = iconMap[name];
    if (name !== 'DEFAULT' && !(isPlainObject(entry) && entry.android)) {
      out.push(
        issue(
          entry
            ? `"android.followSystemTheme.${k}" is "${name}", which has no "android" entry.`
            : `"android.followSystemTheme.${k}" is "${name}", which is not an icon.`
        )
      );
    }
  }
  if (names.light && names.light === names.dark) {
    out.push(issue(`"android.followSystemTheme" uses "${names.light}" for both themes, so the icon would never change.`));
  }
  return out;
}

function toPosix(file: string) {
  return file.split(path.sep).join('/');
}
