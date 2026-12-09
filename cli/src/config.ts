/**
 * Loading the Expo config and locating this package's plugin options.
 */
import * as fs from 'fs';
import * as path from 'path';

import { PACKAGE_NAME, PLUGIN_NAMES, iconMapOf } from './rules';

export type IosIconInput =
  | string
  | { light?: string; dark?: string; tinted?: string; icon?: string; [k: string]: unknown };
export type AndroidIconInput =
  | string
  | {
      foregroundImage?: string;
      backgroundColor?: string;
      backgroundImage?: string;
      monochromeImage?: string;
      label?: string;
      [k: string]: unknown;
    };
export type IconEntry = { ios?: IosIconInput; android?: AndroidIconInput; [k: string]: unknown };

export type LoadedConfig = {
  projectRoot: string;
  /** The Expo config (`expo` object), plugins not applied. */
  exp: Record<string, any>;
  /** app.json / app.config.json, if any. */
  staticConfigPath: string | null;
  /** app.config.js / .ts / .mjs / .cjs, if any. */
  dynamicConfigPath: string | null;
  /** How the config was read. */
  loader: 'expo/config' | '@expo/config' | 'static-json';
};

const DYNAMIC_NAMES = ['.ts', '.mts', '.cts', '.mjs', '.cjs', '.js'].map((ext) => `app.config${ext}`);
const STATIC_NAMES = ['app.config.json', 'app.json'];

export function findConfigFiles(projectRoot: string) {
  const find = (names: string[]) =>
    names.map((n) => path.join(projectRoot, n)).find((p) => fs.existsSync(p)) ?? null;
  return { staticConfigPath: find(STATIC_NAMES), dynamicConfigPath: find(DYNAMIC_NAMES) };
}

function tryRequireFrom(id: string, projectRoot: string): any | null {
  try {
    const resolved = require.resolve(id, { paths: [projectRoot] });
    return require(resolved);
  } catch {
    return null;
  }
}

/**
 * Load the app config the same way Expo does. Prefers the project's own `expo/config`
 * (so the user's SDK semantics apply), then `@expo/config`, and finally falls back to
 * reading app.json directly when Expo is not installed.
 */
export function loadExpoConfig(projectRoot: string): LoadedConfig {
  const files = findConfigFiles(projectRoot);
  if (!files.staticConfigPath && !files.dynamicConfigPath) {
    throw new Error(`No app.json or app.config.* found in ${projectRoot}`);
  }
  const candidates: [LoadedConfig['loader'], string][] = [
    ['expo/config', 'expo/config'],
    ['@expo/config', '@expo/config'],
  ];
  for (const [loader, id] of candidates) {
    const mod = tryRequireFrom(id, projectRoot);
    if (!mod?.getConfig) continue;
    // skipPlugins keeps other plugins (and ours) from running, but it also drops the
    // `plugins` array, so the raw array is read separately below.
    const result = mod.getConfig(projectRoot, {
      skipSDKVersionRequirement: true,
      skipPlugins: true,
      isPublicConfig: false,
    });
    const exp = { ...result.exp, plugins: rawPlugins(projectRoot, result, mod) };
    return {
      projectRoot,
      exp,
      staticConfigPath: result.staticConfigPath ?? files.staticConfigPath,
      dynamicConfigPath: result.dynamicConfigPath ?? files.dynamicConfigPath,
      loader,
    };
  }
  if (files.dynamicConfigPath) {
    throw new Error(
      `${path.basename(files.dynamicConfigPath)} needs Expo to evaluate it. Install dependencies (npm install) and run again.`
    );
  }
  const raw = readJsonFile(files.staticConfigPath!);
  return {
    projectRoot,
    exp: raw.expo ?? raw,
    staticConfigPath: files.staticConfigPath,
    dynamicConfigPath: null,
    loader: 'static-json',
  };
}

