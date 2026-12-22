// Self-check for subtitleCanvas.js: node src/pages/Player/subtitleCanvas.check.mjs
// The expected numbers are at 1080p.
import assert from 'node:assert/strict'
import { register } from 'node:module'

register(
  'data:text/javascript,' +
    encodeURIComponent(`export async function resolve(spec, ctx, next) {
  if (spec.startsWith('.') && !/\\.m?js$/.test(spec)) return next(spec + '.js', ctx)
  return next(spec, ctx)
}`)
)

const { cssColor, subtitleLook, overlayPlace, parseCue, wrapRuns } = await import('./subtitleCanvas.js')
const { defaultSettings: defaults } = await import('../../context/defaultSettings.js')

assert.equal(cssColor('#00000080', 100), 'rgba(0, 0, 0, 0.502)')
assert.equal(cssColor('#ffffff', 50), 'rgba(255, 255, 255, 0.5)')
const look = subtitleLook({ ...defaults, subtitleSize: 'large', subtitleDropShadow: true, subtitleStrokeWidth: 0 })
assert.equal(look.size, 52)
assert.equal(look.stroke, 2, 'a stroke width of 0 falls back to 100')
assert.equal(look.blur, 5.2)
assert.deepEqual(look.drop, { offset: 2.08, blur: 2.08, color: 'rgba(0, 0, 0, 0.8)' })
const sec = subtitleLook({ ...defaults, secondarySubtitleSize: 30, secondarySubtitleColor: '#ffff00' }, true)
assert.equal(sec.size, 30)
assert.equal(sec.color, 'rgba(255, 255, 0, 1)')
assert.equal(subtitleLook({ ...defaults }, false, 'ja').jp, true)
assert.equal(subtitleLook({ ...defaults }, false, 'en').jp, false)
assert.equal(overlayPlace({ ...defaults }).bottom, 972)
assert.equal(overlayPlace({ ...defaults, subtitlePosition: 'middle', subtitleOpacity: 60 }).alpha, 0.6)
assert.equal(overlayPlace({ ...defaults, subtitleOpacity: 0 }).alpha, 1, '0 reads as full')
assert.equal(Math.round(overlayPlace({ ...defaults, subtitlePosition: 'absolute', subtitlePositionAbsolute: 50 }).bottom), 540)
assert.equal(Math.round(overlayPlace({ ...defaults, secondarySubtitleOffset: 12 }, true).bottom), 929)

assert.deepEqual(parseCue('[high]\n<i>Frederator!</i>'), [[{ text: '[high]', italic: false, bold: false }], [{ text: 'Frederator!', italic: true, bold: false }]])
assert.deepEqual(parseCue('{\\an8}a\\Nb &amp; c'), [[{ text: 'a', italic: false, bold: false }], [{ text: 'b & c', italic: false, bold: false }]])
assert.deepEqual(parseCue('<font color="#ff0">x</font>'), [[{ text: 'x', italic: false, bold: false }]])

const measure = (s) => s.length * 10
const lines = wrapRuns([{ text: 'aaaa bbbb cccc', italic: false, bold: false }], measure, 95)
assert.deepEqual(lines.map((l) => [l.segs.map((s) => s.text).join(''), l.w]), [['aaaa bbbb', 90], ['cccc', 40]])
const mixed = wrapRuns([{ text: 'one ', italic: false, bold: false }, { text: 'two', italic: true, bold: false }], measure, 500)[0]
assert.deepEqual(mixed.segs.map((s) => [s.text, s.x, s.italic]), [['one ', 0, false], ['two', 40, true]])

console.log('subtitleCanvas ok')
