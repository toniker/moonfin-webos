// Values shared by the sign-in screens, the account switcher, the PIN gate and the keyboard, at
// 1920x1080, where one design point is 1.66957 px. Text in these screens sits 0.0918 x its size
// lower than the renderer puts it: the renderer centers Roboto's 1 em typo box in the line height,
// where CSS centers its 1.17 em hhea box.
import { glassTheme } from '../../../theme/themeRegistry.js'
import { contrastRatio, inkOn, MIN_BUTTON_CONTRAST } from '../../../theme/themeSpec.js'
import { applyOledMode } from '../../../utils/oledMode.js'
import { hex } from '../../color.js'
import { lc, rgba, theme } from '../../theme.js'
import * as settings from '../../../state/settings.js'
import { tier } from '../../tier.js'
import { faceDy, textWidth as baseTextWidth } from '../../text.js'

export const DP = 1.66957

// The legacy tier drops the carousel slide, the pill fades and the keyboard glows. Fire TV drops the glows and the
// panel shadow too: the stick's GPU took about 250 ms a frame on the sign-in screens with them.
export const motion = !tier.legacy
export const glows = !tier.legacy

// The theme's raw colors (#AARRGGBB), with OLED mode applied.
export const rawTheme = () => applyOledMode(glassTheme, settings.all().oledMode)

// The Switch User screen's colors: the theme accent, white or the theme's own onSurface on the
// dark scrim, and a badge ink that reads on the accent.
export const switcherColors = () => {
  const c = rawTheme().colors
  const base = inkOn(c.onSurface) === '0, 0, 0' ? lc(c.onSurface) : '#ffffff'
  const badgeInk = contrastRatio(c.accent, c.onAccent) >= MIN_BUTTON_CONTRAST
    ? lc(c.onAccent)
    : (inkOn(c.accent) === '0, 0, 0' ? '#000000eb' : '#ffffffeb')
  return { accent: lc(c.accent), base: base.slice(0, 7), badgeInk }
}

// The sign-in screens' colors, from the theme's own tokens.
export const loginColors = () => {
  const t = theme()
  return {
    // Six digits, since the sign-in controls add their own alpha.
    accent: t.accent.slice(0, 7),
    base: t.onSurface.slice(0, 7),
    badgeInk: t.onAccent.slice(0, 7),
    page: [t.page, t.variantOnPage, t.surfaceOnPage].map(hex),
    card: rgba(t.surface, 0.8),
    cardBorder: { width: t.cardBorder.w, color: hex(t.cardBorder.color) },
    panel: rgba(t.surface, 0.94),
    error: t.status.requested,
  }
}

// One line's width from ui/text.js, an estimate until textReady() resolves.
export const textWidth = (str, size, weight = 'regular', spacing = 0) =>
  baseTextWidth(str, size, weight) + spacing * String(str || '').length

// Where a paragraph breaks into lines at a width.
export const wrapLines = (str, size, weight, maxW) => {
  const words = String(str || '').split(/\s+/).filter(Boolean)
  const lines = []
  let line = ''
  words.forEach((word) => {
    const next = line ? `${line} ${word}` : word
    if (line && textWidth(next, size, weight) > maxW) {
      lines.push(line)
      line = word
    } else line = next
  })
  if (line) lines.push(line)
  return lines
}

// One line's vertical shift, from the face's own line box.
export const themeDy = (size, font) => faceDy(size, false, font)
export const spacingFor = (font) => (/^neon-/.test(String(font || '')) ? 0.6 : 0)
