// Offline renderer. Emit a transparent RGBA sequence. No camera or desktop capture.
const { app, BrowserWindow } = require('electron'),
  fs = require('node:fs'),
  path = require('node:path')
const dir = path.resolve('frames'),
  final = process.argv.includes('--final')
fs.mkdirSync(dir, { recursive: true })
app.setPath('userData', dir)
app.commandLine.appendSwitch('disable-background-networking')
app.commandLine.appendSwitch('disable-background-timer-throttling')
app
  .whenReady()
  .then(async () => {
    const win = new BrowserWindow({
      show: false,
      width: 64,
      height: 64,
      webPreferences: { backgroundThrottling: false },
    })
    win.webContents.on('console-message', (e) => console.log(e.message.slice(0, 500)))
    await win.loadFile(path.join(__dirname, 'draw.html'))
    const run = (code) => win.webContents.executeJavaScript(code)
    const width = final ? 2580 : 1290,
      height = final ? 1080 : 540
    await run(
      'setup(' +
        width +
        ',' +
        height +
        ',' +
        JSON.stringify(fs.readFileSync(path.join(__dirname, 'surge.frag'), 'utf8')) +
        ')',
    )
    const ids = final
      ? Array.from({ length: 90 }, (_, i) => i)
      : [7, 17, 29, 38, 46, 54, 62, 68, 75, 84]
    for (const i of ids) {
      const s = await run('draw(' + i / 30 + ')')
      fs.writeFileSync(
        path.join(dir, (final ? 'f' : 'view') + i + '.png'),
        Buffer.from(s.split(',')[1], 'base64'),
      )
      if (!final || i % 15 === 0) console.log('wave', i)
    }
    win.destroy()
    app.quit()
  })
  .catch((e) => {
    console.error(e)
    app.exit(1)
  })
