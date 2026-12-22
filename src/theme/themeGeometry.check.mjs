// Theme geometry: node --conditions=browser src/theme/themeGeometry.check.mjs
// Glass draws the card focus, nav fills and detail scrims it drew before.
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { fileURLToPath } from 'node:url'
import { stubUnloadable } from '../../scripts/stubUnloadable.mjs'

stubUnloadable()
const storage = fileURLToPath(new URL('../services/storage.js', import.meta.url))
registerHooks({
  load(url, ctx, next) {
    if (url.startsWith('file:') && fileURLToPath(url) === storage) {
      return { format: 'module', shortCircuit: true, source: 'export const getFromStorage = async () => null; export const saveToStorage = async () => true' }
    }
    return next(url, ctx)
  },
})

const settings = await import('../state/settings.js')
const { theme, navSurfaceFill, navSurfacePanel } = await import('../ui/theme.js')
const { alphaHex } = await import('../ui/themeColor.js')
const { previewPalette } = await import('../ui/components/previews/palette.js')

settings.update({ focusBorderColor: '', navbarColor: 'gray', navbarOpacity: 50, cardFocusZoom: true })
const t = theme()
assert.equal(t.id, 'glass')
assert.equal(t.navSurface, 'transparent')
// Glass frosts its nav pill, and the settings preview draws the same one.
assert.equal(t.navPill.fill, '#ffffff14')
assert.deepEqual(previewPalette(settings.all()).navPill, t.navPill)
// The card focus glows around the focused card.
assert.equal(t.cardFocusEffect, 'glow')
assert.ok(t.cardGlow.length > 0)
// colors.scrim's RGB tints every detail scrim, at each site's own alpha.
assert.equal(t.scrimRgb, '6, 8, 16')
for (const a of [0, 0.16, 0.32, 0.4, 0.64, 0.8, 0.5, 0.75, 1]) assert.equal(t.scrimA(a), t.scrim.slice(0, 7) + alphaHex(a))

// navSurface: solid is the Navbar Color at its opacity, translucent the same at 70 percent of that
// alpha, transparent no fill and glass the frosted fill.
assert.equal(navSurfaceFill('solid', '#4a148cff'), '#4a148cff')
assert.equal(navSurfacePanel('glass', '#00000000'), '#14141400')

console.log('themeGeometry ok')