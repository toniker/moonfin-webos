const FALL_COUNTS = { low: 8, mid: 12, high: 16 }

const seededRandom = (seed) => {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const lerp = (a, b, t) => a + (b - a) * t
const round = (value, places = 3) => Number(value.toFixed(places))

const snowflake = (random) => {
  const depth = random()
  const fall = round(lerp(27, 12, depth), 2)
  const variant = Math.floor(random() * 2) * 2 + (depth > 0.5 ? 1 : 0)
  const crystal = depth > 0.55 && random() < 0.45
  const size = crystal ? lerp(0.85, 1.6, depth) : lerp(0.4, 1.3, depth)
  const delay = -round(random() * fall, 2)
  return {
    shape: crystal ? 'flake' : 'dot',
    path: `snow${variant}`,
    style: {
      left: `${round(random() * 100, 2)}%`,
      width: `${round(size)}vh`,
      height: `${round(size)}vh`,
      opacity: round(lerp(0.35, 0.95, depth), 2),
      animationDuration: `${fall}s`,
      animationDelay: `${delay}s`,
    },
  }
}

export const buildSeasonalParticles = (effect, _density, seed, tier = 'high') => {
  const empty = { falling: [], flyers: [], bursts: [] }
  if (effect !== 'snow') return empty
  const count = FALL_COUNTS[tier] || FALL_COUNTS.high
  const random = seededRandom(seed)
  const falling = Array.from({ length: count }, () => snowflake(random))
  return { ...empty, falling }
}
