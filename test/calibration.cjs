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
test('a long bottle held below the mouth can complete the three sips', () => {
  const { attempt } = fixture()
  let status
  for (let i = 0; i < 3; i++) status = attempt([98, 58])
  assert.equal(status.count, 3, status.count + ' of 3 recognised')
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
