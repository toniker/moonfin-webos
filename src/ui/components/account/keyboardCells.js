// The overlay keyboard's layout, as plain data for ui/components/Keyboard.jsx: the panel, every
// key in its resting and its selected look, the chips, the hints and the popup. Keys are kept by
// cell ('row-col'), so a key press only swaps which cell draws selected.
// `measure(text, size, weight, spacing)` is look.js textWidth.
import $L from '../../../services/i18n.js'
import { keyBoxes, alternatesFor } from './keyboardLayouts.js'

const URL_CHIPS = ['https://', 'http://', 'www.', 'jellyfin', '.com', '.org', '.net', ':8096', '/']
const EMAIL_CHIPS = ['@gmail.com', '@outlook.com', '@icloud.com', '@yahoo.com', '.com', '.']

// Docked places keys by cell, on grids 1648 px wide (528 for the number pad).
const DOCK = { columns: [[0, 72], [96, 52], [152, 52], [208, 52], [264, 52], [320, 52], [376, 52], [432, 52], [488, 52], [544, 52], [600, 52], [676, 148]], scale: 2, step: 108, h: 96, gridH: 420, contentW: 1648 }
const PAD = { columns: [[0, 84], [90, 84], [180, 84]], scale: 2, step: 108, h: 96, gridH: 528, contentW: 528 }
const RAIL = { MODE_LOWER: 'abc', MODE_UPPER: 'ABC', MODE_NUM: '123' }
const LINE_ICON = { BACKSPACE: 1, CURSORL: 1, CURSORR: 1, PASTE: 1 }
const NONE = '#00000000'

// Where a step up or down lands. Cells still holding the same key are passed over.
export const rowAfter = (layout, row, col, dRow) => {
  const key = layout[row][Math.min(col, layout[row].length - 1)]
  let next = row + dRow
  while (next >= 0 && next < layout.length && layout[next][Math.min(col, layout[next].length - 1)] === key) next += dRow
  return next
}
// Where a step along a row lands, the next cell holding a different key, wrapping around the row.
export const colAfter = (line, col, dCol) => {
  let next = col
  do {
    next = (next + dCol + line.length) % line.length
  } while (line[next] === line[col] && next !== col)
  return next
}

// The cell a selection at row, col draws in: Docked's keys span cells, so it's the span's first.
export const cellAt = (layout, row, col) => {
  if (row < 0) return ''
  const box = keyBoxes(layout).find((b) => row >= b.row && row <= b.lastRow && col >= b.col && col <= b.lastCol)
  return box ? `${box.row}-${box.col}` : ''
}

// The chips over the keys for the session's purpose.
export const chipsFor = (s, text, suggestions, revealed) => {
  if (!s) return []
  const purpose = s.purpose || 'text'
  if (purpose === 'url') {
    const query = text.toLowerCase()
    const recents = (s.recents || [])
      .filter((e) => !query || (e.toLowerCase().indexOf(query) >= 0 && e !== text))
      .slice(0, 5)
      .map((value) => ({ value, replaceOnTap: true }))
    return recents.concat(URL_CHIPS.map((value) => ({ value })))
  }
  if (purpose === 'email') return EMAIL_CHIPS.map((value) => ({ value }))
  if (purpose === 'username') return (s.recents || []).slice(0, 5).map((value) => ({ value, submitOnTap: true }))
  if (purpose === 'search') return (text ? suggestions : (s.recents || []).slice(0, 5)).map((value) => ({ value, submitOnTap: true }))
  if (s.password && purpose !== 'numeric') return [{ value: revealed ? $L('Hide password') : $L('Show password'), reveal: true }]
  return []
}

// The panel or dock behind the keys, with what sits above the keys.
export const frameFor = ({ numberPad, hasChips, p }) => {
  const g = numberPad ? PAD : DOCK
  const sugg = hasChips ? 76 : 0
  const contentH = 80 + sugg + 32 + g.gridH
  const h = contentH + 88 + 1
  const top = 1080 - h
  const x = (1920 - g.contentW) / 2
  return { show: 1, glow: p.accentGlow, glowBlur: 60, glowY: 24, top, h, x, w: g.contentW, echoY: top + 1 + 44, suggY: top + 1 + 44 + 100, gridY: top + 1 + 44 + 80 + sugg + 32 }
}

