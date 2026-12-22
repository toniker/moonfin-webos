import assert from 'node:assert/strict'
import { flowWrap } from './ratingsLayout.js'

const near = (a, b) => assert.ok(Math.abs(a - b) < 0.05, `${a} is not ${b}`)
const z = 0.83
const line = flowWrap(
  [
    { k: 'r', w: 504, h: 33.2, ml: 5 * z, mr: 5 * z, mb: 6 * z },
    { k: 's1', w: 10, h: 10 },
    { k: 'y', w: 36, h: 27 },
    { k: 's2', w: 10, h: 10 },
    { k: 'e', w: 132, h: 27 },
  ],
  883.2,
  10,
  6,
)
const at = Object.fromEntries(line.items.map((p) => [p.k, p]))
near(at.r.x, -0.85)
near(at.s1.x, 512.3)
near(at.y.x, 532.3)
near(at.e.x, 598.3)
near(at.r.y, 0)
near(at.y.y, 2.59)
near(at.s1.y, 11.09)
assert.equal(line.lines, 1)
near(line.h, 32.18)

const wrapped = flowWrap([{ w: 600, h: 27 }, { w: 10, h: 10 }, { w: 280, h: 27 }], 883.2, 10, 6)
assert.equal(wrapped.lines, 2)
near(wrapped.items[1].x, 610)
near(wrapped.items[2].x, 0)
near(wrapped.items[2].y, 33)
near(wrapped.h, 60)
assert.equal(flowWrap([{ w: 2000, h: 27 }], 883.2, 10, 6).lines, 1)
assert.deepEqual(flowWrap([], 883.2, 10, 6), { items: [], w: 0, h: 0, lines: 0 })
console.log('ratingsLayout ok')
