#!/usr/bin/env node
// Checks what `npm pack` would publish. Lifecycle scripts (prepare) may print
// build output before the JSON, so the JSON array is cut out of stdout.
const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const stdout = execFileSync("npm", ["pack", "--dry-run", "--json"], {
  cwd: root,
  encoding: "utf8",
  stdio: ["ignore", "pipe", "inherit"],
});

const start = stdout.search(/^\[\s*$/m);
const end = stdout.lastIndexOf("]");
if (start === -1 || end < start) {
  console.error("Could not find the JSON output of npm pack:\n" + stdout);
  process.exit(1);
}
const [pack] = JSON.parse(stdout.slice(start, end + 1));
const files = pack.files.map((file) => file.path);

const mustInclude = [
  "LICENSE",
  "README.md",
  "CHANGELOG.md",
  "package.json",
  "app.plugin.js",
  "expo-module.config.json",
  "build/index.js",
  "build/index.d.ts",
  "build/types.d.ts",
  "build/mock.js",
  "build/jest/mock.js",
  "jest.js",
  "jest.d.ts",
  "plugin/build/withDynamicIcon.js",
  "ios/ExpoDynamicAppIconModule.swift",
  "ios/ExpoDynamicAppIcon.podspec",
  "android/build.gradle",
  "android/src/main/AndroidManifest.xml",
];
const mustExclude = [
  /__tests__/,
  /__mocks__/,
  /\.tsbuildinfo$/,
  /^plugin\/src\//,
  /^example\//,
  /^\.github\//,
  /^scripts\//,
  /^node_modules\//,
];

const errors = [];
for (const file of mustInclude) {
  if (!files.includes(file)) errors.push(`missing: ${file}`);
}
for (const file of files) {
  if (mustExclude.some((pattern) => pattern.test(file))) {
    errors.push(`should not be published: ${file}`);
  }
}

// The shipped registry must stay empty; apps narrow IconName through module
// augmentation in their own project (the plugin writes that file).
const typesFile = path.join(root, "build", "types.d.ts");
if (
  fs.existsSync(typesFile) &&
  !/interface DynamicAppIconRegistry \{\s*\}/.test(
    fs.readFileSync(typesFile, "utf8"),
  )
) {
  errors.push("build/types.d.ts must declare an empty DynamicAppIconRegistry");
}

// jest.js loads build/jest without Babel (the package is not in jest-expo's
// transformIgnorePatterns allowlist): it must be plain CommonJS without JSX.
const jestDir = path.join(root, "build", "jest");
if (fs.existsSync(jestDir)) {
  const walk = (dir) =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const full = path.join(dir, entry.name);
      return entry.isDirectory() ? walk(full) : [full];
    });
  for (const file of walk(jestDir).filter((f) => f.endsWith(".js"))) {
    const code = fs.readFileSync(file, "utf8");
    const rel = path.relative(root, file);
    if (/^\s*(import|export)\s/m.test(code)) {
      errors.push(`${rel} must be CommonJS (found import/export)`);
    }
    if (/(return|=|\(|,)\s*<[A-Za-z]/.test(code)) {
      errors.push(`${rel} must not contain JSX`);
    }
  }
}

if (errors.length) {
  console.error(`npm pack check failed:\n  ${errors.join("\n  ")}`);
  process.exit(1);
}
console.log(
  `npm pack check passed: ${files.length} files, ${pack.size} bytes packed.`
);
