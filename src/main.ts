import {
  app,
  BrowserWindow,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  powerMonitor,
  protocol,
  screen,
  session,
  Tray,
} from 'electron'
import { join, extname } from 'node:path'
import { readFileSync, writeFileSync, existsSync, unlinkSync } from 'node:fs'
import type { Calibration } from './detection'
declare const __TEST__: boolean
const qa = __TEST__
const base = 'tide://app/'
const local = (name: string) => join(__dirname, name)
if (qa) app.setPath('userData', join(process.cwd(), 'qa', 'profile'))
app.setAppUserModelId('io.github.nocheerleader.hydrateordrown')
for (const name of [
  'disable-background-networking',
  'disable-sync',
  'disable-component-update',
  'disable-breakpad',
])
  app.commandLine.appendSwitch(name)
if (qa)
  for (const name of [
    'mute-audio',
    'disable-renderer-backgrounding',
    'disable-background-timer-throttling',
    'disable-backgrounding-occluded-windows',
  ])
    app.commandLine.appendSwitch(name)
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'tide',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
])
let panel: BrowserWindow, overlay: BrowserWindow | undefined, tray: Tray | undefined
let state = 'off',
  tip = 'Camera off',
  generation = 0,
  pending = 0,
  playing = 0,
  locked = false,
  sleeping = false,
  allowVideo = false
