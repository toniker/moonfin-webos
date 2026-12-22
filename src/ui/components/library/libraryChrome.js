// The Modern Library header at 1920 by 1080: every focusable control as a ChromeControl model,
// the plain text and panels around them, and where the focused item's details and the grid start.
import $L from '../../../services/i18n.js'
import { LETTERS } from '../../../utils/gridChrome.js'
import { textWidth } from './measure.js'
import { uiFont } from '../../text.js'
import { hex } from '../../themeColor.js'
import { rgba, theme } from '../../theme.js'

const SIDE = 87
const INFO_H = 152

// The theme's colors, set from the theme each time the header is laid out.
let C

// A bound border object reaches the renderer as it is, so its color goes in as the renderer's number.
export { hex as colorNum }
const ringOf = (w, color) => ({ w, color: hex(color) })

// A round-cornered button in the Modern bar.
const iconButton = (id, icon, x, y, group, ms, extra) => ({
  id, group, kind: 'button', x, y, w: 66, h: 66, r: 16, ms,
  fill: C.text, icon, ix: 18.5, iy: 18.5, isz: 29, iconOff: C.os(0.5), inkOn: C.ink, iconAlpha: 1,
  ...extra,
})

// The search field, a frosted pill with the glyph inside and a ring on focus.
const searchField = (x, y, w, query, group, ms, extra) => ({
  id: 'search', group, kind: 'search', x, y, w, h: 66, r: 33, ms,
  base: C.field, ring: true, ringBorder: ringOf(3, C.focus),
  icon: 'lib_search', ix: 20, iy: 19, isz: 28, iconOff: C.text, inkOn: C.text, iconAlpha: 1,
  label: query || $L('Search this library...'), lfont: uiFont(), lsize: 25, lx: 61, ly: 16.5, lh: 33, lmax: w - 84,
  labelOff: query ? C.text : C.os(0.62), labelOn: query ? C.text : C.os(0.62),
  ...extra,
})

// A letter of the jump strip, bare until focus outlines it in the accent.
const letterButton = (letter, x, y, group, ms, extra) => ({
  id: 'L-' + letter, group, kind: 'letter', letter, x, y, w: 44, h: 44, r: 6, ms,
  ring: true, ringBorder: ringOf(1, C.accent),
  label: letter, lfont: uiFont('medium'), lfontOn: uiFont('bold'), lsize: 22, lh: 44, ly: 0,
  lx: (44 - textWidth(letter, 22, 'medium')) / 2, lmax: 44,
  labelOff: C.os(0.85), labelOn: C.accent,
  ...extra,
})

const letterStrip = (x0, y, group, ms, extra) =>
  LETTERS.map((l, i) => letterButton(l, x0 + i * 44, y, group, ms, extra))

// The Modern bar's labeled control: icon, name, what it's set to and, for the sort,
// which way it runs.
const pill = (p, x, y, ms, extra) => {
  const labelW = textWidth(p.label, 22, 'bold')
  const valueW = Math.min(240, textWidth(p.value || '', 22))
  let w = 3 + 18 + 28 + 10 + labelW
  const vx = w + 10
  if (p.value) w = vx + valueW
  const ax = w + 10
  if (p.arrow) w = ax + 22
  w += 22 + 3
  return {
    id: p.id, group: 'bar', kind: 'pill', x, y, w: Math.ceil(w), h: 66, r: 16, ms,
    fill: C.text, icon: p.icon, ix: 21, iy: 19, isz: 28, iconOff: C.text, inkOn: C.ink, iconAlpha: 0.7,
    label: p.label, lfont: uiFont('bold'), lsize: 22, lx: 59, ly: 20.5, lh: 25, lmax: labelW + 40, labelOff: C.text, labelOn: C.ink,
    value: p.value, vfont: uiFont(), vsize: 22, vx, vy: 20.5, vmax: 240, valueOff: C.text, valueAlpha: 0.65,
    arrow: p.arrow, ax, ay: 22, asz: 22, arrowOff: C.text,
    ...extra,
  }
}

// The title and item count, or the folder path in a folder view.
const titleBlock = (s, x0, y0, ms) => {
  const out = { controls: [], texts: [] }
  const count = s.count > 0 ? $L('{count} items').replace('{count}', s.count) : ''
  if (!s.crumbs || !s.crumbs.length) {
    const tw = textWidth(s.title, 38, s.titleFace || 'regular', s.titleSpacing || 0)
    out.texts.push({ k: 'title', text: s.title, x: x0, y: y0, size: 38, lh: 33, font: s.titleFont, color: C.text, max: s.titleMax })
    if (count) {
      out.texts.push({ k: 'count', text: count, x: x0 + Math.min(tw, s.titleMax) + 17, y: y0 + 7, size: 17, lh: 33, font: uiFont(), color: C.os(0.4) })
    }
    return out
  }
  // The path: the library, then each folder, the open one as plain text.
  let x = x0
  const mid = y0 + 16
  const crumbButton = (name, depth) => {
    const w = textWidth(name, 26, 'bold') + 16 + 2
    const c = {
      id: 'crumb-' + depth, group: 'crumbs', kind: 'crumb', depth, x, y: mid - 19, w, h: 38, r: 6, ms,
      fill: C.os(0.08), ring: true, ringBorder: ringOf(1, C.accent),
      label: name, lfont: s.crumbFonts[depth] || uiFont('bold'), lsize: 26, lx: 9, ly: 4, lh: 30, lmax: w,
      labelOff: C.os(0.6), labelOn: C.text,
    }
    out.controls.push(c)
    x += w
  }
  crumbButton(s.rootName, 0)
  s.crumbs.forEach((f, i) => {
    out.texts.push({ k: 'sep' + i, text: '›', x: x + 4, y: mid - 17, size: 28, lh: 33, font: uiFont(), color: C.os(0.3) })
    x += 4 + textWidth('›', 28) + 4
    if (i < s.crumbs.length - 1) crumbButton(f.name, i + 1)
    else {
      out.texts.push({ k: 'cur', text: f.name, x: x + 8, y: mid - 19, size: 32, lh: 38, font: f.font || uiFont('bold'), color: C.text })
      x += 16 + textWidth(f.name, 32, 'bold')
    }
  })
  if (count) {
    out.texts.push({ k: 'count', text: count, x: x + 17, y: mid - 16, size: 17, lh: 33, font: uiFont(), color: C.os(0.4) })
    x += 17 + textWidth(count, 17)
  }
  return out
}

