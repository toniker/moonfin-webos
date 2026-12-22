export const flowWrap = (items, maxW, colGap, rowGap) => {
  const half = colGap / 2
  const room = maxW + colGap
  const lines = []
  let line = null
  items.forEach((it) => {
    const ml = it.ml != null ? it.ml : half
    const mr = it.mr != null ? it.mr : half
    const ow = ml + it.w + mr
    const oh = it.h + (it.mb != null ? it.mb : rowGap)
    if (!line || (line.items.length && line.w + ow > room + 0.01)) {
      line = { items: [], w: 0, h: 0 }
      lines.push(line)
    }
    line.items.push({ it, ml, ow, oh })
    line.w += ow
    line.h = Math.max(line.h, oh)
  })
  const out = []
  let y = 0
  let w = 0
  lines.forEach((l) => {
    let x = -half
    l.items.forEach((p) => {
      out.push(Object.assign({}, p.it, { x: x + p.ml, y: y + (l.h - p.oh) / 2 }))
      x += p.ow
    })
    y += l.h
    w = Math.max(w, l.w - colGap)
  })
  return { items: out, w: Math.max(0, w), h: Math.max(0, y - rowGap), lines: lines.length }
}
