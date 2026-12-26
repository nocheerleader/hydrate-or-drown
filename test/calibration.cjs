// Replay a seated person's movement at webcam cadence, with no camera or DOM.
const test = require('node:test'),
  assert = require('node:assert/strict'),
  vm = require('node:vm')
const src = require('esbuild').buildSync({
  entryPoints: ['src/vision.ts'],
  bundle: true,
  platform: 'node',
  external: ['@mediapipe/tasks-vision'],
  format: 'cjs',
  write: false,
}).outputFiles[0].text
const ctx = {
  module: {},
  require: () => ({}),
  document: { createElement: () => ({ getContext: () => ({ drawImage() {} }) }) },
}
vm.runInNewContext(src, ctx)
const { Eyes } = ctx.module.exports
const { Hour, HOUR } = require('../src/hour.ts')
const bottle = [1, 0, 0],
  mug = [0, 1, 0],
  empty = [0, 0, 1]
function fixture() {
  const eyes = new Eyes({})
  let t = 0,
    object = empty,
    pose = [],
    last
  const detect = () => ({ landmarks: pose, close() {} })
  eyes.pose = { detect, detectForVideo: detect }
  eyes.vector = () => object
  eyes.onStatus = (e) => {
    last = e
  }
  function frame(hand, what = empty) {
    const l = Array.from({ length: 33 }, () => ({ x: 0, y: 0, visibility: 0 }))
    const mark = (id, x, y) => (l[id] = { x: x / 640, y: y / 360, visibility: 0.95 })
    mark(0, 320, 138)
    mark(9, 310, 165)
    mark(10, 330, 165)
    mark(11, 210, 235)
    mark(12, 430, 235)
    if (hand) mark(19, 320 + hand[0], 165 + hand[1])
    pose = hand === 'lost' ? [] : [l]
    object = what
    eyes.frame((t += 160))
    return last
  }
  for (const [stage, v] of [
    ['bottle', bottle],
    ['mug', mug],
  ]) {
    eyes.set(stage)
    for (let i = 0; i < 3; i++) {
      frame(null, v)
      eyes.take()
    }
  }
  eyes.set('sips')
  function attempt(hand, what = bottle) {
    for (let i = 0; i < 20; i++) frame(null)
    for (let i = 0; i < 7; i++) frame(hand, what)
    frame(null)
    return frame(null)
  }
  return { eyes, frame, attempt, now: () => t }
}
test('a hand to the face that resembles the sip scene cannot reset the hour', () => {
  const { eyes, frame } = fixture()
  // Components represent bottle, mug, hand/face and idle background.
  const idle = [0, 0, 0, 1],
    hand = [0, 0, 1, 0]
  const sip = [0.36, 0, Math.sqrt(1 - 0.36 ** 2), 0]
  eyes.water = Array(3).fill([1, 0, 0, 0])
  eyes.mug = Array(3).fill([0, 1, 0, 0])
  eyes.sips = Array(3).fill(sip)
  eyes.profile = eyes.finish()
  eyes.set('live')
  const clock = new Hour()
  clock.run(true)
  clock.elapsed = 30_000
  let t = 0
  function show(pose, v) {
    const status = frame(pose, v)
    clock.observe((t += 160), status.present, status.drink, status.near)
  }
  show(null, idle)
  for (let i = 0; i < 4; i++) show([22, 16], hand)
  show(null, idle)
  show(null, idle)
  assert.ok(
    clock.remaining < HOUR - 29_000,
    'Empty hand reset the timer to ' + clock.remaining / 60000 + ' minutes',
  )
  for (let i = 0; i < 20; i++) show(null, idle)
  for (let i = 0; i < 6; i++) show([98, 58], sip)
  show(null, idle)
  show(null, idle)
  assert.equal(clock.remaining, HOUR)
})
test('a long bottle held below the mouth can complete the three sips', () => {
  const { attempt } = fixture()
  let status
  for (let i = 0; i < 3; i++) status = attempt([98, 58])
  assert.equal(status.count, 3, status.count + ' of 3 recognised')
})
test('neither automatic nor timed setup can learn an empty hand as a sip', () => {
  const { eyes, attempt, frame, now } = fixture()
  // The moved hand differs enough from the idle background to pass the motion check.
  const hand = [0.2, 0.4, Math.sqrt(0.8)]
  assert.equal(attempt([24, 14], hand).count, 0)
  for (let i = 0; i < 10; i++) frame(null)
  eyes.startCountdown(now())
  for (let i = 0; i < 21; i++) frame([24, 14], hand)
  assert.equal(eyes.sips.length, 0)
  assert.equal(eyes.hint, 'bottle')
  assert.equal(attempt([98, 58], bottle).count, 1)
})
test('an unsupported sip from an older profile cannot approve itself', () => {
  const { eyes, attempt } = fixture()
  const hand = [0.36, 0.46, Math.sqrt(1 - 0.36 ** 2 - 0.46 ** 2)]
  eyes.sips = [bottle, hand, bottle]
  eyes.profile = eyes.finish()
  eyes.set('live')
  assert.equal(attempt([20, 12], hand).drink, false)
  assert.equal(attempt([95, 37], bottle).drink, true)
})
test('a brief bottle match early in a gesture does not count an empty hand held at the face', () => {
  const { eyes, frame } = fixture()
  eyes.sips = [bottle, bottle, bottle]
  eyes.profile = eyes.finish()
  eyes.set('live')
  frame(null)
  for (let i = 0; i < 3; i++) frame([80, 22], bottle)
  for (let i = 0; i < 2; i++) frame([12, 12], empty)
  frame(null)
  assert.equal(frame(null).drink, false)
})
// The two genuine angles share a bottle and a mouth, but have different backgrounds.
function angles() {
  const f = fixture()
  const background = Math.sqrt(1 - 0.6 ** 2 - 0.64 ** 2)
  const left = [0.6, 0, 0.64, background, 0]
  const right = [0.6, 0, 0.64, 0, background]
  const hand = [0, 0, 1, 0, 0],
    cup = [0, 1, 0, 0, 0],
    idle = [0, 0, 0, 0, 0]
  f.eyes.water = Array(3).fill([1, 0, 0, 0, 0])
  f.eyes.mug = Array(3).fill(cup)
  f.eyes.sips = [left, hand, right]
  f.eyes.profile = f.eyes.finish()
  f.eyes.set('live')
  const clock = new Hour()
  clock.run(true)
  clock.elapsed = 30000
  let drinks = 0
  function show(pose, v, count) {
    for (let i = 0; i < count; i++) {
      const status = f.frame(pose, v)
      clock.observe(f.now(), status.present, status.drink, status.near || status.stage === 'held')
      if (status.drink) drinks++
    }
    return drinks
  }
  show(null, idle, 4)
  return { show, left, right, hand, cup, idle, clock }
}
test('the bottle can hide the grip for all or part of a calibrated sip', () => {
  for (const visible of [0, 2, 7]) {
    const { show, left, right, idle, clock } = angles()
    assert.equal(show([98, 58], left, visible), 0)
    assert.equal(show(null, right, 8 - visible), 0)
    assert.equal(show(null, idle, 2), 1)
    assert.equal(clock.remaining, HOUR)
  }
})
test('a short hidden-grip sip works across idle sampling offsets', () => {
  for (const offset of [0, 1, 2]) {
    const { show, idle, right } = angles()
    show(null, idle, offset)
    assert.equal(show(null, right, 5), 0)
    assert.equal(show(null, idle, 2), 1)
  }
})
test('a skipped camera analysis cannot stand in for a lowered bottle at startup', () => {
  const { eyes, frame } = fixture()
  eyes.sips = [bottle, bottle, bottle]
  eyes.profile = eyes.finish()
  eyes.set('live')
  for (let i = 0; i < 10; i++) frame(null, bottle)
  frame(null)
  assert.equal(frame(null).drink, false)
})
test('a slow lift and a slow release do not dilute a sustained bottle match at the lips', () => {
  const { show, left, hand, idle, clock } = angles()
  const grip = [98, 58]
  show(grip, hand, 6)
  show(grip, left, 5)
  assert.equal(show(grip, hand, 3), 0)
  assert.equal(show(null, idle, 2), 1)
  assert.equal(clock.remaining, HOUR)
})
test('a hidden hand never makes a mug, empty hand or isolated bottle frames into a drink', () => {
  const { show, right, hand, cup, idle, clock } = angles()
  for (const pose of [null, [20, 12]]) {
    for (const other of [hand, cup]) {
      show(pose, other, 8)
      assert.equal(show(null, idle, 4), 0)
    }
    for (let i = 0; i < 3; i++) {
      show(pose, right, 1)
      show(pose, hand, 3)
    }
    assert.equal(show(null, idle, 4), 0)
  }
  assert.ok(clock.remaining < HOUR - 30000)
})
test('one missed pose between good frames does not erase a held sip', () => {
  const { frame } = fixture()
  frame(null)
  for (let i = 0; i < 7; i++) frame(i % 2 ? 'lost' : [48, 45], bottle)
  frame(null)
  assert.equal(frame(null).count, 1)
})
test('a second sip can start promptly after lowering the bottle', () => {
  const { frame, attempt } = fixture()
  assert.equal(attempt([98, 58]).count, 1)
  frame(null)
  frame(null)
  for (let i = 0; i < 8; i++) frame([98, 58], bottle)
  frame(null)
  assert.equal(frame(null).count, 2)
})
test('the saved sample comes from the hold, not the initial lift', () => {
  const { eyes, frame } = fixture()
  frame(null)
  for (let i = 0; i < 3; i++) frame([98, 58], empty)
  for (let i = 0; i < 5; i++) frame([75, 45], bottle)
  frame(null)
  frame(null)
  assert.equal(eyes.sips[0], bottle)
})
test('losing the person for an extended time cancels a sip', () => {
  const { frame } = fixture()
  frame(null)
  for (let i = 0; i < 6; i++) frame([48, 45], bottle)
  for (let i = 0; i < 8; i++) frame('lost')
  frame(null)
  assert.equal(frame(null).count, 0)
})
test('a mug must not teach the app a water sip', () => {
  const { attempt } = fixture()
  assert.equal(attempt([48, 45], mug).count, 0)
})
test('the countdown can teach a hidden grip and that same movement works live', () => {
  const { eyes, frame, now } = fixture()
  for (let n = 1; n <= 3; n++) {
    for (let i = 0; i < 12; i++) frame(null)
    eyes.startCountdown(now())
    for (let i = 0; i < 21; i++) frame(null, bottle)
    for (let i = 0; i < 8; i++) frame(null)
    assert.equal(eyes.sips.length, n)
  }
  eyes.profile = eyes.finish()
  eyes.set('live')
  let drinks = 0
  for (const object of [empty, mug, empty, bottle, empty]) {
    for (let i = 0; i < 14; i++) if (frame(null, object).drink) drinks++
    if (object === mug) assert.equal(drinks, 0)
  }
  assert.equal(drinks, 1)
})
test('an empty, cancelled, mug or missing-person countdown cannot save a sip', () => {
  for (const [hand, what, cancel] of [
    [null, empty, false],
    [null, bottle, true],
    [[40, 20], mug, false],
    ['lost', bottle, false],
  ]) {
    const { eyes, frame, now } = fixture()
    for (let i = 0; i < 6; i++) frame(null)
    eyes.startCountdown(now())
    if (cancel) eyes.cancelCountdown()
    for (let i = 0; i < 30; i++) frame(hand, what)
    assert.equal(eyes.sips.length, 0)
    assert.equal(eyes.countdown, 0)
  }
})