/** The unevaluated `plugins` array of the project config. */
function rawPlugins(projectRoot: string, result: any, mod: any): unknown[] | undefined {
  const pick = (cfg: any) => (cfg && typeof cfg === 'object' ? (cfg.expo ?? cfg).plugins : undefined);
  if (!result.dynamicConfigPath) return pick(result.rootConfig);
  // Dynamic config: evaluate it (without running plugins) through @expo/config's own loader.
  const configDir = locateExpoConfigDir(projectRoot);
  const internal = configDir ? tryRequire(path.join(configDir, 'build', 'getConfig.js')) : null;
  if (internal?.getDynamicConfig) {
    const evaluated = internal.getDynamicConfig(result.dynamicConfigPath, {
      projectRoot,
      staticConfigPath: result.staticConfigPath,
      packageJsonPath: path.join(projectRoot, 'package.json'),
      config: { ...result.exp, ...(pick(result.rootConfig) ? { plugins: pick(result.rootConfig) } : {}) },
    });
    return pick(evaluated.config);
  }
  // Last resort: let Expo resolve plugins, like `npx expo config` does.
  return mod.getConfig(projectRoot, { skipSDKVersionRequirement: true }).exp.plugins;
}

function locateExpoConfigDir(projectRoot: string): string | null {
  const bases = [projectRoot];
  try {
    bases.unshift(path.dirname(require.resolve('expo/package.json', { paths: [projectRoot] })));
  } catch {
    /* expo not installed */
  }
  for (const base of bases) {
    try {
      return path.dirname(require.resolve('@expo/config/package.json', { paths: [base] }));
    } catch {
      /* try next */
    }
  }
  try {
    return path.dirname(require.resolve('@expo/config/package.json'));
  } catch {
    return null;
  }
}

function tryRequire(file: string): any | null {
  try {
    return require(file);
  } catch {
    return null;
  }
}

export function readJsonFile(file: string): any {
  const text = fs.readFileSync(file, 'utf8');
  try {
    return JSON.parse(text);
  } catch (e: any) {
    throw new Error(`${path.basename(file)} is not valid JSON: ${e.message}`);
  }
}

/** Is this `plugins` entry name a reference to our plugin? */
export function isOurPlugin(name: unknown, projectRoot: string): boolean {
  if (typeof name !== 'string') return false;
  if (PLUGIN_NAMES.some((n) => name === n || name.startsWith(`${n}/`))) return true;
  if (name.startsWith('.') || path.isAbsolute(name)) {
    // Local reference such as "../app.plugin.js" (used by this repo's example app).
    let dir = path.resolve(projectRoot, name);
    try {
      if (!fs.statSync(dir).isDirectory()) dir = path.dirname(dir);
    } catch {
      dir = path.dirname(dir);
    }
    try {
      const pkg = readJsonFile(path.join(dir, 'package.json'));
      return pkg.name === PACKAGE_NAME;
    } catch {
      return false;
    }
  }
  return false;
}

export type PluginLookup = {
  /** Number of matching entries in `plugins`. */
  count: number;
  /** Index of the first match in `plugins`. */
  index: number;
  name: string | null;
  /** Raw options value (second tuple element), or undefined for a bare string entry. */
  options: unknown;
};

export function findPluginEntry(exp: Record<string, any>, projectRoot: string): PluginLookup {
  const plugins: unknown[] = Array.isArray(exp.plugins) ? exp.plugins : [];
  let found: PluginLookup = { count: 0, index: -1, name: null, options: undefined };
  plugins.forEach((entry, index) => {
    const name = Array.isArray(entry) ? entry[0] : entry;
    if (!isOurPlugin(name, projectRoot)) return;
    if (found.count === 0) {
      found = { count: 0, index, name: name as string, options: Array.isArray(entry) ? entry[1] : undefined };
    }
    found.count++;
  });
  return found;
}

