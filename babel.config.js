// Used by Jest for the React layer tests (src/__tests__). Takes Expo's own
// babel-preset-expo (the one matching the installed react-native) rather than
// the older copy under expo-module-scripts, which cannot parse its Flow syntax.
module.exports = function (api) {
  api.cache(true);
  const preset = require.resolve("babel-preset-expo", {
    paths: [require.resolve("expo/package.json")],
  });
  return { presets: [preset] };
};
