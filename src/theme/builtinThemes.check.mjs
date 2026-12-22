// The built-in theme matches the Themes repo's builtin folder: node --conditions=browser src/theme/builtinThemes.check.mjs
// The copy is pinned into ./builtin by Themes/scripts/sync-builtins.sh, and scripts/builtinThemes.mjs
// writes it into builtinThemes.js. Without a Themes checkout next to this one, only the app's half runs.
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { stubUnloadable } from '../../scripts/stubUnloadable.mjs'

stubUnloadable()
const { glassTheme } = await import('./themeRegistry.js')
const { default: written } = await import('./builtinThemes.js')

const pinned = fileURLToPath(new URL('./builtin/', import.meta.url))
const names = readdirSync(pinned).filter((n) => n.endsWith('.theme.json')).sort()
assert.deepEqual(names, ['glass.theme.json'])

const raw = JSON.parse(readFileSync(pinned + names[0], 'utf8'))
assert.equal(raw.id, 'glass')
assert.deepEqual(written[raw.id], raw, 'builtinThemes.js has glass.theme.json as it is, run scripts/builtinThemes.mjs')
assert.equal(glassTheme.id, raw.id, 'glass loads from its copy')
assert.equal(glassTheme.colors.inputFocused, raw.colors.inputFocused, 'glass draws its copy\'s colors')

const source = fileURLToPath(new URL('../../../Themes/builtin/', import.meta.url))
if (existsSync(source)) {
  assert.deepEqual(readdirSync(source).filter((n) => n.endsWith('.theme.json')).sort(), names, 'the same built-ins as Themes')
  for (const name of names) {
    assert.equal(readFileSync(pinned + name, 'utf8'), readFileSync(source + name, 'utf8'), `${name} matches Themes/builtin, run its sync-builtins.sh`)
  }
} else {
  console.log('builtinThemes: no Themes checkout next to this one, so the copies were not compared.')
}
console.log('builtinThemes ok')