/** Version of the plugin installed in the project (falls back to this CLI's own package). */
export function installedPluginVersion(projectRoot: string, pluginName: string | null): string | null {
  if (pluginName && (pluginName.startsWith('.') || path.isAbsolute(pluginName))) {
    let dir = path.resolve(projectRoot, pluginName);
    if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) dir = path.dirname(dir);
    try {
      return readJsonFile(path.join(dir, 'package.json')).version ?? null;
    } catch {
      /* fall through */
    }
  }
  const pkg = tryRequireFrom(`${PACKAGE_NAME}/package.json`, projectRoot);
  if (pkg?.version) return pkg.version;
  return cliVersion();
}

export function cliVersion(): string {
  // Both cli/src (tests) and cli/build (published) sit two levels below the package root.
  try {
    return readJsonFile(path.join(__dirname, '..', '..', 'package.json')).version;
  } catch {
    return '0.0.0';
  }
}

// ---------------------------------------------------------------------------
// Writing app.json safely
// ---------------------------------------------------------------------------

export type WriteResult = { file: string; created: boolean; replaced: boolean };

/**
 * Add (or with `force`, replace) one icon entry in the static app.json plugin config.
 * Refuses dynamic configs. Preserves indentation, key order and trailing newline,
 * and writes atomically. With `dryRun`, only validates that the write would succeed.
 */
export function writeIconToStaticConfig(
  projectRoot: string,
  key: string,
  entry: IconEntry,
  opts: { force?: boolean; dryRun?: boolean } = {}
): WriteResult {
  const { staticConfigPath, dynamicConfigPath } = findConfigFiles(projectRoot);
  if (dynamicConfigPath) {
    throw new Error(
      `${path.basename(dynamicConfigPath)} is a dynamic config and cannot be edited safely. Paste the snippet into it by hand.`
    );
  }
  if (!staticConfigPath) throw new Error(`No app.json found in ${projectRoot}`);

  const text = fs.readFileSync(staticConfigPath, 'utf8');
  const json = readJsonFile(staticConfigPath);
  const indent = detectIndent(text);
  const newline = text.includes('\r\n') ? '\r\n' : '\n';
  const trailing = /\r?\n$/.test(text);

  const root: Record<string, any> = json.expo && typeof json.expo === 'object' ? json.expo : json;
  if (!Array.isArray(root.plugins)) root.plugins = [];
  const plugins: unknown[] = root.plugins;

  let created = false;
  let replaced = false;
  let idx = plugins.findIndex((p) => isOurPlugin(Array.isArray(p) ? p[0] : p, projectRoot));
  if (idx === -1) {
    plugins.push([PACKAGE_NAME, {}]);
    idx = plugins.length - 1;
    created = true;
  }
  let tuple = plugins[idx];
  if (!Array.isArray(tuple)) {
    tuple = [tuple, {}];
    plugins[idx] = tuple;
  }
  const t = tuple as unknown[];
  if (t[1] === undefined || t[1] === null) t[1] = {};
  if (Array.isArray(t[1]) || typeof t[1] !== 'object') {
    throw new Error('The plugin options are not an object (the old array form is not supported). Convert them first.');
  }
  // Either form: a plain map of icons, or { icons: {...}, ios?, android? }.
  const options = iconMapOf(t[1] as Record<string, unknown>);
  const existing = Object.keys(options).find((k) => k.toLowerCase() === key.toLowerCase());
  if (existing !== undefined) {
    if (!opts.force) {
      throw new Error(`Icon "${existing}" already exists in ${path.basename(staticConfigPath)}. Use --force to replace it.`);
    }
    replaced = true;
    if (existing !== key) delete options[existing];
  }
  options[key] = entry;

  if (opts.dryRun) return { file: staticConfigPath, created, replaced };

  let out = JSON.stringify(json, null, indent);
  if (newline !== '\n') out = out.replace(/\n/g, newline);
  if (trailing) out += newline;
  const tmp = `${staticConfigPath}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, out);
  fs.renameSync(tmp, staticConfigPath);
  return { file: staticConfigPath, created, replaced };
}

function detectIndent(text: string): string | number {
  const m = text.match(/^[{[]\r?\n([ \t]+)\S/);
  if (!m) return 2;
  return m[1].startsWith('\t') ? '\t' : m[1].length;
}
