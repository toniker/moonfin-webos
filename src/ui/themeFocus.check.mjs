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

const initial = theme()
const key = themeColorKey()
assert.equal(initial.oled, 'subtle')
assert.equal(initial.focus, '#ffffffff')
assert.equal(initial.focusOnAccent, initial.focus)

// Retired appearance settings must not alter the fixed C5 theme.
settings.update({ focusBorderColor: '' })
assert.equal(theme(), initial)
settings.update({ focusBorderColor: '#ff9800' })
assert.equal(theme().focus, '#ffffffff')
assert.equal(theme().focusOnAccent, initial.focus)
settings.update({ focusBorderColor: '#ffffff' })
assert.equal(theme().onFocus, '#000000ff')

// Theme tokens and their key stay stable across unrelated settings writes.
settings.update({ homeRowsSpacing: 'compact' })
assert.equal(theme(), initial)
assert.equal(themeColorKey(), key)

console.log('themeFocus ok')