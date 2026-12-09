const path = require('path');
module.exports = function (api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
    plugins: [
      [
        'module-resolver',
        {
          extensions: ['.tsx', '.ts', '.js', '.json'],
          alias: {
            // Use the package source, so JS changes need no rebuild of build/
            '@howincodes/expo-dynamic-app-icon': path.join(__dirname, '..', 'src', 'index.ts'),
          },
        },
      ],
    ],
  };
};
