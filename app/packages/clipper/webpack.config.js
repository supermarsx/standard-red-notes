const CopyPlugin = require('copy-webpack-plugin')
const package = require('./package.json')

module.exports = (env, argv) => {
  const isProd = !argv.watch

  return {
    entry: {
      background: './src/background/background.ts',
      content: './src/content/content.ts',
    },
    output: {
      filename: '[name].js',
    },
    plugins: [
      new CopyPlugin({
        patterns: [
          {
            from: '../web/dist',
            to: './',
            globOptions: {
              // The extension build emits its own maps. Do not copy upstream
              // CSS maps that can collide with Webpack's emitted filenames.
              ignore: isProd ? ['**/*.map'] : [],
            },
          },
          {
            from: `./src/manifest.v${process.env.MANIFEST_VERSION || 2}.json`,
            to: './manifest.json',
            transform: (content) => {
              const manifest = JSON.parse(content.toString())
              manifest.version = package.version
              if (process.env.EXT_TARGET === 'chromium') {
                delete manifest.browser_specific_settings
                if (manifest.browser_action) {
                  delete manifest.browser_action.theme_icons
                }
              }
              return JSON.stringify(manifest, null, 2)
            },
          },
          {
            from: './src/popup',
            to: './',
          },
          {
            from: './src/_locales',
            to: './_locales',
          },
          {
            from: './images',
            to: './images',
          },
        ],
      }),
    ],
    resolve: {
      extensions: ['.ts', '.js'],
    },
    module: {
      rules: [
        {
          test: /\.(js|ts)$/,
          exclude: /node_modules/,
          use: [
            'babel-loader',
            {
              loader: 'ts-loader',
              options: {
                transpileOnly: true,
              },
            },
          ],
        },
      ],
    },
  }
}
