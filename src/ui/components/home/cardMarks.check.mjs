import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

const stub = (src) => `data:text/javascript,${encodeURIComponent(src)}`
const STUBS = {
  // The admin's look and the card's answer listener, set and called by the checks below.
  'services/posterBadgesApi': stub("const NONE = []; export const posterBadgesFor = () => NONE; export const posterBadgesPerCorner = () => 2; export const posterLabelLook = () => globalThis.look ?? null; export const posterLabelsBase = () => ''; export const watchPosterBadges = (id, f) => { globalThis.answer = f; return () => {} }"),
}
registerHooks({
  resolve(spec, ctx, next) {
    const m = /\/(services\/posterBadgesApi)(\.js)?$/.exec(spec)
    if (m) return { url: STUBS[m[1]], shortCircuit: true }
    if (spec.startsWith('.') && !/\.m?js$/.test(spec)) spec += '.js'
    return next(spec, ctx)
  },
})
const { watchMarks } = await import('./cardMarks.js')

// A look that arrives while the card has no labels still redraws it, once.
delete globalThis.look
let redraws = 0
const watch = watchMarks({ raw: { Id: 'a' }, labelsId: 'a' }, () => redraws++)
globalThis.answer()
assert.equal(redraws, 0)
globalThis.look = { style: 'dark', opacity: 100, size: 'medium', shape: 'rounded' }
globalThis.answer()
globalThis.answer()
assert.equal(redraws, 1)
watch.stop()

console.log('cardMarks ok')
