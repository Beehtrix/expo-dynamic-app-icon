// Tests of the React layer (src/__tests__): hooks, picker and schedules, run
// once as iOS and once as Android with React Native's own Jest preset. Plugin
// and CLI tests have their own configs (plugin/, cli/jest.config.js).
const rnPreset = require("react-native/jest-preset");

/** @type {import('jest').Config} */
module.exports = {
  projects: ["ios", "android"].map((platform) => ({
    ...rnPreset,
    displayName: platform,
    haste: { ...rnPreset.haste, defaultPlatform: platform },
    rootDir: __dirname,
    roots: ["<rootDir>/src"],
    testRegex: "/__tests__/.*-test\\.tsx?$",
    testPathIgnorePatterns: ["/node_modules/", "/src/__tests__/(errors|index|mock|web)-test\\.ts$"],
    clearMocks: true,
    snapshotResolver: `<rootDir>/scripts/jest/snapshotResolver.${platform}.js`,
  })),
};
