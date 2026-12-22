// node src/ui/components/shell/seasonal/seasonal.check.mjs
// Checks the keyframe sampler against the keyframe stops.
import assert from 'node:assert/strict'
import { keyframes, progress, sample } from './keyframes.js'
import { buildSeasonalParticles } from './seasonalParticles.js'
import { normalizeSeasonalDensity, normalizeSeasonalTheme } from '../../../../utils/seasonalEffects.js'

const closeTo = (a, b, digits = 2) => Math.abs(a - b) < Math.pow(10, -digits) / 2

// The snow sampler lands on each stop and moves linearly between them.
const KEYFRAMES = keyframes()
const snow = KEYFRAMES.snow1
assert.equal(sample(snow.y, 0), -12)
assert.equal(sample(snow.y, 1), 112)
assert.ok(closeTo(sample(snow.y, 0.5), 50, 1))
assert.ok(closeTo(sample(snow.r, 0), 0, 1))
// Negative delays start part way through a snowflake's loop.
assert.ok(closeTo(progress(0, 10, -2.5), 0.25))
assert.ok(closeTo(progress(1.25, 1, 0), 0.25))

assert.equal(normalizeSeasonalTheme('none'), 'none')
assert.equal(normalizeSeasonalTheme('snow'), 'snow')
assert.equal(normalizeSeasonalTheme('winter'), 'snow')
assert.equal(normalizeSeasonalTheme('fireworks'), undefined)
assert.equal(normalizeSeasonalDensity('heavy'), 'light')

const flakes = buildSeasonalParticles('snow', 'light', 42, 'high')
assert.equal(flakes.falling.length, 16)
assert.ok(flakes.falling.every(({ shape }) => shape === 'dot' || shape === 'flake'))
assert.deepEqual(buildSeasonalParticles('snow', 'heavy', 42, 'high'), flakes)
assert.deepEqual(buildSeasonalParticles('none', 'light', 42, 'high'), { falling: [], flyers: [], bursts: [] })
assert.deepEqual(buildSeasonalParticles('fireworks', 'light', 42, 'high'), { falling: [], flyers: [], bursts: [] })

console.log('seasonal: snow and off checks pass')
