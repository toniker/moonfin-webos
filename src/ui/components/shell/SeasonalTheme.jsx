import { createEffect, createMemo, on, onCleanup, untrack } from 'solid-js'
import * as settings from '../../../state/settings.js'
import { normalizeSeasonalTheme } from '../../../utils/seasonalEffects.js'
import { perfTier } from '../../tier.js'
import { buildSeasonalParticles } from './seasonal/seasonalParticles.js'
import { buildScene } from './seasonal/scene.js'
import { drawn } from './sprite.js'

const PAUSE_TIERS = ['low', 'mid']
const RESUME_AFTER_MS = 700
const INPUT_EVENTS = ['keydown', 'wheel', 'mousemove']

export default function SeasonalTheme(props) {
  let root
  let built
  let raf = null
  let buildTimer = null
  let scene = null
  let paused = false
  let resume = null
  let pause = null
  let clock = 0
  let last = 0
  let dead = false

  const want = createMemo(() => {
    const s = props.prefs || settings.all()
    const effect = normalizeSeasonalTheme(s.seasonalTheme)
    if (!props.on || props.layer !== 'particles' || effect !== 'snow') return ''
    return [effect, perfTier()].join('|')
  })

  const teardown = () => {
    if (raf) cancelAnimationFrame(raf)
    raf = null
    if (scene) scene.destroy()
    scene = null
    paused = false
    clearTimeout(resume)
    if (pause) INPUT_EVENTS.forEach((name) => window.removeEventListener(name, pause, true))
    pause = null
  }

  const startParticles = (stage, parent, [effect, tier]) => {
    const pin = window.__moonfinSeasonal
    const seed = pin && typeof pin.seed === 'number' ? pin.seed : Math.floor(Math.random() * 0x7fffffff)
    scene = buildScene(stage, parent, buildSeasonalParticles(effect, 'light', seed, tier))
    clock = 0
    scene.update(0)
    if (PAUSE_TIERS.indexOf(tier) < 0) return
    pause = () => {
      paused = true
      clearTimeout(resume)
      resume = setTimeout(() => {
        paused = false
      }, RESUME_AFTER_MS)
    }
    INPUT_EVENTS.forEach((name) => window.addEventListener(name, pause, true))
  }

  const build = () => {
    const next = want()
    if (dead || next === built) return
    if (!next) {
      clearTimeout(buildTimer)
      buildTimer = null
      teardown()
      built = ''
      return
    }
    if (!root.rendered) {
      clearTimeout(buildTimer)
      buildTimer = setTimeout(() => {
        buildTimer = null
        build()
      }, 16)
      return
    }
    teardown()
    built = next
    const parent = root.lng
    startParticles(parent.stage, parent, next.split('|'))
    last = 0
    const tick = (now) => {
      raf = requestAnimationFrame(tick)
      const dt = last ? now - last : 0
      last = now
      if (!drawn(root)) return
      if (scene && !paused) {
        clock += dt
        const pin = window.__moonfinSeasonal
        scene.update(pin && typeof pin.at === 'number' ? pin.at : clock / 1000)
      }
    }
    raf = requestAnimationFrame(tick)
  }

  createEffect(on(want, () => untrack(build)))
  onCleanup(() => {
    dead = true
    clearTimeout(buildTimer)
    teardown()
  })

  return <view ref={root} width={1920} height={1080} clipping />
}
