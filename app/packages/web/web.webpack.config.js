/* eslint-disable */
const path = require('path')
const webpack = require('webpack')
const MiniCssExtractPlugin = require('mini-css-extract-plugin')
const CircularDependencyPlugin = require('circular-dependency-plugin')
const CopyWebpackPlugin = require('copy-webpack-plugin')
const mergeWithEnvDefaults = require('./web.webpack-defaults')
const HtmlWebpackPlugin = require('html-webpack-plugin')
const clipperHtmlTemplate = require('./clipper.htmlTemplate')
const browserMetadata = require('./src/javascripts/Internationalization/Resources/browserMetadata.json')
const { entryFile, localizeServiceWorker, localizeWebShell, manifestFile } = require('./scripts/localizeWebShell.cjs')
require('dotenv').config()

module.exports = (env) => {
  mergeWithEnvDefaults(env)
  const staticDemo = env.staticDemo === 'true'
  const demoBase = '/standard-red-notes/demo/'
  const clipper = process.env.BUILD_TARGET === 'clipper'

  const copyPluginPatterns = [
    { from: 'src/favicon', to: 'favicon' },
    { from: 'src/fonts', to: 'assets/fonts' },
    // Excalidraw loads its fonts from window.EXCALIDRAW_ASSET_PATH ('/excalidraw/')
    // -> serve them locally so the drawing block works fully offline (no CDN).
    {
      // require.resolve('@excalidraw/excalidraw') -> .../dist/prod/index.js
      from: path.join(path.dirname(require.resolve('@excalidraw/excalidraw')), 'fonts'),
      to: 'excalidraw/fonts',
    },
    ...['404', '422', '500'].map((code) => ({
      from: `src/${code}.html`,
      transform: staticDemo
        ? (content) => content.toString().replace('src="/error-page.js"', `src="${demoBase}error-page.js"`)
        : undefined,
    })),
    ...(clipper ? ['en-US'] : Object.keys(browserMetadata)).map((locale) => ({
      from: staticDemo ? 'src/static-demo/index.html' : 'src/index.html',
      to: entryFile(locale),
      transform: clipper ? undefined : (content) => localizeWebShell(content, locale, staticDemo),
    })),
    { from: 'src/sandbox.html' },
    ...Object.entries(browserMetadata).map(([locale, copy]) => ({
      from: 'src/manifest.webmanifest',
      to: manifestFile(locale),
      transform(content) {
        const manifest = JSON.parse(content)
        return JSON.stringify({
          ...manifest,
          lang: locale,
          dir: locale === 'ar' ? 'rtl' : 'ltr',
          description: staticDemo
            ? copy.demoDescription.replace('{{appName}}', 'Standard Red Notes')
            : copy.description,
          ...(staticDemo && {
            id: demoBase,
            name: copy.demoName.replace('{{appName}}', manifest.name),
            short_name: copy.demoName.replace('{{appName}}', manifest.short_name),
            start_url: demoBase,
            scope: demoBase,
          }),
        })
      },
    })),
    {
      // App-shell service worker, served from the server root (scope `/`).
      // Inline the offline sandbox copy and the version that names the cache.
      from: staticDemo ? 'src/static-demo/service-worker.js' : 'src/service-worker.js',
      to: 'service-worker.js',
      transform(content) {
        const version = require('./package.json').version
        // Standard Red Notes: append a per-build fingerprint so the SW cache
        // name changes on EVERY build. Keying solely on package.json version
        // (which rarely changes) meant successive rebuilds reused the same
        // CACHE_NAME, so the activate-handler purge never ran and the browser
        // served a STALE app.js cache-first indefinitely — bug fixes never
        // reached users. Precedence, all automatic — nothing here is ever a
        // hand-bumped constant, because a forgotten bump silently reintroduces
        // the stale-shell bug:
        //   1. SW_BUILD_ID          — explicit override for a reproducible build
        //   2. SRN_DEPLOY_REVISION  — the commit already stamped into the image
        //      and into /.well-known/srn-deployment.json, so the shell cache and
        //      the deployment marker name the same release instead of inventing
        //      a second identity. Passed as a --build-arg (see app/Dockerfile);
        //      it must be exported into this stage's env to take effect here.
        //   3. build time           — always unique, so a plain local/CI build
        //      still rotates the cache name.
        const buildId = process.env.SW_BUILD_ID || process.env.SRN_DEPLOY_REVISION || String(Date.now())
        return localizeServiceWorker(content.toString().replace(/__SW_VERSION__/g, `${version}-${buildId}`))
      },
    },
    { from: 'src/robots.txt' },
    { from: 'src/.well-known', to: '.well-known' },
  ]

  if (!clipper) {
    copyPluginPatterns.push({ from: 'src/components', to: 'components' })
  }
  if (staticDemo) {
    copyPluginPatterns.push({ from: 'src/static-demo/bootstrap.js', to: 'demo-bootstrap.js' })
  }

  return {
    // Standard Red Notes: persistent on-disk build cache, for a developer's own
    // repeated builds of one working tree. Subsequent builds only recompile
    // changed modules. Invalidated automatically when this config changes.
    //
    // The IMAGE builds do not persist it. Both Dockerfiles used to mount this
    // directory as a BuildKit cache shared by every build on the daemon, and an
    // image built that way shipped a sync worker older than its own sources —
    // see app/Dockerfile. An image is built cold; so is the LXC release, which
    // builds in a fresh export every time.
    cache: {
      type: 'filesystem',
      ...(staticDemo ? { name: 'web-pages-demo' } : {}),
      // Pinned to the workspace-root node_modules/.cache. Without an explicit
      // path webpack resolves the nearest node_modules from the compiler context,
      // which may land in packages/web/node_modules. __dirname is
      // .../app/packages/web, so ../../node_modules is the hoisted app root.
      cacheDirectory: path.resolve(__dirname, '../../node_modules/.cache/webpack'),
      buildDependencies: {
        config: [__filename, path.resolve(__dirname, 'src/service-worker-sandbox.js')],
      },
    },
    entry: {
      main: './src/javascripts/index.ts',
      'error-page': {
        import: './src/javascripts/Internationalization/errorPage.ts',
        filename: './error-page.js',
      },
    },
    // The SN web app is intentionally large and already code-splits its heavy
    // editors (Excalidraw/Mermaid/etc.), so the 244 KiB asset-size recommendation
    // is noise here.
    performance: { hints: false },
    output: {
      ...(staticDemo ? { path: path.resolve(__dirname, 'dist-demo'), publicPath: demoBase, clean: true } : {}),
      filename: clipper ? './[name].bundle.js' : './app.js',
      // Lazy chunks carry a hash of their own content, so a chunk's URL changes
      // whenever its bytes do. With the default (`[id].app.js`) a redeploy kept
      // the names and swapped the contents, and a tab still running the previous
      // app.js could load the NEW build's chunk under the old name and fail deep
      // in webpack ("e[r] is undefined"). Now that tab asks for a file the new
      // build does not have, nginx answers 404, and the app shows its "older
      // version - reload" notice (Utils/StaleBuildNotice.ts). The hash length is
      // pinned because the nginx configs mark exactly `<id>.<20 hex>.app.js` /
      // `.app.css` immutable; the entry `app.js` keeps its name (index.html
      // loads it literally) and is revalidated instead.
      ...(clipper ? {} : { chunkFilename: './[id].[contenthash:20].app.js' }),
      // Evaluate dependency import.meta.url references against the browser at
      // runtime. Webpack's default folds them to file:/// paths on the build
      // machine, leaking host paths and triggering Firefox local-file loads.
      importMetaName: "({ url: typeof document === 'undefined' ? globalThis.location.href : document.baseURI })",
    },
    optimization: clipper
      ? {
          splitChunks: {
            chunks: (chunk) => chunk.name !== 'error-page',
          },
        }
      : // Standard Red Notes: the main web build's index.html loads a single
        // `<script src="./app.js">` (no HtmlWebpackPlugin to inject extra
        // tags), so we must NOT split SYNCHRONOUS entry code into separate
        // chunks — those would never be loaded and the app would break. We
        // deliberately leave optimization empty here: webpack already emits a
        // separate async chunk for every dynamic import() (the lazy editors,
        // Excalidraw, mermaid, katex, PDF viewer, etc.) without any
        // splitChunks config, and those are fetched on demand by the runtime
        // embedded in app.js. Enabling `splitChunks: { chunks: 'all' }` here
        // would require also injecting the resulting initial chunks into the
        // HTML, which is out of scope for a conservative startup tune-up.
        {},
    plugins: [
      new CircularDependencyPlugin({
        // exclude detection of files based on a RegExp
        exclude: /a\.js|node_modules/,
        // include specific files based on a RegExp
        include: /app\/assets\/javascripts/,
        // add errors to webpack instead of warnings
        failOnError: true,
        // allow import cycles that include an asyncronous import,
        // e.g. via import(/* webpackMode: "weak" */ './file.js')
        allowAsyncCycles: false,
        // set the current working directory for displaying module paths
        cwd: process.cwd(),
      }),
      new webpack.DefinePlugin({
        'process.env.SRN_DEMO_MODE': JSON.stringify(staticDemo ? 'true' : 'false'),
        'process.env.SRN_DEMO_BASE_PATH': JSON.stringify(staticDemo ? demoBase : '/'),
        __WEB_VERSION__: JSON.stringify(require('./package.json').version),
        // The commit this bundle is built from, so a running tab can say which
        // build IT is — the deployment marker only says what the server serves
        // now. The same SRN_DEPLOY_REVISION the image stamps that marker from
        // (and the service worker's cache name above is keyed on), admitted by
        // SHAPE here: anything that is not exactly forty lowercase hexadecimal
        // characters compiles in as the empty string, which the client reads as
        // "built without a revision" and never as a match. See
        // src/javascripts/Constants/BuildRevision.ts.
        __SRN_BUILD_REVISION__: JSON.stringify(
          /^[0-9a-f]{40}$/.test(process.env.SRN_DEPLOY_REVISION || '') ? process.env.SRN_DEPLOY_REVISION : '',
        ),
      }),
      // libsodium's dual Node/browser CJS file contains a guarded
      // require('node:fs'). Normalize the scheme so resolve.fallback can replace
      // it with the existing empty browser fs module.
      new webpack.NormalModuleReplacementPlugin(/^node:fs$/, (resource) => {
        resource.request = 'fs'
      }),
      new MiniCssExtractPlugin({
        // Options similar to the same options in webpackOptions.output
        filename: './app.css',
        // Lazy stylesheets are content-hashed for the same reason as the lazy
        // scripts (see output.chunkFilename).
        chunkFilename: './[id].[contenthash:20].app.css',
        ignoreOrder: true, // Enable to remove warnings about conflicting order
      }),
      new CopyWebpackPlugin({
        patterns: copyPluginPatterns,
      }),
    ].concat(
      clipper
        ? [
            new HtmlWebpackPlugin({
              filename: 'popup.html',
              inject: false,
              chunks: ['main'],
              templateContent: clipperHtmlTemplate,
            }),
          ]
        : [],
    ),
    resolve: {
      extensions: ['.ts', '.tsx', '.js', '.mjs'],
      fallback: {
        crypto: false,
        path: false,
        url: false,
        fs: false,
      },
      alias: {
        '@': path.resolve(__dirname, 'src/javascripts'),
        '@Controllers': path.resolve(__dirname, 'src/javascripts/controllers'),
        '@Services': path.resolve(__dirname, 'src/javascripts/services'),
        // Force the browser-safe CommonJS distributions. The ESM distributions
        // materialize `import.meta.url` as a file:/// build-machine path, which
        // leaks into app.js and makes Firefox attempt to load a local file URL.
        'libsodium-wrappers-sumo$': path.resolve(
          __dirname,
          '../../node_modules/libsodium-wrappers-sumo/dist/modules-sumo/libsodium-wrappers.js',
        ),
        'libsodium-sumo$': path.resolve(
          __dirname,
          '../../node_modules/libsodium-sumo/dist/modules-sumo/libsodium-sumo.js',
        ),
        // Excalidraw's prod bundle does `require('roughjs/bin/...')`; point all
        // roughjs subpath imports at the copy that actually ships the bin/ dir.
        roughjs: path.dirname(require.resolve('roughjs/package.json')),
      },
    },
    module: {
      parser: {
        javascript: {
          importMeta: false,
          url: 'relative',
        },
      },
      rules: [
        {
          // The upstream development bundle uses extensionless roughjs imports.
          test: /@excalidraw[\\/]excalidraw[\\/]dist[\\/].*\.js$/,
          resolve: { fullySpecified: false },
        },
        {
          test: /@excalidraw[\\/]excalidraw[\\/]dist[\\/](?:dev|prod)[\\/]index\.js$/,
          use: path.resolve(__dirname, 'scripts/ExcalidrawLocaleLoader.cjs'),
        },
        {
          test: /libsodium-sumo[\\/]dist[\\/]modules-sumo[\\/]libsodium-sumo\.js$/,
          use: path.resolve(__dirname, 'scripts/LibsodiumWasmLoader.cjs'),
        },
        {
          test: /\.sharedworker\.tsx?$/,
          use: [
            { loader: require.resolve('./shared-worker-url-loader.cjs') },
            {
              loader: 'worker-loader',
              options: { filename: '[contenthash].sharedworker.js', chunkFilename: '[contenthash].sharedworker.js' },
            },
          ],
        },
        {
          // React PDF and its bundled dependencies resolve assets against the
          // worker script URL. Give the PDF worker an HTTP base URL.
          test: /PDFWorker\.worker\.tsx$/,
          loader: 'worker-loader',
          options: {
            filename: '[contenthash].worker.js',
            chunkFilename: '[contenthash].worker.js',
          },
        },
        {
          test: /\.worker\.tsx?$/,
          exclude: /PDFWorker\.worker\.tsx$/,
          loader: 'worker-loader',
          options: {
            inline: 'fallback',
            // Content-hash the emitted (fallback) worker file. The default
            // `[name].worker.js` resolves `[name]` to the single `app` entry, so
            // every worker would emit `app.worker.js`; when one worker module is
            // pulled into more than one chunk webpack emits it twice with
            // differing content → "Multiple assets emit ... app.worker.js".
            // A content hash makes each emission's filename unique (identical
            // content dedupes, different content gets a distinct name). The hashed
            // name is also immutable, so the service worker can cache it safely.
            filename: '[contenthash].worker.js',
            chunkFilename: '[contenthash].worker.js',
          },
        },
        {
          // PDF.js worker is shipped as a prebuilt .mjs. Emit it as a resource so
          // it's bundled locally and served from our own origin (fully offline,
          // no CDN). The viewer points GlobalWorkerOptions.workerSrc at this URL.
          test: /pdf\.worker(\.min)?\.mjs$/,
          type: 'asset/resource',
          generator: {
            filename: 'assets/pdf/[name][ext]',
          },
        },
        {
          test: /\.(csl|xml)$/,
          include: /References[\\/]csl[\\/]/,
          type: 'asset/source',
        },
        {
          // PDF.js main library is a prebuilt ES module; let webpack consume it as
          // a normal module without running it through babel/ts-loader.
          test: /pdfjs-dist[\\/].*\.mjs$/,
          resolve: {
            fullySpecified: false,
          },
        },
        {
          // Font files referenced via url() from imported stylesheets (e.g. the
          // KaTeX math fonts in katex/dist/katex.min.css). Emitting them as
          // resources keeps math rendering fully offline (no CDN/remote fonts).
          test: /\.(woff2?|ttf|eot)$/,
          type: 'asset/resource',
          generator: {
            filename: 'assets/fonts/[name][ext]',
          },
        },
        {
          test: /\.(js|tsx?)$/,
          /**
           * Exclude all node_modules, except for those we need to run through our babel rules because
           * they may contain class properties and other ES6+ syntax.
           */
          exclude:
            /node_modules[\\/](?!(@standardnotes[\\/]common|@standardnotes[\\/]domain-core|webextension-polyfill|yoga-layout))/,
          use: [
            {
              // Standard Red Notes: one fast esbuild pass replaces the old
              // babel + ts-loader chain. `target` tracks the project
              // browserslist; the Safari floor is 12 (not 11) because esbuild
              // cannot down-level ES2018 object-rest destructuring — which the
              // workspace packages use heavily — to Safari 11.0/ES2017 (babel's
              // preset-env could). Safari 11.1+ supports it natively, so only
              // the 2017 Safari 11.0 is dropped. `jsx: 'automatic'` matches
              // tsconfig's `react-jsx` runtime. esbuild does not type-check —
              // neither did ts-loader (transpileOnly) — so `yarn tsc` stays the
              // type gate.
              loader: 'esbuild-loader',
              options: {
                target: ['chrome80', 'edge88', 'firefox78', 'safari12'],
                jsx: 'automatic',
                // Pin an empty raw tsconfig so esbuild does NOT auto-read each
                // file's nearest tsconfig `target` (several workspace packages
                // extend a base that compiles to es6). Only the `target` above
                // applies; webpack still resolves path aliases.
                tsconfigRaw: {},
                // All four targets above natively support destructuring, but
                // esbuild still tries (and fails) to down-level certain array
                // destructuring forms used in the workspace packages. Mark it
                // supported so esbuild emits it as-is instead of erroring.
                supported: { destructuring: true },
              },
            },
          ],
        },
        {
          // Pure CSS files (e.g. the Tailwind 4 entry) — postcss processes
          // them with @tailwindcss/postcss.
          test: /\.css$/,
          use: [
            {
              loader: MiniCssExtractPlugin.loader,
              options: { publicPath: staticDemo ? demoBase : '../' },
            },
            // Extraction executes this module in Node. CommonJS asset imports
            // avoid evaluating our browser-only import.meta.url replacement.
            { loader: 'css-loader', options: { esModule: false } },
            'postcss-loader',
          ],
        },
        {
          // SCSS files go through sass-loader. We skip postcss here so the
          // @tailwindcss/postcss plugin doesn't try to interpret scss `@layer`
          // blocks. Tailwind theme references inside scss are pulled in via
          // `@reference 'tailwindcss';` (handled by the sass build).
          test: /\.scss$/,
          use: [
            {
              loader: MiniCssExtractPlugin.loader,
              options: { publicPath: staticDemo ? demoBase : '../' },
            },
            { loader: 'css-loader', options: { esModule: false } },
            {
              loader: 'sass-loader',
              // Use the modern Dart Sass API and silence deprecation notices for
              // syntax the pinned Sass (^1.100) still supports — @import and the
              // legacy globals are slated for removal in Dart Sass 2.0/3.0, but
              // migrating the app's 21-deep @import graph to @use is out of scope
              // for a build-warning cleanup.
              options: {
                api: 'modern',
                sassOptions: {
                  // In compressed mode Dart Sass represents the UTF-8 charset
                  // marker as a BOM. Because MiniCssExtractPlugin concatenates
                  // the Sass chunk after the Tailwind chunk, that BOM lands in
                  // the middle of app.css and becomes part of the following
                  // :root selector. The browser then cannot apply the built-in
                  // Standard Red variables. app.css is served as UTF-8, so no
                  // in-band charset marker is needed.
                  charset: false,
                  quietDeps: true,
                  silenceDeprecations: ['import', 'legacy-js-api'],
                },
              },
            },
          ],
        },
      ],
    },
  }
}
