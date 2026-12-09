// Jest config for the JS API in src/ (the plugin has its own via expo-module-scripts).
const path = require("path");
const preset = require("expo-module-scripts/jest-preset-plugin");

/** @type {import('jest').Config} */
module.exports = {
  ...preset,
  rootDir: path.join(__dirname, ".."),
  roots: ["<rootDir>/src"],
  testRegex: "/src/__tests__/(index|mock|web)-test\\.ts$",
};
