export const HOUR = 3_600_000
export class Hour {
  elapsed = 0
  deadline = HOUR
  active = false
  absent = 0
  private last: number | undefined
  private previouslyPresent = false
  get remaining() {
    return Math.max(0, this.deadline - this.elapsed)
  }
  get away() {
    return this.absent >= 30_000
  }
  run(active: boolean) {
    this.active = active
    this.absent = 0
    this.last = undefined
    this.previouslyPresent = false
  }
  drink() {
    this.elapsed = 0
    this.deadline = HOUR
    this.last = undefined
  }
  // Advance only between two fresh, present webcam observations.
  observe(now: number, present: boolean, sip: boolean, lifting = false) {
    if (!this.active) return false
    const dt = this.last === undefined ? 0 : now - this.last
    this.last = now
    if (!present) {
      this.absent += Math.max(0, dt)
      this.previouslyPresent = false
      return false
    }
    if (this.previouslyPresent && dt > 0 && dt <= 3000) this.elapsed += dt
    this.previouslyPresent = true
    this.absent = 0
    if (sip) {
      this.drink()
      this.last = now
      return false
    }
    if (this.elapsed < this.deadline || (lifting && this.elapsed < this.deadline + 8000)) return false
    // A reminder never registers a drink. Give it another quiet hour.
    this.deadline = this.elapsed + HOUR
    return true
  }
}
