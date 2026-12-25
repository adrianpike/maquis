const path = require('path');
const { validateSchema } = require('webpack');
const WorkboxPlugin = require('workbox-webpack-plugin');
const CopyPlugin = require('copy-webpack-plugin');

// webmodem's receiver runs in an AudioWorklet, which loads its own ES modules at runtime.
// Webpack emits the worklet as an unbundled asset, so ship webmodem's source tree next to
// it, in the same layout, for the worklet's relative imports to resolve.
const WEBMODEM_SRC = path.dirname(require.resolve('webmodem'));


module.exports = {
  entry: './src/index.js',
  plugins: [
    /*new WorkboxPlugin.GenerateSW({
      // these options encourage the ServiceWorkers to get in there fast
      // and not allow any straggling "old" SWs to hang around
      clientsClaim: true,
      skipWaiting: true,
      maximumFileSizeToCacheInBytes: 1e+7
    }),*/
    new CopyPlugin({
      patterns: [
        "src/index.html",
        {
          from: path.join(WEBMODEM_SRC, 'core'),
          to: 'webmodem/core',
        },
      ],
      options: {
        concurrency: 100,
      },
    }),
  ],
  module: {
    rules: [
      {
        test: /receiverWorklet\.js$/,
        type: 'asset/resource',
        generator: { filename: 'webmodem/browser/[name][ext]' }
      },
      {
        test: /\.m?js$/,
        exclude: /(node_modules|bower_components)/,
        use: {
          loader: 'babel-loader',
          options: {
            presets: ['@babel/preset-env'],
            plugins: [
              ["@babel/plugin-transform-react-jsx", { "pragma":"h" }],
            ]
          }
        }
      },
      {
        test: /\.css$/,
        use: [{ loader: 'style-loader' }, { loader: 'css-loader' }]
      }
    ]
  },
  output: {
    filename: 'main.js',
    path: path.resolve(__dirname, 'build'),
  },
  mode: 'development',
  devServer: {
    hot: false,
    liveReload: false,
    static: {
      directory: path.join(__dirname, 'build')
    },
    compress: true,
    host: '0.0.0.0', // wsl2, man
    port: 4200,
    allowedHosts: "all",

  },
  watchOptions: {
    poll: 1000 // Check for changes every second
  },
  "resolve": {
    "alias": {
      "react": "preact/compat",
      "react-dom/test-utils": "preact/test-utils",
      "react-dom": "preact/compat",     // Must be below test-utils
      "react/jsx-runtime": "preact/jsx-runtime"
    },
  }
};