// Every key, by cell, as { idle, sel }: its look at rest and while selected.
export const cellsFor = (ctx) => {
  const { layout, frame: f, p, fonts, high } = ctx
  const keys = []
  const map = {}
  const g = ctx.numberPad ? PAD : DOCK
  const mode = ctx.numericPage ? 'MODE_NUM' : ctx.shifted ? 'MODE_UPPER' : 'MODE_LOWER'
  const lastCol = layout[0].length - 1
  keyBoxes(layout).forEach((box) => {
    const left = g.columns[box.col][0] * g.scale
    const last = g.columns[box.lastCol]
    const w = (last[0] + last[1]) * g.scale - left
    const top = box.row * g.step
    const h = box.lastRow * g.step + g.h - top
    let kind = 'cell'
    if (!ctx.numberPad) {
      if (box.col === 0) kind = 'rail'
      else if (box.col === lastCol) kind = 'action'
      else if (box.key === 'SPACE') kind = 'space'
    }
    const label = box.key
    const done = label === 'DONE'
    const doneAction = done && kind === 'action'
    const make = (selected) => {
      const c = { x: f.x + left, y: f.gridY + top, w, h, r: kind === 'rail' || kind === 'space' ? 24 : 28, scale: 1 }
      c.fill = NONE
      if (selected) c.fill = p.accent
      else if (doneAction) c.fill = p.accentSoft
      else if (kind === 'rail' && label === mode) c.fill = '#ffffff12'
      else if (kind === 'action') c.fill = '#ffffff0d'
      c.border = 0
      c.borderColor = NONE
      if (!selected && doneAction) {
        c.border = 2
        c.borderColor = p.accentLine
      } else if (!selected && kind === 'space') {
        c.border = 2
        c.borderColor = '#ffffff1a'
      }
      c.ring = selected ? p.accentRing : ''
      c.glow = selected && high ? p.accentGlow : ''
      let color = '#ffffffd1'
      let size = 42
      let font = fonts.regular
      if (kind === 'rail') {
        color = label === mode ? '#ffffff' : '#ffffff73'
        size = 28
        font = label === mode ? fonts.bold : fonts.medium
      } else if (kind === 'space') {
        color = '#ffffff73'
        size = 26
      } else if (kind === 'action') {
        color = done ? p.accentText : '#ffffffc7'
        size = 26
        font = done ? fonts.bold : fonts.medium
      } else if (label.length > 1) color = '#ffffffb3'
      else if (done) color = p.accentText
      if (selected) {
        color = p.accentInk
        font = fonts.bold
      }
      c.color = color
      c.size = size
      c.font = font
      c.ls = kind === 'rail' ? 0.6 : kind === 'space' ? 0.8 : 0
      c.label = ''
      c.icon = ''
      c.iconSize = 40
      if (kind === 'action') {
        c.icon = done ? (ctx.search ? 'kbl_search' : 'kbl_check') : 'kbl_backspace'
        c.iconSize = 48
        c.label = done ? (ctx.search ? $L('Search') : $L('Done')) : $L('Delete')
        c.iconY = (h - 97) / 2
        c.labelY = c.iconY + 64
      } else if (RAIL[label]) c.label = RAIL[label]
      else if (label === 'SPACE') c.label = $L('space')
      else if (label === 'DONE') c.icon = 'kbl_check'
      else if (LINE_ICON[label]) c.icon = 'kbl_' + label.toLowerCase()
      else c.label = label
      if (kind !== 'action') {
        c.iconY = (h - c.iconSize) / 2
        c.labelY = (h - 33) / 2
      }
      c.z = selected ? 2 : 1
      c.dot = alternatesFor(label) && !selected ? 1 : 0
      c.dotX = w / 2 - 3
      c.dotY = h - 18
      c.dotColor = '#ffffff3d'
      return c
    }
    const k = `${box.row}-${box.col}`
    keys.push(k)
    map[k] = { label, idle: make(false), sel: make(true) }
  })
  return { keys, map }
}

