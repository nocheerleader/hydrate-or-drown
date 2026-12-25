export type Vector = number[]
export type Calibration = {
  water: Vector[]
  mug: Vector[]
  sips: Vector[]
  threshold: number
  margin: number
}
export const num = (x: number, min: number, max: number) => Math.min(max, Math.max(min, x))
export function unit(a: Vector) {
  const norm = Math.hypot(...a) || 1
  return a.map((x) => x / norm)
}
export function cos(a: Vector, b: Vector) {
  let s = 0
  for (let i = 0; i < a.length; i++) s += a[i] * b[i]
  return s
}
export function best(x: Vector, bank: Vector[]) {
  return Math.max(-1, ...bank.map((y) => cos(x, y)))
}
export function calibrate(water: Vector[], mug: Vector[], sips: Vector[]): Calibration {
  if (water.length < 3 || mug.length < 3 || sips.length !== 3)
    throw Error('Complete all three calibration steps.')
  const pos = [...water, ...sips],
    negative = Math.max(...mug.map((x) => best(x, pos)))
  const consistency = sips
    .map((s, i) =>
      best(
        s,
        sips.filter((_, j) => i !== j),
      ),
    )
    .sort((a, b) => a - b)[1]
  if (negative > 0.98 || consistency < 0.37)
    throw Error(
      'The samples are too similar or inconsistent. Try your bottle and mug again in steady light.',
    )
  return {
    water,
    mug,
    sips,
    threshold: num(Math.max(consistency - 0.115, negative - 0.02), 0.56, 0.91),
    margin: num((consistency - negative) * 0.32, 0.038, 0.13),
  }
}
// A mouth crop contains the hand and face too. Matching a sip scene is never
// sufficient evidence of a bottle, even during the three teaching sips.
export function bottleVisible(bottle: number, mug: number, minimum = 0.32) {
  return bottle >= minimum && bottle >= mug + 0.02
}

// Eyes.vector appends 64 square-root colour frequencies after the embedding.
// Undo the normalisation to compare areas rather than raw pixel counts.
function colours(v: Vector) {
  const bins = v.slice(1024).map((x) => x * x)
  const total = bins.reduce((sum, x) => sum + x, 0)
  return total ? bins.map((x) => x / total) : []
}
function median(values: number[]) {
  return values.sort((a, b) => a - b)[Math.floor(values.length / 2)]
}
function bottleRule(p: Calibration) {
  // A single poor example must not define the expected bottle appearance.
  const minimum = num(median(p.sips.map((v) => best(v, p.water))) - 0.13, 0.32, 0.7)
  const bottles = p.water.map(colours),
    sips = p.sips.map(colours),
    mugs = p.mug.map(colours)
  const distinctive: number[] = []
  let coverage = 0
  for (let i = 0; i < bottles[0].length; i++) {
    const typical = (bank: Vector[]) => median(bank.map((row) => row[i] ?? 0))
    const area = Math.min(typical(bottles), typical(sips))
    if (area >= 0.015 && area > 3 * typical(mugs)) {
      coverage += area
      distinctive.push(i)
    }
  }
  function matches(v: Vector, mug: number) {
    if (!bottleVisible(best(v, p.water), mug, minimum)) return false
    // For clear or neutral bottles there may be no reliable colour cue.
    if (coverage < 0.05) return true
    const live = colours(v)
    return distinctive.reduce((sum, i) => sum + (live[i] ?? 0), 0) >= coverage * 0.25
  }
  // Exclude unsupported examples from older calibrations in memory only.
  const examples = p.sips.filter((v) => matches(v, best(v, p.mug)))
  return { matches, examples }
}
const rules = new WeakMap<Calibration, ReturnType<typeof bottleRule>>()
export function classify(x: Vector, p: Calibration) {
  let rule = rules.get(p)
  if (!rule) {
    rule = bottleRule(p)
    rules.set(p, rule)
  }
  const m = best(x, p.mug)
  const scores = rule.examples.map((v) => cos(x, v))
  const w = Math.max(-1, ...scores)
  const water = w >= p.threshold && w - m >= p.margin && rule.matches(x, m)
  const strongSip = water && scores.filter((s) => s >= Math.max(0.82, p.threshold)).length >= 2
  return { water, strongSip, mug: m >= 0.58 && m > w + 0.025, w, m }
}
export type Evidence = { near: boolean; far: boolean; present: boolean; v?: Vector }
export class Gesture {
  state: 'waiting' | 'ready' | 'lifting' | 'held' = 'waiting'
  since = 0
  last = 0
  cooldown = 0
  yes = 0
  bottleDuringHold = false
  no = 0
  count = 0
  sample: Vector = []
  blocked = false
  clearAt = -1
  reset() {
    this.state = 'waiting'
    this.count = this.yes = this.no = 0
    this.bottleDuringHold = false
    this.sample = []
    this.blocked = false
    this.clearAt = -1
  }
  step(t: number, e: Evidence, profile?: Calibration) {
    // A bottle can obscure one pose estimate. Missing frames supply no evidence.
    if (t - this.last > 550) this.reset()
    if (!e.present) return
    this.last = t
    if (this.state === 'waiting') {
      if (e.far) this.state = 'ready'
      return
    }
    if (t < this.cooldown) return
    if (this.state === 'ready' && e.near) {
      this.since = t
      this.state = 'lifting'
    }
    if (this.state === 'lifting' || this.state === 'held') {
      if (t - this.since > 10500) {
        this.reset()
        return
      }
      if (e.near) {
        this.clearAt = -1
        if (e.v) {
          this.count++
          if (this.state === 'lifting' && this.count >= 3 && t - this.since >= 430) this.sample = e.v
          if (profile) {
            const q = classify(e.v, profile)
            if (q.water) {
              this.yes++
              if (this.sample.length) this.bottleDuringHold = true
            }
            if (q.mug) this.no++
          }
        }
        if (this.no >= 2) this.blocked = true
        if (this.sample.length) this.state = 'held'
      } else if (e.far) {
        if (this.clearAt < 0) this.clearAt = t
        if (t - this.clearAt < 130) return
        const ok =
          this.state === 'held' &&
          !this.blocked &&
          (!profile || (this.bottleDuringHold && this.yes >= 3 && this.yes / this.count >= 0.55))
        const sample = this.sample
        this.reset()
        this.state = 'ready'
        if (ok) {
          this.cooldown = t + (profile ? 2800 : 800)
          return sample
        }
      }
    }
  }
}
