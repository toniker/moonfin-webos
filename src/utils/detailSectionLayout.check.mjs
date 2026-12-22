// Self-check that the section editor matches the active Details screens:
// node src/utils/detailSectionLayout.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith('.') && !/\.m?js$/.test(spec)) spec += '.js'
    return next(spec, ctx)
  },
})
const { offeredSections } = await import('./detailSectionLayout.js')

const offers = (style, id, seerr = true) => offeredSections(style, seerr).some((s) => s.id === id)
const active = offeredSections('v4', true)
const sections = (list) => list.map((s) => s.id)
assert.deepEqual(sections(offeredSections('v9', true)), sections(active), 'old saved styles use the active section set')
assert.deepEqual(sections(offeredSections('v2', true)), sections(active), 'Modern fallbacks use the same section set')

assert.ok(offers('v4', 'cast') && offers('v4', 'mediaInfo') && offers('v4', 'playlistOrder'))
assert.ok(offers('v4', 'versionBadge') && offers('v4', 'upNext') && offers('v4', 'moreEpisodes'), 'Modern-only fallbacks keep their section switches')
assert.ok(!offers('v4', 'poster'), 'the removed Classic poster switch is not offered')
assert.ok(!offers('v4', 'seerrCollection', false), 'a server without Seerr lists no Seerr switch')
assert.ok(offers('v4', 'seerrCollection'), 'Modern fallback keeps the Seerr collection switch')

console.log('detail sections ok')