// Docked's typed line: the text either side of the caret and the rest of a chip it starts.
export const echoFor = ({ session: s, text, cursor, revealed, chips, frame, numberPad, measure }) => {
  const shown = s.password && !revealed ? text.replace(/[\s\S]/g, '•') : text
  const before = shown.slice(0, cursor)
  const after = shown.slice(cursor)
  let ghost = ''
  if (!s.password && !after && shown) {
    const typed = shown.toLowerCase()
    const match = chips.find((chip) => (chip.submitOnTap || chip.replaceOnTap) && chip.value.length > shown.length && chip.value.toLowerCase().indexOf(typed) === 0)
    if (match) ghost = match.value.slice(shown.length)
  }
  const hintsW = numberPad ? 0 : 376 + 32
  const room = frame.w - hintsW
  const beforeW = measure(before, 60, 'regular', -0.6)
  const afterW = measure(after, 60, 'regular', -0.6)
  const lineW = beforeW + 12 + afterW
  // A line too long for the row keeps its end in view.
  const shift = Math.max(0, lineW - room)
  return { shown, before, after, ghost, x: -shift, caretX: -shift + beforeW + 4, afterX: -shift + beforeW + 12, ghostX: -shift + lineW, room }
}

// The key hints over the docked keys: hold for accents and close.
export const hintsFor = ({ numberPad, frame: f, measure }) => {
  if (numberPad) return []
  const right = f.x + f.w
  const closeW = 44 + 14 + measure($L('close'), 23)
  const accentsW = 49 + 14 + measure($L('hold for accents'), 23)
  const closeX = right - closeW
  const accentsX = closeX - 32 - accentsW
  return [
    { k: 'ok', x: accentsX, y: f.echoY + 22, cap: 'OK', capW: 49, text: $L('hold for accents'), color: '#ffffff80' },
    { k: 'close', x: closeX, y: f.echoY + 22, cap: '', capW: 44, text: $L('close'), color: '#ffffff80' },
  ]
}

// Docked's chips bold the part that matches the typed text.
export const chipCellsFor = ({ chips, frame: f, p, fonts, typed, measure }) => {
  const keys = []
  const map = {}
  const add = (i, value, idle, sel) => {
    const k = `${i}-${value}`
    keys.push(k)
    map[k] = { i, idle, sel }
  }
  let x = f.x - 20
  chips.forEach((chip, i) => {
    const w = measure(chip.value, 30) + 40
    const at = typed ? chip.value.toLowerCase().indexOf(typed) : -1
    const base = {
      x, y: f.suggY, w, h: 56, r: 28, text: chip.value, size: 30, font: fonts.regular, textY: 11.5, textX: 20, maxW: 0,
      matchX: at >= 0 ? 20 + measure(chip.value.slice(0, at), 30) : 0, match: at >= 0 ? chip.value.slice(at, at + typed.length) : '',
      border: 0, borderColor: NONE, icon: 0,
    }
    add(i, chip.value, { ...base, fill: NONE, color: '#ffffff80', matchColor: '#fffffff2' }, { ...base, fill: p.accent, color: p.accentInk, matchColor: p.accentInk })
    x += w + 16
  })
  return { keys, map }
}

// Hold OK on a key with accents to open a row of choices above that key.
export const popupCellsFor = ({ pop, key, p, fonts, measure }) => {
  const bw = 1
  const cells = []
  // Shifted to stay on screen.
  const place = (w, h) => ({
    x: Math.max(16 - key.x, Math.min(1920 - 16 - w - key.x, key.w / 2 - w / 2)),
    y: key.h - 108 - h,
  })
  const panel = (at, w, h) => ({
    k: 'panel', x: at.x, y: at.y, w, h, r: 28, fill: '#1c1e24fa', text: '', check: 0,
    border: bw, borderColor: '#ffffff17', shadow: 1, glow: null,
  })
  const widths = pop.options.map((o) => Math.max(72, measure(o, 36, 'medium') + 24))
  const w = widths.reduce((a, b) => a + b, 0) + (widths.length - 1) * 12 + 32 + 2 * bw
  const h = 72 + 32 + 2 * bw
  const at = place(w, h)
  cells.push(panel(at, w, h))
  let ox = at.x + bw + 16
  pop.options.forEach((opt, i) => {
    const selected = i === pop.index
    cells.push({
      k: `${i}${opt}`,
      i,
      x: ox,
      y: at.y + bw + 16,
      w: widths[i],
      h: 72,
      r: 20,
      fill: selected ? p.accent : NONE,
      color: selected ? p.accentInk : '#ffffffdb',
      border: 0,
      borderColor: NONE,
      glow: null,
      text: opt,
      size: 36,
      font: fonts.medium,
      textX: widths[i] / 2,
      center: 1,
      check: 0,
    })
    ox += widths[i] + 12
  })
  return { x: key.x, y: key.y, w: key.w, h: key.h, scale: key.scale, cells }
}
