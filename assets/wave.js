const clip = document.querySelector('video')
let current = 0
clip.oncanplay = () => window.wave.ready()
clip.onended = () => window.wave.done(current, true)
clip.onerror = () => window.wave.done(current, false)
window.wave.listen((id) => {
  current = id
  clip.pause()
  clip.currentTime = 0
  if (id)
    clip.play().catch(() => {
      if (current === id) window.wave.done(id, false)
    })
})
// A local Blob keeps playback independent of byte-range handling inside an ASAR.
fetch('flood.webm')
  .then((r) => {
    if (!r.ok) throw Error()
    return r.blob()
  })
  .then((b) => {
    clip.src = URL.createObjectURL(b.slice(0, b.size, 'video/webm'))
  })
  .catch(() => window.wave.done(0, false))
