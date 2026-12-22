// Focus inks and the theme color key: node --conditions=browser src/ui/themeFocus.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { fileURLToPath } from 'node:url'
import { stubUnloadable } from '../../scripts/stubUnloadable.mjs'

stubUnloadable()
const storage = fileURLToPath(new URL('../services/storage.js', import.meta.url))
registerHooks({
  load(url, ctx, next) {
    if (url.startsWith('file:') && fileURLToPath(url) === storage) {
      return { format: 'module', shortCircuit: true, source: 'export const getFromStorage = async () => null\nexport const saveToStorage = async () => true' }
    }
    return next(url, ctx)
  },
})

const settings = await import('../state/settings.js')
const { theme, themeColorKey } = await import('./theme.js')

// Glass rings in white, which already stands apart from its blue accent.
settings.update({ focusBorderColor: '' })
const t = theme()
assert.equal(t.focus, '#ffffffff')
assert.equal(t.focusOnAccent, t.focus)
// A Focus Color set apart from the accent is kept, and its ink follows its brightness.
settings.update({ focusBorderColor: '#ff9800' })
assert.equal(theme().focusOnAccent, '#ff9800ff')
settings.update({ focusBorderColor: '#ffffff' })
assert.equal(theme().onFocus, '#000000ff')

// A setting that isn't a color rebuilds theme() but leaves the key alone. A focus color moves it.
const before = theme()
const key = themeColorKey()
settings.update({ homeRowsSpacing: 'compact' })
assert.notEqual(theme(), before)
assert.equal(themeColorKey(), key)
settings.update({ focusBorderColor: '#ff9800' })
assert.notEqual(themeColorKey(), key)

console.log('themeFocus ok')