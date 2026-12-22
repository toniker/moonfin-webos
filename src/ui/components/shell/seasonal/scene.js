import { progress, sampleAll } from './keyframes.js'

const VW = 19.2
const VH = 10.8
const DEG = Math.PI / 180
const TEXTURES = {
  dot: [28, 28, 1],
  flake: [34, 34, 1],
}
const WHITE = 0xffffffff
const CLEAR = 0x00000000

const list = (value) => String(value).split(',').map((part) => parseFloat(part))
const vh = (value) => parseFloat(value) * VH
const padOf = (name, w, h) => {
  const [tw, th, pad] = TEXTURES[name]
  return [(pad * w) / tw, (pad * h) / th]
}

const shape = (stage, parent, name, w, h) => {
  const [ox, oy] = padOf(name, w, h)
  const node = stage.createNode({
    color: WHITE,
    parent,
    x: -ox,
    y: -oy,
    w: w + 2 * ox,
    h: h + 2 * oy,
    src: `seasonal/${name}.webp`,
  })
  node.ox = ox
  node.oy = oy
  return node
}

const buildFalling = (stage, root, particle) => {
  const style = particle.style
  const [duration] = list(style.animationDuration)
  const [delay] = list(style.animationDelay)
  const node = shape(stage, root, particle.shape, vh(style.width), vh(style.height))
  return {
    node,
    anim: particle.path,
    left: parseFloat(style.left) * VW - node.ox,
    top: -node.oy,
    opacity: style.opacity,
    duration,
    delay,
  }
}

const keyframeValues = {}

export const buildScene = (stage, root, particles) => {
  const groups = {}
  const falling = particles.falling.map((particle) => {
    const name = particle.shape
    if (!groups[name]) groups[name] = stage.createNode({ parent: root, w: 0, h: 0, color: CLEAR })
    return buildFalling(stage, groups[name], particle)
  })

  const update = (t) => {
    for (const particle of falling) {
      const node = particle.node
      sampleAll(particle.anim, progress(t, particle.duration, particle.delay), keyframeValues)
      node.x = particle.left + keyframeValues.x * VW
      node.y = particle.top + keyframeValues.y * VH
      node.rotation = keyframeValues.r * DEG
      node.alpha = particle.opacity
    }
  }

  const destroy = () => {
    falling.forEach((particle) => particle.node.destroy())
    Object.values(groups).forEach((group) => group.destroy())
  }

  return { update, destroy, count: falling.length }
}
