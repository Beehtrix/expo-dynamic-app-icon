// Jest config for the JS API in src/ (the plugin has its own via expo-module-scripts).
const path = require("path");
const preset = require("expo-module-scripts/jest-preset-plugin");

/** @type {import('jest').Config} */
module.exports = {
  ...preset,
  rootDir: path.join(__dirname, ".."),
  roots: ["<rootDir>/src"],
  testRegex: "/src/__tests__/(errors|index|mock|web)-test\\.ts$",
  // Same snapshot layout as the React layer (jest.config.js), so its
  // per-platform snapshot files are not reported as obsolete here.
  snapshotResolver: "<rootDir>/scripts/jest/snapshotResolver.ios.js",
};
