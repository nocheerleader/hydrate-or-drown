import assert from 'node:assert/strict'
import test from 'node:test'
import { Hour, HOUR } from '../src/hour.ts'
import { Gesture, calibrate, unit, classify } from '../src/detection.ts'
const water = unit([1, 0.02, 0.08]),
  mug = unit([0.03, 1, 0.2]),
  other = unit([0.01, 0.25, 1]),
  sip = unit([0.89, 0.1, 0.16])
const cal = calibrate([water, water, water], [mug, mug, mug], [sip, sip, sip])
const down = { present: true, near: false, far: true },
  close = (v) => ({ present: true, near: true, far: false, v })
const cycle = (v, n = 6) => [down, ...Array(n).fill(close(v)), down, down]
function run(seq) {
  const gesture = new Gesture()
  return seq.map((e, i) => e && gesture.step(160 * i, e, cal)).filter(Boolean)
}
test('a full calibrated sip counts once after release', () => {
  assert.equal(run(cycle(sip)).length, 1)
  assert.equal(run(cycle(sip).slice(0, -2)).length, 0)
  assert.equal(run([...cycle(sip), ...cycle(sip)]).length, 1)
})
test('a distinctive bottle colour must be visible even when the rest of the scene matches', () => {
  function image(features, colour, amount) {
    const bins = Array(64).fill(0)
    bins[0] = Math.sqrt(1 - amount)
    bins[colour] = Math.sqrt(amount)
    return unit([...unit([...features, ...Array(1021).fill(0)]), ...bins.map((v) => v * 0.41)])
  }
  for (const colour of [3, 10, 48]) {
    const water = image([1, 0, 0], colour, 0.12)
    const sip = image([0.62, 0, 0.78], colour, 0.18)
    const hand = image([0.62, 0, 0.78], colour, 0.002)
    const mug = image([0, 1, 0], 63, 0.1)
    const p = calibrate([water, water, water], [mug, mug, mug], [sip, hand, sip])
    assert.equal(classify(hand, p).water, false)
    assert.equal(classify(sip, p).water, true)
    assert.equal(classify(image([0.63, 0, 0.78], colour, 0.08), p).water, true)
  }
})
test('two matching sip angles and strong bottle colour resolve a close mug comparison', () => {
  function sample(shape, blue) {
    const bins = Array(64).fill(0)
    bins[0] = Math.sqrt(1 - blue)
    bins[6] = Math.sqrt(blue)
    return unit([...unit([...shape, ...Array(1021).fill(0)]), ...bins.map((x) => x * 0.41)])
  }
  const bottle = sample([1, 0, 0], 0.12),
    mug = sample([0, 1, 0], 0)
  const sip = sample([0.6, 0.38, 0.7], 0.15),
    other = sample([0.55, 0.4, 0.7], 0.1)
  const p = calibrate([bottle, bottle, bottle], [mug, mug, mug], [sip, other, sip])
  const mixed = [0.5, 0.5, 0.7]
  assert.equal(classify(sample(mixed, 0.08), p).water, true)
  assert.equal(classify(sample(mixed, 0), p).water, false)
  assert.equal(classify(sample([0.3, 0.8, 0.4], 0.12), p).water, false)
})
test('a scan of the bottle alone cannot replace a matching sip', () => {
  const b = [1, 0, 0],
    m = [0, 1, 0],
    s = [0.5, 0, Math.sqrt(0.75)]
  const p = calibrate([b, b, b], [m, m, m], [s, s, s])
  assert.equal(classify(b, p).water, false)
  assert.equal(classify(s, p).water, true)
})
test('unrelated motion, coffee, brief passes and interrupted sequences are ignored', () => {
  for (const seq of [
    cycle(mug),
    cycle(other),
    cycle(water, 2),
    cycle(sip).slice(1),
    [down, ...Array(5).fill(close(sip)), ...Array(10).fill(null), down, down],
    [down, close(water), close(water), close(mug), close(mug), close(water), down, down],
  ]) {
    assert.equal(run(seq).length, 0)
  }
})
test('similar mug and bottle samples cannot save', () =>
  assert.throws(() => calibrate([water, water, water], [water, water, water], [sip, sip, sip])))
function clock() {
  const hour = new Hour()
  hour.run(true)
  hour.observe(0, true, false)
  return hour
}
test('no early warnings, one wave each full active hour without water', () => {
  const hour = clock(),
    due = []
  for (let t = 1000; t <= 2 * HOUR + 10000; t += 1000) if (hour.observe(t, true, false)) due.push(t)
  assert.deepEqual(due, [HOUR, 2 * HOUR])
})
test('a sip at the deadline wins. A sip after the wave starts a fresh hour', () => {
  for (const at of [30 * 60000, HOUR, HOUR + 3000]) {
    const hour = clock(),
      due = []
    for (let t = 1000; t <= at + HOUR; t += 1000) if (hour.observe(t, true, t === at)) due.push(t)
    assert.deepEqual(due, at > HOUR ? [HOUR, at + HOUR] : [at + HOUR])
  }
})
test('stepping away, lock, long frame gaps and pausing do not count', () => {
  const hour = clock()
  for (let i = 1; i <= 3000; i++) hour.observe(i * 1000, true, false)
  for (let i = 3001; i <= 6000; i++) hour.observe(i * 1000, false, false)
  assert.equal(hour.away, true)
  assert.equal(hour.remaining, 600000)
  hour.observe(6100000, true, false)
  hour.observe(7100000, true, false)
  hour.run(false)
  hour.observe(9000000, true, false)
  hour.run(true)
  hour.observe(9000100, true, false)
  assert.equal(hour.remaining, 600000)
  hour.drink()
  assert.equal(hour.remaining, HOUR)
})
test('a sip in progress can finish without triggering a wave', () => {
  const hour = clock()
  hour.elapsed = HOUR - 10
  assert.equal(hour.observe(20, true, false, true), false)
  assert.equal(hour.observe(620, true, true), false)
  assert.equal(hour.remaining, HOUR)
})
test('touching the face cannot indefinitely block the reminder', () => {
  const hour = clock()
  hour.elapsed = HOUR
  for (let k = 1; k < 8; k++) assert.equal(hour.observe(k * 1000, true, false, true), false)
  assert.equal(hour.observe(8000, true, false, true), true)
})
