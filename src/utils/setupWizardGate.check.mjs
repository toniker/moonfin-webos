//   node --conditions=browser src/utils/setupWizardGate.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

registerHooks({
  resolve(spec, ctx, next) {
    if (/services\/storage$/.test(spec)) return { url: 'data:text/javascript,export const getFromStorage = () => null, saveToStorage = () => null', shortCircuit: true }
    return next(spec, ctx)
  },
})
const { beginRerun, noteAnsweredSettings, remainingSteps } = await import('./setupWizardGate.js')
const ALL = ['mediaBar', 'homeRows', 'detailStyle', 'tour']

assert.deepEqual(remainingSteps(), ALL)
noteAnsweredSettings(['navbarPosition', 'featuredBarStyle'])
assert.deepEqual(remainingSteps(), ['homeRows', 'detailStyle', 'tour'])

beginRerun()
assert.deepEqual(remainingSteps(), ALL)


console.log('setupWizardGate ok')
