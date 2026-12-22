const canvasOf = (w, h) => {
  const c = document.createElement('canvas')
  c.width = Math.ceil(w)
  c.height = Math.ceil(h)
  return c
}
const cache = {}
const once = (key, make) => (cache[key] !== undefined ? cache[key] : (cache[key] = make()))

// The spinner's arc fades in from nothing to purple over its first stretch, then turns cyan
// toward the head. Past the head, the round end caps included, it stays cyan.
const SWEEP = Math.PI * 1.35
const PURPLE = [170, 92, 195]
const CYAN = [0, 164, 220]
const arcColor = (t) => {
  if (t > 1) return [CYAN[0], CYAN[1], CYAN[2], 1]
  if (t < 0.45) return [PURPLE[0], PURPLE[1], PURPLE[2], t / 0.45]
  const mix = (t - 0.45) / 0.55
  return [PURPLE[0] + (CYAN[0] - PURPLE[0]) * mix, PURPLE[1] + (CYAN[1] - PURPLE[1]) * mix, PURPLE[2] + (CYAN[2] - PURPLE[2]) * mix, 1]
}

const spinnerStroke = (size) => Math.min(7, Math.max(2.5, size * 0.08))

export const spinnerArc = (size) =>
  once('arc' + size, () => {
    const strokeWidth = spinnerStroke(size)
    const canvas = canvasOf(size, size)
    const ctx = canvas.getContext('2d')
    const center = size / 2
    const radius = (size - strokeWidth) / 2
    const half = strokeWidth / 2
    const tailX = center + radius
    const tailY = center
    const headX = center + radius * Math.cos(SWEEP)
    const headY = center + radius * Math.sin(SWEEP)
    const image = ctx.createImageData(size, size)
    const data = image.data
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dx = x + 0.5 - center
        const dy = y + 0.5 - center
        let angle = Math.atan2(dy, dx)
        if (angle < 0) angle += Math.PI * 2
        const t = angle / SWEEP
        let coverage = 0
        if (t <= 1) coverage = half - Math.abs(Math.sqrt(dx * dx + dy * dy) - radius) + 0.5
        const toTail = half - Math.sqrt((x + 0.5 - tailX) * (x + 0.5 - tailX) + (y + 0.5 - tailY) * (y + 0.5 - tailY)) + 0.5
        const toHead = half - Math.sqrt((x + 0.5 - headX) * (x + 0.5 - headX) + (y + 0.5 - headY) * (y + 0.5 - headY)) + 0.5
        coverage = Math.min(1, Math.max(0, coverage, toTail, toHead))
        if (coverage <= 0) continue
        const color = arcColor(t)
        const i = (y * size + x) * 4
        data[i] = color[0]
        data[i + 1] = color[1]
        data[i + 2] = color[2]
        data[i + 3] = color[3] * coverage * 255
      }
    }
    ctx.putImageData(image, 0, 0)
    return canvas.toDataURL('image/png')
  })

// The spinner's track: a ring of the stroke's width in white at 0.118.
export const spinnerTrack = (size) =>
  once('track' + size, () => {
    const w = spinnerStroke(size)
    const canvas = canvasOf(size, size)
    const ctx = canvas.getContext('2d')
    ctx.beginPath()
    ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2)
    ctx.arc(size / 2, size / 2, size / 2 - w, 0, Math.PI * 2, true)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.118)'
    ctx.fill()
    return canvas.toDataURL('image/png')
  })
