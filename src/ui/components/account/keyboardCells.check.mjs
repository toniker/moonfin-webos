// node --conditions=browser src/ui/components/account/keyboardCells.check.mjs
import assert from 'node:assert/strict'

const { cellAt, cellsFor, colAfter, frameFor, popupCellsFor, rowAfter } = await import('./keyboardCells.js')
const { DOCKED_NUMERIC_LAYOUT, NUMBER_PAD_LAYOUT, dockedFor } = await import('./keyboardLayouts.js')
const { getKeyboardStyleOptions } = await import('./keyboardStyles.js')

const c = '#808080ff'
const p = {
  accent: c, accentInk: c, accentText: c, accentSoft: c, accentLine: c, accentRing: c, accentGlow: c,
}
const fonts = { regular: 'r', medium: 'm', bold: 'b' }
const measure = (t, size) => String(t).length * size * 0.5
const lay = (layout, numberPad = false) => {
  const frame = frameFor({ numberPad, hasChips: false, p })
  return { frame, cells: cellsFor({ numberPad, numericPage: false, shifted: false, layout, frame, p, search: false, fonts, high: true }) }
}

// Docked: Delete and Done span rows, so a step down from Delete passes its own cells, and a
// selection anywhere in a span draws in the span's first cell.
const docked = dockedFor('qwerty', false)
const last = docked[0].length - 1
assert.equal(docked[0][last], docked[1][last])
assert.ok(rowAfter(docked, 0, last, 1) > 1)
assert.equal(cellAt(docked, 1, last), `0-${last}`)
assert.equal(colAfter(['a', 'b', 'b', 'c'], 1, 1), 3)

// Docked is the only selectable style, and style cycling is absent from its keys.
assert.deepEqual(getKeyboardStyleOptions().map(({ value }) => value), ['docked'])
assert.ok(docked.flat().every((key) => key !== 'IME'))
assert.ok(DOCKED_NUMERIC_LAYOUT.flat().every((key) => key !== 'IME'))

// The accent popup stays over the key at the same location.
const d = lay(docked)
const s = d.cells.map['1-2']
assert.equal(s.label, 's')
const acc = popupCellsFor({ pop: { options: ['s', 'ß', 'ś', 'š'], index: 0 }, key: s.sel, p, fonts, measure })
const panel = acc.cells[0]
assert.deepEqual([acc.x + panel.x, acc.y + panel.y, panel.w, panel.h], [313, 606, 358, 106])
assert.deepEqual([acc.x + acc.cells[1].x, acc.y + acc.cells[1].y], [330, 623])

// PIN and port entry retain the compact numeric pad.
const numeric = lay(NUMBER_PAD_LAYOUT, true)
assert.equal(Object.keys(numeric.cells.map).length, 15)
console.log('keyboardCells ok')
