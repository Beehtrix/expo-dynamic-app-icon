import * as fs from "fs";
import * as os from "os";
import * as path from "path";

import { renderTypesFile, writeIconNameTypes } from "../types";

describe(renderTypesFile, () => {
  it("replaces the IconName line and keeps the rest", () => {
    const existing =
      "export interface DynamicAppIconRegistry {\n  IconName: string;\n}\n";
    expect(renderTypesFile(["red", "blue"], existing)).toBe(
      'export interface DynamicAppIconRegistry {\n  IconName: "red" | "blue";\n}\n',
    );
  });

  it("falls back to string when there are no icons", () => {
    expect(renderTypesFile([], null)).toContain("IconName: string;");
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
    process.env.EXPO_DYNAMIC_APP_ICON_SKIP_TYPES = env;
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("writes once and reports unchanged on repeat runs", () => {
    const file = path.join(dir, "types.d.ts");
    expect(writeIconNameTypes(["red"], file)).toBe("written");
    expect(writeIconNameTypes(["red"], file)).toBe("unchanged");
    expect(fs.readFileSync(file, "utf8")).toContain('IconName: "red";');
  });

  it("replaces the file instead of writing through a hard link", () => {
    const shared = path.join(dir, "store-copy.d.ts");
    const file = path.join(dir, "types.d.ts");
    fs.writeFileSync(
      shared,
      "export interface DynamicAppIconRegistry {\n  IconName: string;\n}\n",
    );
    fs.linkSync(shared, file);
    expect(writeIconNameTypes(["red"], file)).toBe("written");
    expect(fs.readFileSync(shared, "utf8")).toContain("IconName: string;");
    expect(fs.readFileSync(file, "utf8")).toContain('IconName: "red";');
  });

  it("skips quietly when the package is not built", () => {
    expect(
      writeIconNameTypes(["red"], path.join(dir, "missing", "types.d.ts")),
    ).toBe("skipped");
  });

  it("skips with a warning instead of throwing when the folder is read-only", () => {
    if (process.getuid?.() === 0) return; // root ignores permissions
    const file = path.join(dir, "types.d.ts");
    fs.writeFileSync(file, "IconName: string;\n");
    fs.chmodSync(dir, 0o500);
    try {
      expect(writeIconNameTypes(["red"], file)).toBe("skipped");
    } finally {
      fs.chmodSync(dir, 0o700);
    }
  });

  it("honours the opt-out environment variable", () => {
    process.env.EXPO_DYNAMIC_APP_ICON_SKIP_TYPES = "1";
    expect(writeIconNameTypes(["red"], path.join(dir, "types.d.ts"))).toBe(
      "skipped",
    );
  });
});
