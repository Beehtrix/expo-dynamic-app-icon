import { withIconAndroidImages, withIconAndroidManifest } from "./android";
import { ConfigPlugin } from "./configPlugins";
import { IconSet, resolveIcons, validateIcons } from "./icons";
import { withIconImages, withIconXcodeProject } from "./ios";
import { writeIconNameTypes } from "./types";

export type {
  AndroidAdaptiveIconConfig,
  IconSet,
  IconSetProps,
  IosIconSet,
} from "./icons";

const withDynamicIcon: ConfigPlugin<IconSet | void> = (config, props) => {
  const icons = resolveIcons(props);
  validateIcons(icons);

  writeIconNameTypes(Object.keys(icons));

  // iOS
  config = withIconXcodeProject(config, { icons });
  config = withIconImages(config, { icons });

  // Android
  config = withIconAndroidManifest(config, { icons });
  config = withIconAndroidImages(config, { icons });

  return config;
};

export default withDynamicIcon;
