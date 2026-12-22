import { Config, ElementNode, activeElement, createRenderer, loadFonts, registerDefaultShaders } from '@solidtv/solid'
import { WebGlRenderer, SdfTextRenderer } from '@solidtv/renderer/webgl'
import { CanvasTextRenderer } from '@solidtv/renderer/canvas'
import { FONTS, fontOnDemand, rendererFonts, themeFonts } from './ui/fonts.js'
import { installColorProps } from './ui/color.js'
import { loadStrings } from './services/i18n.js'
import { initStorage, getFromStorage } from './services/storage.js'
import { loadSettings } from './state/settings.js'
import { loadSavedThemes } from './ui/theme.js'
import { paceArrowKeys, registerKeys } from './utils/keys.js'
import { measureFonts, onThemeFonts } from './ui/text.js'
import { getActivePage } from './state/pages.js'
import { getStore } from './state/store.js'
import * as auth from './state/auth.js'
import { readSignInAhead } from './state/session.js'
import { router } from './app/router.js'
import App from './App.jsx'

// Text batching that keeps the z-order (scripts/patch-renderer.mjs, "text waits until something
// covers it"): text draws with the text after it unless something drawn in between may cover it.
const TEXT_DEFER = true

const boot = async () => {
  // A held arrow's repeats wait for the last move to draw, so focus stops when the key is let go.
  paceArrowKeys()
  // Roboto's advances are measured before the first text lays out (ui/text.js), loading meanwhile.
  const measured = measureFonts(FONTS)
  let stored
  try {
    await initStorage()
    const [snapshot] = await Promise.all([getFromStorage('settings'), loadSavedThemes()])
    stored = snapshot
    // App builds with the stored settings, so a nav or theme that differs from the defaults isn't
    // built twice before the first frame.
    await Promise.all([
      loadSettings(stored),
      loadStrings(stored?.uiLanguage || navigator.language || 'en-US').catch((e) => console.warn('[boot] strings', e)),
      auth.hydrateStartupThemes(stored || {}),
    ])
  } catch (e) {
    console.warn('[boot] settings', e)
  }
  auth.startRestore(readSignInAhead, stored)
  registerKeys()
  // A reload keeps the hash (webOS restarts a page that ran out of memory), and a page opened
  // straight from it has no session yet, so the app always starts over.
  if (location.hash && location.hash !== '#/') history.replaceState(null, '', location.pathname + location.search)
  await measured

  installColorProps()
  // textShadow={{ color, x, y, blur }} on a <text> goes to the renderer's text node as it is
  // (scripts/patch-renderer.mjs draws it).
  Object.defineProperty(ElementNode.prototype, 'textShadow', {
    get() {
      return this.lng.textShadow
    },
    set(v) {
      this.lng.textShadow = v
    },
  })
  Config.animationsEnabled = true
  Config.fontSettings = { fontFamily: 'roboto', fontSize: 32, color: 0xffffffff, overflowSuffix: '…' }
  Config.rendererOptions = {
    appWidth: 1920,
    appHeight: 1080,
    deviceLogicalPixelRatio: 1,
    devicePhysicalPixelRatio: 1,
    // Transparent, so video can play under the canvas.
    clearColor: 0x00000000,
    renderEngine: WebGlRenderer,
    fontEngines: [SdfTextRenderer, CanvasTextRenderer],
    // Text hangs from its line box (half the leading, then the ascender), which every text offset in
    // ui/text.js (cssShift, normalShift) assumes. The renderer's default centers the glyphs instead.
    textBaselineMode: 'linebox',
    boundsMargin: 300,
    // The C5 supports worker decoding with resize and premultiplication.
    numImageWorkers: 1,
    createImageBitmapSupport: 'full',
    textureMemory: { criticalThreshold: 150e6, targetThresholdLevel: 0.667, cleanupInterval: 5000, baselineMemoryAllocation: 25e6 },
  }
  const { renderer, render } = createRenderer(undefined, 'app')
  registerDefaultShaders(renderer.stage.shManager)
  renderer.stage.renderer.textDefer = TEXT_DEFER
  loadFonts(rendererFonts(true))
  onThemeFonts((name) => loadFonts(themeFonts(name)).catch((e) => console.warn('[boot] theme fonts', e)))
  // The renderer asks for a font launch skipped when text first uses it (scripts/patch-renderer.mjs).
  const askedFonts = {}
  renderer.stage.loadFontOnDemand = (family) => {
    if (askedFonts[family]) return
    askedFonts[family] = true
    const font = fontOnDemand(family)
    if (font) loadFonts([font]).catch((e) => console.warn('[boot] font', family, e))
  }

  // A handle for DevTools, tools/cdp.mjs and the component lab.
  window.__moonfin = { getActivePage, getStore, auth, router, renderer, activeElement }

  render(() => <App />)

  // The watch party engine loads once the first screens have drawn.
  setTimeout(() => {
    import('./state/watchParty.js').then((p) => p.start()).catch((e) => console.warn('[boot] watch party', e))
  }, 4000)
}

boot()
