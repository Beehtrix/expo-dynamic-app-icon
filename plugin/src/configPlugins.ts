import type * as ConfigPluginsModule from "expo/config-plugins";

/**
 * Load the config plugins API from `expo/config-plugins` (the entry point Expo
 * documents for library plugins, always present when `expo` is installed). Fall
 * back to `@expo/config-plugins` for unusual setups where `expo` itself cannot
 * be resolved from this package.
 */
function loadConfigPlugins(): typeof ConfigPluginsModule {
  try {
    return require("expo/config-plugins");
  } catch {
    return require("@expo/config-plugins");
  }
}

const configPlugins = loadConfigPlugins();

export const {
  AndroidConfig,
  IOSConfig,
  WarningAggregator,
  withAndroidManifest,
  withDangerousMod,
  withInfoPlist,
  withPodfileProperties,
  withXcodeProject,
} = configPlugins;

export type {
  ConfigPlugin,
  ExportedConfigWithProps,
} from "expo/config-plugins";
