const tracks = (frames) => {
  const out = {}
  frames.forEach(([pct, values]) => {
    Object.keys(values).forEach((prop) => {
      ;(out[prop] = out[prop] || []).push([pct / 100, values[prop]])
    })
  })
  return out
}

const range = (n) => Array.from({ length: n + 1 }, (_, i) => i)
const round = (value, places = 0) => Number(value.toFixed(places))

const fall = (drift, amp, cycles, spin, steps) =>
  tracks(
    range(steps).map((i) => {
      const t = i / steps
      const phase = t * cycles * 2 * Math.PI
      return [
        round(t * 100, 2),
        {
          x: round(drift * t + amp * Math.sin(phase), 2),
          y: round(-12 + 124 * t, 2),
          r: round(spin * t, 1),
        },
      ]
    }),
  )

let built = null
export const keyframes = () =>
  built ||
  (built = {
    snow0: fall(-4, 0.6, 3, 40, 12),
    snow1: fall(-4, 1.1, 3, -40, 12),
    snow2: fall(4, 0.6, 3, -40, 12),
    snow3: fall(4, 1.1, 3, 40, 12),
  })

export const sample = (track, p) => {
  let k = 0
  while (k < track.length - 2 && p >= track[k + 1][0]) k++
  const [a0, v0] = track[k]
  const [a1, v1] = track[k + 1]
  const u = a1 > a0 ? Math.min(1, Math.max(0, (p - a0) / (a1 - a0))) : 1
  return v0 + (v1 - v0) * u
}

export const progress = (t, seconds, delay) => {
  const local = (t - delay) / seconds
  if (local < 0) return 0
  return local - Math.floor(local)
}

export const sampleAll = (name, p, out) => {
  const block = keyframes()[name]
  for (const prop in block) out[prop] = sample(block[prop], p)
  return out
}
