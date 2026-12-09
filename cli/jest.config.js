// Tests live in src/tests/*-test.ts (not __tests__) so the package's root Jest
// setup does not pick them up; run them with `npm run test:cli`.
const preset = require('expo-module-scripts/jest-preset-cli');

/** @type {import('jest').Config} */
module.exports = {
  ...preset,
  testRegex: '/src/tests/[^/]+-test\\.ts$',
};
