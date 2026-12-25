const { screen } = require('electron')
const fs = require('fs'),
  assert = require('node:assert/strict')
module.exports = async ({ panel, frame, status, pause, manual, power }) => {
  const wait = (n) => new Promise((r) => setTimeout(r, n))
  const go = (js) => panel.webContents.executeJavaScript(js, true)
  const snap = async (win, name) => {
    const img = await win.webContents.capturePage()
    fs.writeFileSync('qa/' + name + '.png', img.toPNG())
    return img.getSize()
  }
  const until = async (cb, t = 6000) => {
    const end = Date.now() + t
    while (!cb()) {
      if (Date.now() > end) throw Error('Timeout ' + cb + ' ' + JSON.stringify(status()))
      await wait(33)
    }
  }
  await wait(400)
  await snap(panel, 'start')
  console.log('initial', status())
  assert.equal(status().state, 'off')
  await go("document.querySelector('#preview').click()")
  await until(() => status().playing)
  const win = frame()
  console.log('bounds', win.getBounds(), 'focusable', win.isFocusable(), 'top', win.isAlwaysOnTop())
  assert.equal(win.isFocusable(), false)
  assert.equal(win.isAlwaysOnTop(), true)
  const info = () =>
    win.webContents.executeJavaScript(
      '[clip.currentTime,clip.paused,clip.videoWidth,clip.videoHeight,clip.error?.message || null]',
    )
  await win.webContents.executeJavaScript(
    "window.didEnd=false;clip.addEventListener('ended',()=>window.didEnd=true);void 0",
  )
  await wait(1120)
  console.log('video', await info())
  const shot = snap(win, 'rising')
  await wait(1200)
  console.log('video', await info())
  const peak = snap(win, 'impact')
  await until(() => !status().playing)
  assert(!win.isVisible())
  console.log('after wave', status(), await info())
  await Promise.all([shot, peak])
  assert.equal(await win.webContents.executeJavaScript('window.didEnd'), true)
  assert((await info())[0] === 0)
  assert.equal(await go('document.querySelector("#error").hidden'), true)
  // Synthetic image through both models. Real permission handlers are disabled throughout.
  console.log(
    'models',
    await go(
      `(async()=>{const {eyes}=lab;await eyes.models();const r=eyes.pose.detect(eyes.canvas);const count=r.landmarks.length;r.close();return [count,eyes.vector(320,180,200).length]})()`,
    ),
  )
  await go('lab.open()')
  assert.equal(status().state, 'error')
  console.log('denial handled', status())
  // Stub device and vectors to exercise real controller, persistence and timer.
  await go(`(async()=>{
 const {eyes:e}=lab
 e.start=async()=>{e.running=true;return true}
 Object.defineProperty(navigator.mediaDevices,'enumerateDevices',{value:async()=>[]})
 await lab.open()
 window.signal=(present,drink=false)=>e.onStatus({present,drink,near:false,stage:'ready',count:e.sips.length})
 const v=n=>Array.from({length:1088},(_,k)=>+(k===n))
 for(let k=0;k<2;k++){
 document.querySelector('#go').click()
 for(let j=0;j<3;j++){e.latest=v(k);e.ready=true;lab.sample(performance.now()+2000+j*1200)}
 }
 e.sips=[v(0),v(0),v(0)];signal(true)
 })()`)
  await until(() => status().state === 'live')
  await snap(panel, 'running')
  await go('lab.hour.elapsed=3599999;signal(true,true)')
  assert.equal(await go('lab.hour.elapsed'), 0)
  assert.equal(status().playing, 0)
  await go('lab.hour.elapsed=3600000;signal(false)')
  assert.equal(status().playing, 0)
  await go('signal(true)')
  await until(() => status().playing)
  console.log('hour triggered', status())
  assert.equal(await go('lab.hour.deadline'), 7200000)
  pause()
  await until(() => status().state === 'paused')
  assert.equal(await go('lab.eyes.running'), false)
  assert(!frame()?.isVisible())
  assert(!status().playing)
  manual()
  await wait(120)
  assert.equal(await go('lab.hour.elapsed'), 0)
  await go('lab.open()')
  await until(() => status().state === 'live')
  power(true)
  await until(() => status().state === 'paused')
  power(false)
  await until(() => status().state === 'live')
  pause()
  await until(() => status().state === 'paused')
  await go('window.desk.erase()')
  assert.equal(await go('window.desk.read()'), null)
  console.log('PASS')
}
