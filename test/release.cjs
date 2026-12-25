// Node only. Verify the archive and run its controller against in-memory test doubles.
const path = require('node:path'),
  fs = require('node:fs'),
  assert = require('node:assert/strict')
const { EventEmitter } = require('node:events'),
  vm = require('node:vm'),
  asar = require('@electron/asar')
const root = path.resolve(
  process.argv[2] || 'release',
  'Hydrate or Drown-win32-x64',
  'resources',
  'app.asar',
)
for (const rel of fs.readdirSync('app', { recursive: true })) {
  const file = path.join('app', rel)
  if (rel === 'package.json')
    assert.deepEqual(JSON.parse(fs.readFileSync(file)), JSON.parse(asar.extractFile(root, rel)))
  else if (fs.statSync(file).isFile())
    assert(fs.readFileSync(file).equals(asar.extractFile(root, rel)), rel)
}
assert(!asar.listPackage(root).some((k) => k.includes('verify.cjs')))
assert(!/<video[^>]*\bmuted\b/i.test(asar.extractFile(root, 'wave.html').toString()))
assert(asar.extractFile(root, 'flood.webm').includes(Buffer.from('A_OPUS')))
console.log('Release archive matches local build, no test driver included')
const events = (opts) => Object.assign(new EventEmitter(), opts)
const noop = () => {},
  windows = [],
  shortcuts = {},
  bounds = { x: 0, y: 0, width: 3440, height: 1440 }
const session = {
  protocol: { handle: noop },
  webRequest: {
    onBeforeRequest(h) {
      this.check = h
    },
  },
  setPermissionRequestHandler(h) {
    this.perm = h
  },
  setPermissionCheckHandler: noop,
}
const ipcMain = events({ handle: noop })
let trayItems = []
const preferences = new Map()
const settings = {
  readFileSync: (key) => preferences.get(key),
  writeFileSync: (key, value) => preferences.set(key, value),
}
const mock = {
  app: events({
    getPath: () => '/test',
    commandLine: { appendSwitch: noop },
    whenReady: async () => {},
    requestSingleInstanceLock: () => true,
    setAppUserModelId: noop,
    exit: () => {
      throw Error('app exit')
    },
    quit: noop,
  }),
  session: { fromPartition: () => session },
  protocol: { registerSchemesAsPrivileged: noop },
  ipcMain,
  powerMonitor: events(),
  screen: events({ getPrimaryDisplay: () => ({ bounds }) }),
  Menu: { buildFromTemplate: (x) => x },
  globalShortcut: { register: (k, fn) => (shortcuts[k] = fn), unregisterAll: noop },
  nativeImage: { createFromPath: () => ({ resize: noop }) },
  Tray: class extends EventEmitter {
    setToolTip() {}
    setContextMenu(items) {
      trayItems = items
    }
    destroy() {}
  },
  BrowserWindow: class extends EventEmitter {
    constructor(options) {
      super()
      windows.push(this)
      this.options = options
      this.webContents = events({
        getURL: () => this.url,
        session,
        setAudioMuted: (v) => (this.muted = v),
        setWindowOpenHandler: noop,
        send: (...a) => (this.last = a),
      })
    }
    setMenu() {}
    isDestroyed() {
      return false
    }
    isMinimized() {
      return false
    }
    show() {
      this.shown = true
    }
    focus() {}
    hide() {
      this.shown = false
    }
    showInactive() {
      this.shown = true
    }
    async loadURL(url) {
      this.url = url
    }
    setIgnoreMouseEvents(v) {
      this.ignore = v
    }
    setAlwaysOnTop(v) {
      this.top = v
    }
    setContentProtection(v) {
      this.protected = v
    }
    setBounds(b) {
      this.bounds = b
    }
  },
}
vm.runInNewContext(asar.extractFile(root, 'main.js').toString(), {
  __dirname: 'app',
  require: (name) => (name === 'electron' ? mock : name === 'node:fs' ? settings : require(name)),
  console,
  clearTimeout: noop,
  setTimeout: () => 1,
})
setImmediate(() => {
  const [panel] = windows
  assert.equal(panel.url, 'tide://app/index.html')
  const evt = { sender: panel.webContents }
  const permission = (type) => {
    let allowed
    session.perm(evt.sender, 'media', (x) => (allowed = x), { mediaTypes: [type] })
    return allowed
  }
  const action = (a) => ipcMain.emit('action', evt, a)
  for (const [url, cancel] of [
    ['https://example.com', true],
    ['file:///unknown', true],
    ['tide://app/index.html', false],
    ['blob:tide://app/clip', false],
  ]) {
    let blocked
    session.webRequest.check({ url }, (result) => (blocked = result.cancel))
    assert.equal(blocked, cancel)
  }
  assert.equal(permission('video'), false)
  action('preview')
  const w = windows[1],
    clip = (name, id) => ipcMain.emit('clip', { sender: w.webContents }, name, id)
  clip('ready')
  assert(w.shown && w.ignore && w.top && w.protected)
  assert(w.options.transparent && !w.options.focusable)
  assert.equal(w.options.webPreferences.autoplayPolicy, 'no-user-gesture-required')
  const sound = () => trayItems.find((item) => item.label === 'Wave sound')
  assert.equal(sound().checked, true)
  assert.equal(w.muted, false)
  sound().click({ checked: false })
  assert.equal(w.muted, true)
  assert.equal(preferences.get(path.join('/test', 'wave-sound.json')), 'false')
  assert.equal(w.bounds, bounds)
  assert.equal(permission('video'), false)
  clip('end', 1)
  assert(!w.shown)
  action('enable')
  assert.equal(permission('audio'), false)
  assert.equal(permission('video'), true)
  ipcMain.emit('state', evt, 'live', 'On')
  action('due')
  assert(w.shown)
  assert.equal(sound().checked, false)
  assert.equal(w.muted, true)
  sound().click({ checked: true })
  assert.equal(w.muted, false)
  shortcuts['Control+Alt+D']()
  assert(!w.shown && w.muted)
  assert.equal(panel.last[1], 'drink')
  action('due')
  assert.equal(w.muted, false)
  shortcuts['Control+Alt+W']()
  assert(!w.shown && w.muted)
  assert(!permission('video'))
  assert.deepEqual(w.last, ['wave', 0])
  console.log(
    'PASS. Packaged controller, simulated tray, wave audio, video access, main display, dismissal and shortcuts.',
  )
})
