const fs = require('node:fs'),
  crypto = require('node:crypto')
const sources = {
  'pose.task': {
    path: 'pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
    sha256: '59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a',
  },
  'embed.tflite': {
    path: 'image_embedder/mobilenet_v3_small/float32/1/mobilenet_v3_small.tflite',
    sha256: 'bbbb4c51a55a53905af1daec995ca1aae355046f8839bb8c9f5ce9271394bc40',
  },
}
const hash = (b) => crypto.createHash('sha256').update(b).digest('hex')
;(async () => {
  fs.mkdirSync('models', { recursive: true })
  for (const [name, model] of Object.entries(sources)) {
    const dest = 'models/' + name
    if (fs.existsSync(dest)) {
      if (hash(fs.readFileSync(dest)) !== model.sha256)
        throw Error(
          dest + ' does not match the pinned version. Move it aside and run npm run models again.',
        )
      console.log('Verified ' + name)
      continue
    }
    const url = 'https://storage.googleapis.com/mediapipe-models/' + model.path
    const res = await fetch(url, { signal: AbortSignal.timeout(90000) })
    if (!res.ok) throw new Error(res.status + ' ' + url)
    const b = Buffer.from(await res.arrayBuffer())
    if (hash(b) !== model.sha256) throw Error('Unexpected checksum for ' + name)
    fs.writeFileSync(dest, b, { flag: 'wx' })
    console.log('Downloaded and verified ' + name)
  }
})()
