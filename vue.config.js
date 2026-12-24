const path = require('path');

// Specs run outside Electron, so they get a stand-in for it.
const testWebpackConfig = {
  resolve: {
    alias: {
      electron$: path.resolve(__dirname, 'tests/unit/electronStub.js')
    }
  }
};

module.exports = {
  css: {
    loaderOptions: {
      css: {
        // options here will be passed to css-loader
      },
      less: {
        lessOptions: {
          javascriptEnabled: true
        }
      }
    }
  },
  configureWebpack: process.env.NODE_ENV === 'test' ? testWebpackConfig : {},
  pluginOptions: {
    electronBuilder: {
      nodeIntegration: false,
      preload: 'src/preload.js'
    }
  }
};
