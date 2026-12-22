import assert from 'node:assert/strict'
import { gradientFrame, gradientImages, sample } from './gradient.js'
import { logoCrop } from './logo.js'
import { trimmedLogo } from '../../../../utils/logoAutocrop.js'

// Screensaver keyframes run straight between the listed steps.
assert.equal(sample([0, 10], 0, 1000), 0)
assert.equal(sample([0, 10], 500, 1000), 5)
assert.equal(sample([0, 10, 0], 750, 1000), 5)
const f = gradientFrame('moonfin', 4500)
assert.ok(Math.abs(f.rotation - Math.PI / 2) < 1e-9)
assert.ok(Math.abs(f.orbitScale - 1.12) < 1e-9)
const d = gradientFrame('moonfin', 6750)
assert.ok(Math.abs(d.driftX - 0.1848 * 1920) < 1e-6 && Math.abs(d.driftY + 0.1131 * 1080) < 1e-6 && Math.abs(d.driftScale - 1.49) < 1e-9)
assert.ok(Math.abs(gradientFrame('neonPulse', 3375).flash) < 1e-9)
// Each screensaver start bakes a palette's three images only the first time, so the scrim cache
// stops growing. A canvas with no context counts the bakes.
let bakes = 0
globalThis.document = { createElement: () => (bakes++, { getContext: () => null }) }
gradientImages('neonPulse')
assert.equal(bakes, 3)
gradientImages('neonPulse')
assert.equal(bakes, 3)
delete globalThis.document

// The crop read back from autocrop's style is the one it was built from, including a trim padded
// taller than the image.
const back = (left, across, top, down) => {
  const r = trimmedLogo('u', { minX: 0, minY: 0, maxX: 0, maxY: 0 }, 1, 1, 100, 100)
  const at = (offset, size) => (size === 1 ? 0 : (offset / (1 - size)) * 100)
  r.style.backgroundSize = `${100 / across}% ${100 / down}%`
  r.style.backgroundPosition = `${at(left, across)}% ${at(top, down)}%`
  return logoCrop(r)
}
for (const c of [[0, 1, -0.06, 1.12], [0.1, 0.7, 0.05, 0.8], [0.2, 0.5, -0.02, 0.9]]) {
  const r = back(...c)
  assert.ok(Math.abs(r.left - c[0]) < 1e-9 && Math.abs(r.across - c[1]) < 1e-9 && Math.abs(r.top - c[2]) < 1e-9 && Math.abs(r.down - c[3]) < 1e-9, JSON.stringify([c, r]))
}

console.log('screensaver checks pass')
