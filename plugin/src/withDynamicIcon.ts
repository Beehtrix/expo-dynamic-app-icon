import { withIconAndroidImages, withIconAndroidManifest } from "./android";
import { ConfigPlugin } from "./configPlugins";
import {
  PluginProps,
  resolveOptions,
  validateFollowSystemTheme,
  validateIcons,
  validateRetiredIcons,
} from "./icons";
import {
  withAllowSilent,
  withIconImages,
  withIconInfoPlist,
  withIconXcodeProject,
} from "./ios";
import { withIconPreviews } from "./previews";
import { writeIconNameTypes } from "./types";

export type {
  AndroidAdaptiveIconConfig,
  DynamicAppIconOptions,
  IconSet,
  IconSetProps,
  IosIconSet,
  PluginProps,
  PreviewsOption,
  ThemeIconsOption,
} from "./icons";

const withDynamicIcon: ConfigPlugin<PluginProps | void> = (config, props) => {
  const options = resolveOptions(props);
  const { icons } = options;
  validateIcons(icons);
  validateRetiredIcons(options.retiredIcons, icons);
  validateFollowSystemTheme(options.followSystemTheme, icons);

  const projectRoot: string =
    (config as any)._internal?.projectRoot ?? process.cwd();
  writeIconNameTypes(Object.keys(icons), projectRoot, options.typesFile);

  // iOS
  config = withIconXcodeProject(config, { icons });
  config = withIconImages(config, { icons });
  config = withIconInfoPlist(config, { icons });
  config = withAllowSilent(config, { allowSilent: options.allowSilent });

  // Android
  config = withIconAndroidManifest(config, {
    icons,
    retiredIcons: options.retiredIcons,
    moveShortcuts: options.moveShortcuts,
    followSystemTheme: options.followSystemTheme,
  });
  config = withIconAndroidImages(config, { icons });

  // Picker previews (both platforms, written into the project)
  if (options.previews) {
    config = withIconPreviews(config, { icons, ...options.previews });
  }

  return config;
};

export default withDynamicIcon;
