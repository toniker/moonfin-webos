// The settings previews draw the player's seek bar in the theme's range colors.
//   node --conditions=browser src/ui/components/previews/palette.check.mjs
import assert from 'node:assert/strict'
import { stubUnloadable } from '../../../../scripts/stubUnloadable.mjs'

stubUnloadable()
const { previewPalette } = await import('./palette.js')
const { glassTheme } = await import('../../../theme/themeRegistry.js')

const c = glassTheme.colors
const t = previewPalette({})
// The registry writes #AARRGGBB, the palette #rrggbbaa.
const rgba = (hex) => (hex.length === 7 ? hex + 'ff' : '#' + hex.slice(3) + hex.slice(1, 3)).toLowerCase()
assert.deepEqual([t.rangeTrack, t.rangeProgress, t.rangeThumb], [c.rangeTrack, c.rangeProgress, c.rangeThumb].map(rgba))
// The Focus Color setting reaches the preview's focus color.
assert.equal(previewPalette({ focusBorderColor: '#ff0000' }).focusBorderColor, '#ff0000ff')

console.log('palette ok')