let timer: ReturnType<typeof setTimeout> | undefined, release: ReturnType<typeof setTimeout> | undefined
const profile = () => join(app.getPath('userData'), 'bottle.json')
const soundFile = () => join(app.getPath('userData'), 'wave-sound.json')
let waveSound = true
function setWaveSound(enabled: boolean) {
  waveSound = enabled
  if (playing && overlay && !overlay.isDestroyed()) overlay.webContents.setAudioMuted(qa || !enabled)
  try {
    writeFileSync(soundFile(), JSON.stringify(enabled))
  } catch {
    /* Keep the choice for this session. */
  }
}
function validate(x: any): x is Calibration {
  return (
    x &&
    ['water', 'sips', 'mug'].every(
      (k) =>
        Array.isArray(x[k]) &&
        x[k].length === 3 &&
        x[k].every(
          (row: any) =>
            Array.isArray(row) &&
            row.length === 1088 &&
            row.every((v: any) => Number.isFinite(v) && Math.abs(v) <= 1),
        ),
    ) &&
    ['threshold', 'margin'].every((k) => x[k] > 0 && x[k] <= 1)
  )
}
function show() {
  if (panel?.isDestroyed() || qa) return
  if (panel.isMinimized()) panel.restore()
  panel.show()
  panel.focus()
}
function send(command: string) {
  if (panel && !panel.isDestroyed()) panel.webContents.send('command', command)
}
function clearWave() {
  pending = playing = 0
  clearTimeout(timer)
  if (overlay && !overlay.isDestroyed()) {
    overlay.webContents.setAudioMuted(true)
    overlay.hide()
    overlay.webContents.send('wave', 0)
    const previous = overlay
    clearTimeout(release)
    release = setTimeout(() => {
      if (previous === overlay && !playing && !pending) {
        overlay = undefined
        previous.destroy()
      }
    }, 6500)
  }
}
function failed() {
  clearWave()
  send('wave-error')
  show()
}
function position() {
  if (!overlay) return
  const bounds = screen.getPrimaryDisplay().bounds
  overlay.setBounds(bounds)
}
function play() {
  if (!pending || !overlay || overlay.isDestroyed() || locked || sleeping) return
  playing = pending
  pending = 0
  position()
  overlay.setIgnoreMouseEvents(true)
  overlay.webContents.setAudioMuted(qa || !waveSound)
  if (!qa) overlay.showInactive()
  overlay.webContents.send('wave', playing)
  clearTimeout(timer)
  timer = setTimeout(() => {
    if (playing) failed()
  }, 3900)
}
function flood() {
  if (pending || playing || locked || sleeping) return
  clearTimeout(release)
  pending = ++generation
  if (overlay && !overlay.isDestroyed()) {
    play()
    return
  }
  timer = setTimeout(failed, 6500)
  const bounds = screen.getPrimaryDisplay().bounds
  const window = new BrowserWindow({
    ...bounds,
    transparent: true,
    backgroundColor: '#00000000',
    frame: false,
    show: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    hasShadow: false,
    focusable: false,
    resizable: false,
    movable: false,
    fullscreenable: false,
    thickFrame: false,
    enableLargerThanScreen: true,
    webPreferences: {
      session: panel.webContents.session,
      preload: local('flood.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      backgroundThrottling: false,
      autoplayPolicy: 'no-user-gesture-required',
      devTools: false,
      offscreen: qa,
    },
  })
  overlay = window
  window.setMenu(null)
  window.setIgnoreMouseEvents(true)
  window.setAlwaysOnTop(true, 'screen-saver')
  if (!qa) window.setContentProtection(true)
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', (e) => e.preventDefault())
  window.webContents.on('render-process-gone', () => {
    if (overlay === window) {
      overlay = undefined
      window.destroy()
      failed()
    }
  })
  window.on('closed', () => {
    if (overlay === window) overlay = undefined
  })
  window.loadURL(base + 'wave.html').catch(() => {
    if (overlay === window) failed()
  })
}
function pause() {
  allowVideo = false
  clearWave()
  send('pause')
}
function manual() {
  clearWave()
  send('drink')
}
function menu() {
  if (!tray) return
  tray.setToolTip('Hydrate or Drown · ' + tip)
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: tip, enabled: false },
      { label: 'Open', click: show },
      { label: 'I drank', enabled: state === 'live' || state === 'paused', click: manual },
      {
        label: state === 'paused' ? 'Resume' : 'Pause',
        enabled: ['live', 'paused'].includes(state),
        click: () => (state === 'paused' ? send('resume') : pause()),
      },
      { label: 'Preview flood', click: flood },
      {
        label: 'Wave sound',
        type: 'checkbox',
        checked: waveSound,
        click: (item) => setWaveSound(item.checked),
      },
      { type: 'separator' },
      { label: 'Quit', click: () => app.quit() },
    ]),
  )
}
function power() {
  if (locked || sleeping) {
    allowVideo = false
    clearWave()
    send('suspend')
  } else send('wake')
}
async function start() {
  if (!qa) {
    try {
      waveSound = JSON.parse(readFileSync(soundFile(), 'utf8')) !== false
    } catch {
      /* First launch. */
    }
  }
  const s = session.fromPartition('flood-memory', { cache: false })
  s.webRequest.onBeforeRequest((d, cb) =>
    cb({ cancel: !d.url.startsWith(base) && !d.url.startsWith('blob:') && !d.url.startsWith('data:') }),
  )
  const types: Record<string, string> = {
    '.html': 'text/html; charset=UTF-8',
    '.css': 'text/css',
    '.js': 'text/javascript',
    '.png': 'image/png',
    '.webm': 'video/webm',
    '.wasm': 'application/wasm',
  }
  s.protocol.handle('tide', (req) => {
    const f = new URL(req.url).pathname.slice(1)
    if (
      !req.url.startsWith(base) ||
      !f.match(/^(?:(?:models|wasm)\/)?[\w-]+\.(?:css|html|js|webm|wasm|png|task|tflite)$/)
    )
      return new Response(null, { status: 403 })
    try {
      return new Response(readFileSync(local(f)), {
        headers: { 'Content-Type': types[extname(f)] || 'application/octet-stream' },
      })
    } catch {
      return new Response(null, { status: 404 })
    }
  })
  const safe = (wc: Electron.WebContents | null) =>
    !qa &&
    allowVideo &&
    !locked &&
    !sleeping &&
    wc === panel?.webContents &&
    wc?.getURL() === base + 'index.html'
  s.setPermissionCheckHandler((wc, p, o, d) =>
    Boolean(safe(wc) && p === 'media' && d.mediaType !== 'audio'),
  )
  s.setPermissionRequestHandler((wc, p, cb, d) =>
    cb(
      Boolean(
        safe(wc) &&
          p === 'media' &&
          'mediaTypes' in d &&
          d.mediaTypes?.length === 1 &&
          d.mediaTypes[0] === 'video',
      ),
    ),
  )
  ipcMain.handle('read', (e) => {
    if (e.sender !== panel.webContents) return null
    try {
      const x = JSON.parse(readFileSync(profile(), 'utf8'))
      return validate(x) ? x : null
    } catch {
      return null
    }
  })
  ipcMain.handle('store', (e, x) => {
    if (e.sender !== panel.webContents || !validate(x)) throw Error('Invalid bottle samples.')
    const { water, sips, mug, threshold, margin } = x
    writeFileSync(profile(), JSON.stringify({ water, sips, mug, threshold, margin }))
  })
  ipcMain.handle('erase', (e) => {
    if (e.sender === panel.webContents && existsSync(profile())) unlinkSync(profile())
  })
  ipcMain.on('state', (e, next, desc) => {
    if (e.sender !== panel.webContents) return
    if (next === state && tip === desc) return
    state = next
    tip = String(desc).slice(0, 100)
    if (['paused', 'off', 'error'].includes(state)) {
      allowVideo = false
      clearWave()
    }
    if (state === 'error') show()
    menu()
  })
  ipcMain.on('action', (e, a) => {
    if (e.sender !== panel.webContents) return
    switch (a) {
      case 'enable':
        allowVideo = !locked && !sleeping
        break
      case 'disable':
        allowVideo = false
        break
      case 'hide':
        if (!qa && tray) panel.hide()
        break
      case 'preview':
        flood()
        break
      case 'due':
        if (state === 'live') flood()
        break
      case 'dismiss':
        clearWave()
        break
    }
  })
  ipcMain.on('clip', (e, a, id) => {
    if (e.sender !== overlay?.webContents) return
    if (a === 'ready' && pending) play()
    else if (a === 'end' && id === playing) clearWave()
    else if (a === 'fail' && (id === playing || pending)) failed()
  })
  const icon = nativeImage.createFromPath(local('icon.png'))
  panel = new BrowserWindow({
    show: false,
    title: 'Hydrate or Drown',
    icon,
    width: 420,
    height: 552,
    useContentSize: true,
    resizable: false,
    maximizable: false,
    autoHideMenuBar: true,
    backgroundColor: '#061a27',
    webPreferences: {
      session: s,
      preload: local('bridge.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      backgroundThrottling: false,
      devTools: false,
    },
  })
  panel.setMenu(null)
  panel.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  panel.webContents.on('will-navigate', (e) => e.preventDefault())
  panel.webContents.on('render-process-gone', () => app.quit())
  panel.on('closed', () => app.quit())
  if (!qa) {
    tray = new Tray(icon.resize({ width: 24, height: 24 }))
    tray.on('click', show)
    menu()
    panel.on('minimize', () => {
      if (state === 'live' || state === 'paused') panel.hide()
    })
    globalShortcut.register('Control+Alt+D', manual)
    globalShortcut.register('Control+Alt+M', () => (state === 'paused' ? send('resume') : pause()))
    globalShortcut.register('Control+Alt+W', pause)
    powerMonitor.on('lock-screen', () => {
      locked = true
      power()
    })
    powerMonitor.on('unlock-screen', () => {
      locked = false
      power()
    })
    powerMonitor.on('suspend', () => {
      sleeping = true
      power()
    })
    powerMonitor.on('resume', () => {
      sleeping = false
      power()
    })
    screen.on('display-metrics-changed', clearWave)
    screen.on('display-removed', clearWave)
  } else panel.webContents.on('console-message', (e) => console.log(e.level, e.message.slice(0, 180)))
  await panel.loadURL(base + 'index.html')
  if (__TEST__) {
    const verify = require('./verify.cjs')
    await verify({
      panel,
      frame: () => overlay,
      status: () => ({ playing, pending, state, tip }),
      pause,
      manual,
      power: (v: boolean) => {
        locked = v
        power()
      },
    })
    app.quit()
  } else show()
}
if (!qa && !app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', show)
  app.on('will-quit', () => {
    globalShortcut.unregisterAll()
    tray?.destroy()
  })
  app
    .whenReady()
    .then(start)
    .catch((e) => {
      console.error(e)
      app.exit(1)
    })
}
