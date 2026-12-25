const fs = require('node:fs'),
  path = require('node:path'),
  es = require('esbuild')
const test = process.argv[2] === 'verify',
  dir = test ? 'check' : 'app'
fs.mkdirSync(dir, { recursive: true })
if (test) fs.mkdirSync('qa/profile', { recursive: true })
const lib = path.dirname(require.resolve('@mediapipe/tasks-vision'))
for (const [src, name] of [
  ['assets', ''],
  [path.join(lib, 'wasm'), 'wasm'],
])
  fs.cpSync(src, path.join(dir, name), { recursive: true })
fs.mkdirSync(path.join(dir, 'models'), { recursive: true })
for (const model of ['pose.task', 'embed.tflite'])
  fs.copyFileSync(path.join('models', model), path.join(dir, 'models', model))
for (const file of ['LICENSE', 'NOTICE'])
  fs.copyFileSync(path.join(lib, file), path.join(dir, 'MediaPipe-' + file + '.txt'))
fs.copyFileSync('models.cjs', path.join(dir, 'Model-sources.txt'))
for (const file of ['main', 'panel', 'flood', 'bridge']) {
  const desktop = file !== 'panel'
  es.buildSync({
    entryPoints: ['src/' + file + '.ts'],
    outfile: path.join(dir, file + '.js'),
    bundle: true,
    format: desktop ? 'cjs' : 'iife',
    platform: desktop ? 'node' : 'browser',
    target: 'es2022',
    minify: !test,
    external: ['electron', './verify.cjs'],
    define: { __TEST__: String(test) },
  })
}
if (test) fs.copyFileSync('test/verify.cjs', path.join(dir, 'verify.cjs'))
const name = 'Hydrate or Drown'
const pkg = require('./package.json')
fs.writeFileSync(
  path.join(dir, 'package.json'),
  JSON.stringify({
    name: pkg.name,
    version: pkg.version,
    main: 'main.js',
    productName: name,
    author: 'nocheerleader',
    license: pkg.license,
    description: pkg.description,
  }),
)
if (process.argv[2] === 'package') {
  const { packager } = require('@electron/packager'),
    version = pkg.devDependencies.electron
  const out = path.resolve(process.argv[3] || 'release')
  if (fs.existsSync(path.join(out, name + '-win32-x64')))
    throw Error('Use a fresh directory, e.g. npm run package -- release-next')
  packager({
    dir: path.resolve(dir),
    name,
    platform: 'win32',
    arch: 'x64',
    out,
    icon: path.resolve('assets/icon.ico'),
    asar: true,
    prune: false,
    overwrite: false,
    electronVersion: version,
    download: { cacheRoot: process.env.ELECTRON_CACHE },
    win32metadata: { CompanyName: 'nocheerleader', FileDescription: name, ProductName: name },
  })
    .then((paths) => {
      for (const dest of paths) {
        for (const file of ['README.md', 'LICENSE', 'THIRD_PARTY.md'])
          fs.copyFileSync(
            file,
            path.join(dest, file === 'LICENSE' ? 'Hydrate-or-Drown-LICENSE.txt' : file),
          )
        for (const file of ['LICENSE', 'NOTICE'])
          fs.copyFileSync(path.join(lib, file), path.join(dest, 'MediaPipe-' + file + '.txt'))
        console.log(dest)
      }
    })
    .catch((e) => {
      console.error(e)
      process.exitCode = 1
    })
}
