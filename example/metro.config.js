// Learn more https://docs.expo.io/guides/customizing-metro
const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const config = getDefaultConfig(__dirname);

// The library's own devDependencies (../node_modules) include other versions of
// react, react-native and expo. Babel aliases the package to ../src, so block
// those copies: a second expo-modules-core would hide the native module.
const escape = (p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const parentModules = escape(path.resolve(__dirname, '..', 'node_modules'));
config.resolver.blockList = [
  ...Array.from(config.resolver.blockList ?? []),
  new RegExp(`^${parentModules}/(react|react-native|react-dom|expo|expo-modules-core|@expo|@react-native)/.*`),
];

config.resolver.nodeModulesPaths = [
  path.resolve(__dirname, './node_modules'),
  path.resolve(__dirname, '../node_modules'),
];

config.watchFolders = [path.resolve(__dirname, '..')];

config.transformer.getTransformOptions = async () => ({
  transform: {
    experimentalImportSupport: false,
    inlineRequires: true,
  },
});

module.exports = config;