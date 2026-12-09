import * as fs from "fs";
import * as path from "path";

import { WarningAggregator } from "./configPlugins";

const WARNING_TAG = "@howincodes/expo-dynamic-app-icon";

/** `build/types.d.ts` of the installed package (this file lives in `plugin/build`). */
export const DEFAULT_TYPES_FILE = path.join(
  __dirname,
  "..",
  "..",
  "build",
  "types.d.ts",
);

export function renderIconNameUnion(names: string[]): string {
  return names.map((name) => JSON.stringify(name)).join(" | ") || "string";
}

export function renderTypesFile(
  names: string[],
  existing: string | null,
): string {
  const line = `IconName: ${renderIconNameUnion(names)};`;
  if (existing && /IconName:[^\n]*/.test(existing)) {
    return existing.replace(/IconName:[^\n]*/, line);
  }
  return `export interface DynamicAppIconRegistry {\n  ${line}\n}\n`;
}

function warn(message: string) {
  // Shown by `expo prebuild`; config reads (e.g. `expo start`) stay quiet.
  WarningAggregator.addWarningIOS(WARNING_TAG, message);
}

/**
 * Narrow the `IconName` type in the installed package to the configured keys.
 *
 * This is best effort and never fails the config: under Yarn Plug'n'Play, or when
 * the package folder is read-only, it is skipped with a warning. The file is
 * replaced through a temporary file and a rename, so a copy that pnpm hard-links
 * into its shared store is never modified in place.
 */
export function writeIconNameTypes(
  names: string[],
  typesFile: string = DEFAULT_TYPES_FILE,
): "written" | "unchanged" | "skipped" {
  if (process.env.EXPO_DYNAMIC_APP_ICON_SKIP_TYPES === "1") {
    return "skipped";
  }
  if ((process.versions as Record<string, string | undefined>).pnp) {
    warn(
      "Typed icon names were not generated: Yarn Plug'n'Play packages are read-only. IconName falls back to string.",
    );
    return "skipped";
  }

  try {
    const dir = path.dirname(typesFile);
    if (!fs.existsSync(dir)) {
      // The package has not been built (e.g. a source checkout); nothing to type.
      return "skipped";
    }
    const existing = fs.existsSync(typesFile)
      ? fs.readFileSync(typesFile, "utf8")
      : null;
    const next = renderTypesFile(names, existing);
    if (next === existing) {
      return "unchanged";
    }
    const tmp = path.join(dir, `.types.d.ts.${process.pid}.${Date.now()}.tmp`);
    fs.writeFileSync(tmp, next);
    try {
      fs.renameSync(tmp, typesFile);
    } catch (error) {
      fs.rmSync(tmp, { force: true });
      throw error;
    }
    return "written";
  } catch (error: any) {
    warn(
      `Typed icon names were not generated (${error?.code ?? error?.message ?? error}). IconName falls back to string.`,
    );
    return "skipped";
  }
}
