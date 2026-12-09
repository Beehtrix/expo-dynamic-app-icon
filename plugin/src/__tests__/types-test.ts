import * as fs from "fs";
import * as os from "os";
import * as path from "path";

import { renderTypesFile, writeIconNameTypes } from "../types";

describe(renderTypesFile, () => {
  it("augments the package registry with a union of names", () => {
    const file = renderTypesFile(["red", "blue"]);
    expect(file).toContain(
      'declare module "@howincodes/expo-dynamic-app-icon" {',
    );
    expect(file).toContain('IconName: "red" | "blue";');
    // A module (not a script), so it augments instead of replacing the types.
    expect(file).toContain('import "@howincodes/expo-dynamic-app-icon";');
    expect(file).toContain("export {};");
  });

  it("falls back to string when there are no icons", () => {
    expect(renderTypesFile([])).toContain("IconName: string;");
  });
});

describe(writeIconNameTypes, () => {
  let dir: string;
  const env = process.env.EXPO_DYNAMIC_APP_ICON_SKIP_TYPES;

  beforeEach(() => {
    delete process.env.EXPO_DYNAMIC_APP_ICON_SKIP_TYPES;
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "edai-types-"));
  });

  afterEach(() => {
    if (env === undefined) delete process.env.EXPO_DYNAMIC_APP_ICON_SKIP_TYPES;
    else process.env.EXPO_DYNAMIC_APP_ICON_SKIP_TYPES = env;
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("writes into the project once and reports unchanged on repeat runs", () => {
    const file = "expo-dynamic-app-icon-env.d.ts";
    expect(writeIconNameTypes(["red"], dir, file)).toBe("written");
    expect(writeIconNameTypes(["red"], dir, file)).toBe("unchanged");
    expect(fs.readFileSync(path.join(dir, file), "utf8")).toContain(
      'IconName: "red";',
    );
  });

  it("creates folders for a custom path", () => {
    expect(writeIconNameTypes(["red"], dir, "types/icons.d.ts")).toBe(
      "written",
    );
    expect(fs.existsSync(path.join(dir, "types", "icons.d.ts"))).toBe(true);
  });

  it("can be turned off", () => {
    expect(writeIconNameTypes(["red"], dir, false)).toBe("skipped");
    expect(fs.readdirSync(dir)).toEqual([]);
  });

  it("skips with a warning instead of throwing when the folder is read-only", () => {
    if (process.getuid?.() === 0) return; // root ignores permissions
    fs.chmodSync(dir, 0o500);
    try {
      expect(writeIconNameTypes(["red"], dir, "env.d.ts")).toBe("skipped");
    } finally {
      fs.chmodSync(dir, 0o700);
    }
  });

  it("honours the opt-out environment variable", () => {
    process.env.EXPO_DYNAMIC_APP_ICON_SKIP_TYPES = "1";
    expect(writeIconNameTypes(["red"], dir, "env.d.ts")).toBe("skipped");
  });
});
