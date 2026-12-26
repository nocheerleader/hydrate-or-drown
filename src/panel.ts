import { Eyes, scanFraction } from './vision'
import { Hour } from './hour'
import type { Calibration } from './detection'
declare const __TEST__: boolean
declare global {
  interface Window {
    desk: {
      read(): Promise<Calibration | null>
      store(p: Calibration): Promise<void>
      erase(): Promise<void>
      command(k: string): void
      status(mode: string, desc: string): void
      receive(f: (k: string) => void): void
    }
  }
}
const $ = (s: string) => document.getElementById(s)!
const button = (s: string) => $(s) as HTMLButtonElement
const video = document.querySelector('video')!,
  eyes = new Eyes(video),
  hour = new Hour(),
  desk = window.desk
const go = button('go'),
  alt = button('alt'),
  devices = $('devices') as HTMLSelectElement
type Mode = 'off' | 'loading' | 'bottle' | 'mug' | 'sips' | 'live' | 'paused' | 'error'
let mode: Mode = 'off',
  profile: Calibration | null = null,
  suspended = false,
  resumeOnWake = false
let ticket = 0,
  sampling = false,
  lastSample = -10000,
  original: Mode = 'off',
  prevTip = '',
  seen = false
let reason = '',
  drankUntil = -1,
  bottleUntil = -1,
  lastStep = '',
  erasing = false,
  lastFrame = 0
