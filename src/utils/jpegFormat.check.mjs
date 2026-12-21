import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

// helpers.js names its imports without extensions, which the bundler resolves and Node doesn't.
registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith('.') && !/\.(m?js|json)$/.test(spec)) spec += '.js'
    return next(spec, ctx)
  },
  load(url, ctx, next) {
    return next(url, url.endsWith('.json') ? { ...ctx, importAttributes: { type: 'json' } } : ctx)
  },
})
// Allow the server to negotiate WebP on the C5. Explicit requests still win.
const { getImageUrl } = await import('./helpers.js')
const S = 'http://jf'
for (const type of ['Backdrop','Backdrop/2','Thumb','Primary','Logo','Art','Disc']) {
  assert.equal(getImageUrl(S,'m',type,{maxWidth:1280,tag:'t'}), `http://jf/Items/m/Images/${type}?maxWidth=1280&tag=t`)
}
// A caller's own format wins.
assert.equal(getImageUrl(S, 'm', 'Backdrop', { format: 'Png' }), 'http://jf/Items/m/Images/Backdrop?format=Png')
console.log('jpegFormat ok')
