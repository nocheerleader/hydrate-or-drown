import { FilesetResolver, PoseLandmarker, ImageEmbedder } from '@mediapipe/tasks-vision'
import {
  Gesture,
  unit,
  num,
  calibrate,
  classify,
  bottleVisible,
  best,
  cos,
  type Vector,
  type Calibration,
} from './detection'
export const scanFraction = 0.72
type Notice = {
  present: boolean
  near: boolean
  far: boolean
  stage: string
  match: string
  drink: boolean
  count: number
}
export class Eyes {
  video: HTMLVideoElement
  canvas = document.createElement('canvas')
  crop = document.createElement('canvas')
  running = false
  stream?: MediaStream
  pose?: PoseLandmarker
  embed?: ImageEmbedder
  timer = 0
  seq = 0
  lastFrame = 0
  lastLive = 0
  lastSeen = 0
  lastRun = 0
  gesture = new Gesture()
  water: Vector[] = []
  sips: Vector[] = []
  mug: Vector[] = []
  profile?: Calibration
  mode: 'frame' | 'bottle' | 'sips' | 'mug' | 'test' | 'live' = 'frame'
  latest: Vector = []
  ready = false
  trackInfo = ''
  onStatus: (n: Notice) => void = () => {}
  onError: (err: string) => void = () => {}
  countdown = 0
  hint = ''
  rest?: Vector
  lastCheck = -Infinity
  constructor(video: HTMLVideoElement) {
    this.video = video
    this.crop.width = this.crop.height = 224
    this.canvas.width = 640
    this.canvas.height = 360
  }
  async models() {
    if (this.pose && this.embed) return
    const wasm = await FilesetResolver.forVisionTasks(location.origin + '/wasm')
    // Re-detect on each sampled frame. Tracking a cropped, seated pose can lose every second frame.
    this.pose ??= await PoseLandmarker.createFromOptions(wasm, {
      baseOptions: { modelAssetPath: location.origin + '/models/pose.task', delegate: 'CPU' },
      runningMode: 'IMAGE',
      numPoses: 1,
      minPoseDetectionConfidence: 0.43,
      minPosePresenceConfidence: 0.43,
    })
    this.embed ??= await ImageEmbedder.createFromOptions(wasm, {
      baseOptions: { modelAssetPath: location.origin + '/models/embed.tflite', delegate: 'CPU' },
      l2Normalize: true,
      quantize: false,
    })
  }
  async start(device: string) {
    this.stop()
    const id = this.seq
    await this.models()
    if (id !== this.seq) return false
    const s = await navigator.mediaDevices.getUserMedia({
      video: {
        ...(device ? { deviceId: { exact: device } } : {}),
        width: { ideal: 640 },
        height: { ideal: 360 },
        frameRate: { ideal: 12, max: 20 },
      },
      audio: false,
    })
    if (id !== this.seq) {
      s.getTracks().forEach((x) => x.stop())
      return false
    }
    this.stream = s
    this.running = true
    const track = s.getVideoTracks()[0]
    this.trackInfo = track.label
    track.onended = () => {
      if (id === this.seq)
        this.fail('The camera disconnected. Check the connection or choose another camera.')
    }
    this.video.srcObject = s
    await this.video.play()
    if (id !== this.seq) return false
    this.canvas.height = Math.round((640 * this.video.videoHeight) / this.video.videoWidth)
    this.lastLive = performance.now()
    this.lastFrame = -1
    this.loop()
    return true
  }
  fail(msg: string) {
    this.stop()
    this.onError(msg)
  }
  stop() {
    this.seq++
    clearTimeout(this.timer)
    this.running = false
    this.stream?.getTracks().forEach((t) => {
      t.onended = null
      t.stop()
    })
    this.stream = undefined
    this.video.srcObject = null
    for (const c of [this.canvas, this.crop]) c.getContext('2d')!.clearRect(0, 0, c.width, c.height)
    this.lastSeen = 0
    this.set('frame')
  }
  set(m: typeof this.mode) {
    this.mode = m
    this.latest = []
    this.ready = false
    this.lastCheck = -Infinity
    this.cancelCountdown()
  }
  cancelCountdown() {
    this.countdown = 0
    this.hint = ''
    this.rest = undefined
    this.gesture = new Gesture()
  }
  startCountdown(t: number) {
    if (this.mode !== 'sips' || this.sips.length >= 3) return
    this.hint = ''
    this.gesture = new Gesture()
    this.countdown = t + 3000
  }
  private capture(t: number, v: Vector) {
    const mug = best(v, this.mug),
      water = best(v, this.water)
    if (mug > 0.58 && mug > water + 0.04) this.hint = 'mug'
    else if (this.rest && cos(v, this.rest) > 0.94) this.hint = 'still'
    else if (!bottleVisible(water, mug)) this.hint = 'bottle'
    else if (this.sips.length < 3) {
      this.sips.push(v)
      this.hint = ''
      this.rest = undefined
    }
    this.countdown = 0
    this.gesture = new Gesture()
    this.gesture.cooldown = t + 800
  }
  vector(cx: number, cy: number, d: number) {
    const c = this.crop.getContext('2d', { willReadFrequently: true })!
    const x = num(cx - d / 2, 0, 640 - d),
      y = num(cy - d / 2, 0, this.canvas.height - d)
    c.drawImage(this.canvas, x, y, d, d, 0, 0, 224, 224)
    const raw = this.embed!.embed(this.crop).embeddings[0].floatEmbedding!
    const img = c.getImageData(0, 0, 224, 224).data,
      hist = Array(64).fill(0)
    for (let i = 0; i < img.length; i += 28)
      hist[(img[i] >> 6) * 16 + (img[i + 1] >> 6) * 4 + (img[i + 2] >> 6)]++
    return unit([...unit(raw), ...unit(hist.map(Math.sqrt)).map((v) => v * 0.41)]).map(
      (v) => Math.round(v * 10000) / 10000,
    )
  }
  take() {
    if (!this.ready || !this.latest.length) throw Error('Wait for the camera to settle.')
    const vecs = this.mode === 'bottle' ? this.water : this.mug
    if (vecs.length < 3) vecs.push(this.latest)
    this.ready = false
    this.latest = []
  }
  finish() {
    return calibrate(this.water, this.mug, this.sips)
  }
  loop = () => {
    if (!this.running) return
    try {
      const t = performance.now()
      if (this.video.readyState >= 2 && this.lastFrame !== this.video.currentTime) {
        this.lastFrame = this.video.currentTime
        this.lastLive = t
        this.frame(t)
      } else if (t - this.lastLive > 4200) {
        this.fail('The webcam stopped sending frames. Monitoring is paused.')
        return
      }
      this.timer = window.setTimeout(
        this.loop,
        Math.max(12, (this.mode === 'live' ? 155 : 112) - (performance.now() - t)),
      )
    } catch (e) {
      this.fail(
        'Camera analysis stopped. Close other camera apps and try again. ' + (e as Error).message,
      )
    }
  }
  frame(t: number) {
    const c = this.canvas.getContext('2d', { willReadFrequently: true })!,
      w = 640,
      h = this.canvas.height
    c.drawImage(this.video, 0, 0, w, h)
    const pose = this.pose!.detect(this.canvas),
      l = pose.landmarks[0]
    pose.close()
    let near = false,
      far = false,
      match = '',
      drink = false,
      vec: Vector | undefined
    const visible = (i: number) => l?.[i] && (l[i].visibility ?? 1) > 0.42
    const present = !!(
      visible(0) &&
      (visible(11) || visible(12)) &&
      l[0].x > 0 &&
      l[0].x < 1 &&
      l[0].y > -0.05 &&
      l[0].y < 0.95
    )
    if (present) {
      this.lastSeen = t
      if (this.hint === 'lost') this.hint = ''
    }
    if (this.mode === 'bottle' || this.mode === 'mug') {
      this.latest = this.vector(w * 0.5, h * 0.5, Math.min(w, h) * scanFraction)
      this.ready = true
    } else if (present) {
      const mx = ((l[9].x + l[10].x) * w) / 2,
        my = ((l[9].y + l[10].y) * h) / 2
      const span = num(Math.hypot((l[11].x - l[12].x) * w, (l[11].y - l[12].y) * h), w * 0.18, w * 0.68)
      const points = [15, 16, 17, 18, 19, 20, 21, 22]
        .filter((i) => visible(i) && l[i].y < 1.12)
        .map((i) => ({ x: l[i].x * w, y: l[i].y * h, d: Math.hypot(l[i].x * w - mx, l[i].y * h - my) }))
        .sort((a, b) => a.d - b.d)
      const hand = points[0]
      // Tall bottles can reach the lips while the grip is still well below them.
      near = !!hand && hand.d < span * 0.66 && hand.y < my + span * 0.46
      far = !hand || hand.d > span * 0.74 || hand.y > my + span * 0.51
      const learning = this.mode === 'sips',
        active = this.gesture.state === 'lifting' || this.gesture.state === 'held'
      // Use the same mouth-centred crop during teaching and monitoring, even with a hidden hand.
      const check =
        near ||
        active ||
        t - this.lastCheck >= (learning ? 400 : 300) ||
        (this.countdown > 0 && t >= this.countdown)
      // A skipped idle sample cannot establish that the bottle has been lowered.
      if (!learning && !check) far = false
      if (check && (learning || (this.profile && this.mode !== 'frame'))) {
        vec = this.vector(mx, my + span * 0.14, Math.min(span * 0.86, h * 0.72, w))
        this.lastCheck = t
        if (learning) {
          if (!this.countdown && far && !active && t >= this.gesture.cooldown) this.rest = vec
          if (near && !this.countdown && t >= this.gesture.cooldown) this.hint = ''
        } else if (this.profile) {
          const q = classify(vec, this.profile)
          match = q.water ? 'Water bottle' : q.mug ? 'Coffee mug' : 'Uncertain'
          // Start without a visible grip only with two matching examples.
          // Once the lift is underway, keep tracking the bottle at the lips.
          if (!near && (q.strongSip || (active && q.water))) {
            near = true
            far = false
          }
        }
      }
    }
    if (this.mode === 'sips' && this.countdown) {
      if (t >= this.countdown && vec) this.capture(t, vec)
      else if (t > this.countdown + 850) {
        this.cancelCountdown()
        this.hint = 'lost'
      }
    } else if (this.mode === 'sips' || (this.profile && ['test', 'live'].includes(this.mode))) {
      const found = this.gesture.step(
        t,
        { near, far, present, v: vec },
        this.mode === 'sips' ? undefined : this.profile,
      )
      if (found && this.mode === 'sips') this.capture(t, found)
      else if (found && this.mode !== 'sips') drink = true
    }
    this.onStatus({
      present: present || (!!this.lastSeen && t - this.lastSeen < 750),
      near,
      far,
      stage: this.gesture.state,
      match,
      drink,
      count: this.sips.length,
    })
  }
}