function warn(text = '') {
  $('error').textContent = text
  $('error').hidden = !text
}
function recenter() {
  const v = video
  if (v.videoWidth) {
    const scale = Math.min(v.clientWidth / v.videoWidth, v.clientHeight / v.videoHeight)
    $('target').style.width = scanFraction * scale * Math.min(v.videoWidth, v.videoHeight) + 'px'
  }
}
video.onloadedmetadata = recenter
new ResizeObserver(recenter).observe(video)
function stateLabel() {
  const remaining = Math.ceil(hour.remaining / 1000)
  $('clock').textContent =
    String(Math.floor(remaining / 60)).padStart(2, '0') + ':' + String(remaining % 60).padStart(2, '0')
  if (mode === 'live') {
    const label = hour.away
      ? 'Away · Clock paused'
      : !seen
        ? 'Waiting for you'
        : performance.now() < drankUntil
          ? 'Sip registered'
          : performance.now() < bottleUntil
            ? 'Bottle detected'
            : 'Camera on'
    $('camera').textContent = label
    const tip = label + ' · ' + Math.ceil(remaining / 60) + ' min left'
    if (prevTip !== tip) {
      desk.status('live', tip)
      prevTip = tip
    }
  }
}
function sipPrompt() {
  const countdown = eyes.countdown
  if (eyes.sips.length === 3) return ['Saving your sips…', 'You can put the bottle down now.']
  if (countdown) {
    const seconds = Math.ceil((countdown - performance.now()) / 1000)
    return [
      seconds > 0 ? 'Sip now · ' + seconds + 's' : 'Hold there…',
      'Hold the bottle at your lips until the countdown ends. Keep your face and shoulders in view.',
    ]
  }
  if (!seen || eyes.hint === 'lost')
    return [
      'Move into view',
      'Sit back so the camera can see your face and shoulders. Keep the bottle down until you’re ready.',
    ]
  if (eyes.hint === 'mug')
    return [
      'Check the bottle',
      'That looked like the mug. Lower it, then try your water bottle again in good light.',
    ]
  if (eyes.hint === 'bottle')
    return [
      'Show the bottle',
      'I couldn’t match that sip to your bottle. Lower it and try again with more of the bottle visible above your hand.',
    ]
  if (eyes.hint === 'still')
    return [
      'Try that sip again',
      'I couldn’t see the bottle move. Start with it down, then hold it at your lips as the countdown ends.',
    ]
  if (performance.now() < eyes.gesture.cooldown)
    return ['Sip saved', 'Lower the bottle before the next sip.']
  if (lastStep === 'held')
    return [
      'Lower the bottle',
      'Bring the bottle down to chest level so I can finish counting this sip.',
    ]
  if (lastStep === 'lifting')
    return [
      'Hold it there…',
      'Keep the bottle at your lips for a moment. I’ll tell you when to lower it.',
    ]
  if (lastStep === 'waiting')
    return [
      'Start with it down',
      'Lower the bottle and move your hands away from your face. Keep your shoulders in view.',
    ]
  return [
    'Take a sip',
    'Raise the bottle to your lips, hold for a second, then lower it. If the count sticks, try the countdown below.',
  ]
}
function view() {
  const camera = eyes.running,
    setup = ['bottle', 'sips', 'mug'].includes(mode),
    timer = mode === 'live' || mode === 'paused'
  let title = 'One hour. One wave.',
    description =
      'A sip resets your hour. If you forget, water rushes across your main screen for three seconds and clears itself.'
  let action = profile ? 'Start reminders' : 'Set up my bottle',
    second = '',
    note = 'Camera stays off until you start. Video is never saved.'
  $('lamp').classList.toggle('on', camera)
  $('camera').textContent = camera
    ? 'Camera on'
    : mode === 'paused'
      ? 'Paused · Camera off'
      : 'Camera off'
  $('clock').hidden = !timer
  $('visual').classList.toggle('counting', timer)
  $('visual').classList.toggle('setup', setup)
  video.hidden = !setup
  $('target').hidden = !(mode === 'bottle' || mode === 'mug')
  $('progress').hidden = mode !== 'sips'
  devices.hidden = !setup || devices.options.length < 2
  devices.disabled = sampling
  $('forget').hidden = !(profile && (mode === 'off' || mode === 'paused' || mode === 'error'))
  $('forget').textContent = erasing ? 'Confirm forget' : 'Forget bottle'
  go.disabled = false
  if (mode === 'loading') {
    title = 'Starting your camera…'
    description = 'Everything runs on this PC. No camera footage is stored.'
    action = 'Starting…'
    second = 'Cancel'
    go.disabled = true
    note = ''
  } else if (mode === 'error') {
    title = 'Camera paused'
    description = reason
    action = 'Try again'
    note = 'The clock is paused.'
  } else if (mode === 'bottle' || mode === 'mug') {
    const cup = mode === 'mug',
      name = cup ? 'mug' : 'bottle'
    title = cup ? 'Show your coffee mug.' : 'Show your water bottle.'
    description = cup
      ? 'Centre your coffee mug in the square. Turn it slightly as it scans so I can tell it apart from your bottle.'
      : 'Centre your grip in the square and turn the bottle slightly as it scans. The top and bottom can stick out.'
    action = sampling ? 'Scanning…' : 'Scan ' + name
    second = 'Cancel'
    go.disabled = sampling
    note = cup ? 'Step 2 of 3' : 'Step 1 of 3'
  } else if (mode === 'sips') {
    const prompt = sipPrompt()
    title = prompt[0]
    description = prompt[1]
    $('progress').textContent = eyes.sips.length + ' of 3 sips'
    action = eyes.countdown ? 'Stop countdown' : 'Start 3s countdown'
    if (eyes.sips.length === 3) {
      action = 'Saving…'
      go.disabled = true
      devices.disabled = true
    }
    second = 'Cancel'
    note = 'Step 3 of 3'
  } else if (mode === 'live') {
    title = 'Reminders are on.'
    description =
      'Minimise to the tray and carry on working. A sip resets the hour. Stepping away pauses the clock.'
    action = 'Minimise to tray'
    second = 'Pause'
    note = 'Missed a sip? Press Ctrl + Alt + D to reset the hour.'
  } else if (mode === 'paused') {
    title = 'Reminders paused.'
    description = 'The webcam is free. Resume whenever you’re ready to pick up where you left off.'
    action = 'Resume'
    second = 'I drank'
    note = 'Your place is saved.'
  }
  $('title').textContent = title
  $('copy').textContent = description
  $('note').textContent = note
  go.textContent = action
  alt.textContent = second
  alt.hidden = !second
  if (mode !== 'live') {
    const desc =
      mode === 'paused'
        ? 'Paused'
        : mode === 'error'
          ? 'Camera unavailable'
          : camera
            ? 'Camera on · Setting up'
            : 'Camera off'
    prevTip = ''
    desk.status(mode, desc)
  }
  stateLabel()
}
function clearSamples() {
  eyes.water = []
  eyes.mug = []
  eyes.sips = []
  eyes.latest = []
  eyes.profile = undefined
}
function stop(to: Mode, why = '') {
  ticket++
  sampling = false
  erasing = false
  eyes.stop()
  clearSamples()
  desk.command('disable')
  desk.command('dismiss')
  hour.run(false)
  mode = to
  seen = false
  reason = why
  warn()
  view()
}
function pause() {
  resumeOnWake = false
  if (mode === 'off' || mode === 'paused' || mode === 'error') {
    desk.command('dismiss')
    return
  }
  stop(profile ? 'paused' : 'off')
}
function register() {
  if (!profile || !['live', 'paused'].includes(mode)) return
  hour.drink()
  drankUntil = performance.now() + 4500
  desk.command('dismiss')
  stateLabel()
}
function live() {
  bottleUntil = -1
  clearSamples()
  eyes.profile = profile!
  eyes.set('live')
  mode = 'live'
  hour.run(true)
  lastFrame = performance.now()
  view()
}
async function open() {
  if (suspended || mode === 'loading') return
  const target = devices.value
  const id = ++ticket
  original = mode
  mode = 'loading'
  erasing = false
  seen = false
  warn()
  view()
  desk.command('enable')
  try {
    if (!(await eyes.start(target)) || id !== ticket) return
    const list = (await navigator.mediaDevices.enumerateDevices()).filter(
      (d) => d.kind === 'videoinput',
    )
    if (id !== ticket) return
    devices.replaceChildren(
      ...list.map((d, i) => new Option(d.label || 'Camera ' + (i + 1), d.deviceId)),
    )
    devices.value = eyes.stream?.getVideoTracks()[0].getSettings().deviceId || list[0]?.deviceId || ''
    lastFrame = performance.now()
    if (profile) live()
    else {
      clearSamples()
      mode = 'bottle'
      eyes.set('bottle')
      view()
    }
  } catch (e) {
    if (ticket === id)
      stop(
        'error',
        'Check camera access in Windows and close any other app using the webcam. Then try again.',
      )
  }
}
function sample(t: number) {
  if (!sampling || !eyes.ready || t - lastSample < 590) return
  lastSample = t
  eyes.take()
  if ((mode === 'bottle' ? eyes.water : eyes.mug).length === 3) {
    sampling = false
    mode = mode === 'bottle' ? 'mug' : 'sips'
    eyes.set(mode)
    lastStep = 'waiting'
    view()
  }
}
async function finish() {
  const id = ticket
  try {
    const p = eyes.finish()
    eyes.set('frame')
    await desk.store(p)
    profile = p
    if (ticket === id) {
      hour.drink()
      live()
    }
  } catch (e) {
    if (ticket === id)
      stop(
        'error',
        (e as Error).message.includes('samples')
          ? 'The samples were too similar. Try again in steady light with the bottle and mug filling the square.'
          : 'Could not save calibration on this PC. Try again.',
      )
  }
}
eyes.onError = (why) => stop('error', why)
eyes.onStatus = (e) => {
  const now = performance.now()
  lastFrame = now
  seen = e.present
  if (mode === 'bottle' || mode === 'mug') {
    sample(now)
    return
  }
  if (mode === 'sips') {
    lastStep = seen ? e.stage : 'missing'
    const prompt = sipPrompt()
    if ($('title').textContent !== prompt[0] || $('progress').textContent !== e.count + ' of 3 sips')
      view()
    if (eyes.sips.length === 3 && eyes.mode === 'sips') void finish()
    return
  }
  if (mode !== 'live') return
  if (e.near && e.match === 'Water bottle') bottleUntil = now + 750
  const due = hour.observe(now, e.present, e.drink, e.near || e.stage === 'held')
  if (e.drink) {
    drankUntil = now + 4500
    desk.command('dismiss')
  }
  stateLabel()
  if (due) desk.command('due')
}
go.onclick = () => {
  warn()
  if (mode === 'live') {
    desk.command('hide')
    return
  }
  if (mode === 'mug' || mode === 'bottle') {
    sampling = true
    lastSample = performance.now() - 180
    view()
    return
  }
  if (mode === 'sips') {
    if (eyes.countdown) eyes.cancelCountdown()
    else eyes.startCountdown(performance.now())
    lastStep = 'waiting'
    view()
    return
  }
  void open()
}
alt.onclick = () => {
  if (mode === 'paused') register()
  else if (mode === 'live') pause()
  else stop(original === 'paused' ? 'paused' : 'off')
}
$('preview').onclick = () => {
  warn()
  desk.command('preview')
}
$('forget').onclick = async () => {
  if (!erasing) {
    erasing = true
    view()
    return
  }
  try {
    await desk.erase()
    profile = null
    hour.drink()
    stop('off')
  } catch {
    warn('Could not erase your saved calibration.')
  }
}
devices.onchange = () => {
  stop('off')
  void open()
}
desk.receive((cmd) => {
  if (cmd === 'drink') register()
  if (cmd === 'pause') pause()
  if (cmd === 'resume' && mode === 'paused') void open()
  if (cmd === 'wave-error') warn('The wave could not play. Try Preview flood again.')
  if (cmd === 'suspend' && !suspended) {
    suspended = true
    resumeOnWake = mode === 'live'
    if (eyes.running || mode === 'loading') stop(profile ? 'paused' : 'off')
  }
  if (cmd === 'wake' && suspended) {
    suspended = false
    if (resumeOnWake) {
      resumeOnWake = false
      void open()
    }
  }
})
// A stale webcam pauses the reminder even if its track never fired "ended".
setInterval(() => {
  if (mode === 'live' && performance.now() - lastFrame > 6000)
    stop('error', 'The camera has stopped responding. Reconnect it and try again.')
}, 2000)
window.addEventListener('pagehide', () => eyes.stop())
go.disabled = true
window.desk
  .read()
  .then((p) => {
    profile = p
    view()
  })
  .catch(() => view())
if (__TEST__)
  Object.assign(window, {
    lab: { eyes, hour, open, live, pause, state: () => mode, view, sample, register },
  })