// s: { title, titleFont, count, crumbs, rootName, crumbFonts, query, info, letters,
//      group, shuffle, show, settings, sortLabel, ascending, groupLabel, showLabel, ms,
//      titleFace (the face the title measures in, when it isn't the body's), titleSpacing }
const layout = (s) => {
  const ms = s.ms || 0
  const arrow = s.ascending ? 'lib_arrow_up' : 'lib_arrow_down'
  const out = { controls: [], texts: [], boxes: [], infoX: SIDE, infoY: -1, gridX: SIDE, gridTop: 0, gridW: 1920 - 2 * SIDE }
  const title = titleBlock({ ...s, titleMax: 1746 - 200 }, SIDE, 24, ms)
  out.controls.push(...title.controls.map((c) => ({ ...c, next: { down: '@bar' } })))
  out.texts.push(...title.texts)
  out.boxes.push({ k: 'bar', x: SIDE, y: 76, w: 1746, h: 82, r: 24, color: C.field })
  const down = s.letters ? 'L-#' : 'out'
  const pills = [{ id: 'sort', icon: 'lib_sort', label: $L('Sort By'), value: s.sortLabel, arrow }]
  if (s.group) pills.push({ id: 'group', icon: 'lib_group', label: $L('Group By'), value: s.groupLabel })
  if (s.show) pills.push({ id: 'show', icon: 'lib_show', label: $L('Show'), value: s.showLabel })
  const built = pills.map((p) => pill(p, 0, 84, ms, { next: { down } }))
  const tail = []
  if (s.shuffle) tail.push(iconButton('shuffle', 'lib_shuffle', 0, 84, 'bar', ms, { next: { down } }))
  if (s.settings) tail.push(iconButton('settings', 'lib_settings', 0, 84, 'bar', ms, { next: { down } }))
  const controls = built.concat(tail)
  const controlsW = controls.reduce((a, c) => a + c.w, 0) + 6 * (controls.length - 1)
  const searchW = 1730 - 66 - 6 - 1 - 6 - 6 - 6 - 1 - 6 - 6 - controlsW
  out.controls.push(iconButton('home', 'lib_home', 95, 84, 'bar', ms, { next: { down } }))
  out.boxes.push({ k: 'div1', x: 167, y: 97, w: 1, h: 40, color: C.os(0.1) })
  out.controls.push(searchField(180, 84, searchW, s.query, 'bar', ms, { next: { down } }))
  out.boxes.push({ k: 'div2', x: 180 + searchW + 6, y: 97, w: 1, h: 40, color: C.os(0.1) })
  let x = 180 + searchW + 6 + 1 + 6 + 6
  controls.forEach((c) => {
    c.x = x
    x += c.w + 6
  })
  out.controls.push(...controls)
  let y = 172
  out.infoY = s.info ? y + 3 : -1
  if (s.info) y += INFO_H
  if (s.letters) {
    out.controls.push(...letterStrip(SIDE, y + 12, 'letters', ms, { next: { up: '@bar', down: 'out' } }))
    y += 70
  }
  out.gridTop = y
  return out
}

// Accent titles put the title in the accent and the count and captions in accentSecondary, and the
// theme's title spacing and text glow reach the title. An edge-glow theme gives focused controls an
// accent-tinted fill and a ring in the focus color, with accentSecondary icons and labels.
const themed = (out, s, t) => {
  out.texts.forEach((x) => {
    if (x.k === 'title') {
      if (t.accentTitles) x.color = t.accent
      if (s.titleSpacing) x.spacing = s.titleSpacing
      if (t.titleGlow) x.shadow = t.titleGlow
    } else if ((x.k === 'count' || x.k === 'caption') && t.accentTitles) x.color = t.accentSecondary
  })
  if (!t.edgeGlow) return out
  const ink = t.accentSecondary
  out.controls.forEach((c) => {
    if (c.kind === 'search') return
    const edge = c.kind === 'letter' || c.kind === 'crumb' ? ringOf(c.ringBorder.w, C.accent) : ringOf(t.edgeRingW, t.focus)
    Object.assign(c, { fill: t.accentA(0.15), ring: true, ringBorder: edge })
    if (c.kind === 'button') Object.assign(c, { iconOff: ink, inkOn: ink })
    if (c.kind === 'pill') Object.assign(c, { labelOn: ink, inkOn: ink, valueOff: ink })
  })
  return out
}

// The letters and crumbs outline in the accent, and the search field rings in the focus color. Text
// is the theme's foreground, the bar and field sit on its surface, and a focused button or pill
// fills with the foreground in background-colored ink.
export const libraryChrome = (s, t = theme()) => {
  C = {
    accent: t.accent, focus: t.focus, text: t.onSurface, os: t.os, ink: t.background,
    field: rgba(t.surface, 0.72),
  }
  return themed(layout(s), s, t)
}
