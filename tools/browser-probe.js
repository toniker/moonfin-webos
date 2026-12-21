// Node 22+ with Moonfin open: node tools/browser-probe.js TV_IP > browser.json
// Probe an isolated world so the app's own polyfills cannot mask missing APIs.
import { once } from 'node:events'

async function probe() {
  const groups = [
    [Object, 'Object', 'assign entries values fromEntries getOwnPropertyDescriptors'],
    [Array, 'Array', 'from'],
    [Array.prototype, 'Array.prototype', 'find findIndex includes fill flat flatMap findLast findLastIndex at'],
    [String, 'String', 'fromCodePoint'],
    [
      String.prototype,
      'String.prototype',
      'includes startsWith endsWith codePointAt matchAll padStart padEnd repeat trimStart trimEnd replaceAll at',
    ],
    [Number, 'Number', 'isFinite isInteger isNaN parseFloat parseInt'],
    [Math, 'Math', 'trunc sign'],
    [Reflect, 'Reflect', 'construct get set ownKeys'],
    [Promise, 'Promise', 'allSettled any'],
    [Promise.prototype, 'Promise.prototype', 'finally'],
    [Uint8Array, 'Uint8Array', 'from'],
    [Uint8Array.prototype, 'Uint8Array.prototype', 'slice indexOf fill find findIndex every filter copyWithin'],
    [NodeList.prototype, 'NodeList.prototype', 'forEach'],
    [FontFace.prototype, 'FontFace.prototype', 'load'],
    [window, 'window', 'fetch queueMicrotask URL URLSearchParams globalThis WebAssembly MediaSource FontFace'],
  ]
  const apis = {}
  for (const [obj, name, methods] of groups) {
    for (const key of methods.split(' ')) apis[name + '.' + key] = typeof obj[key] !== 'undefined'
  }
  const tests = {
    set: () => Array.from(new Set([1]))[0] === 1,
    map: () => Object.fromEntries(new Map([['a', 1]])).a === 1,
    params: () => [...new URLSearchParams('a=b').entries()][0][1] === 'b',
    collections: () => [NodeList, HTMLCollection, DOMTokenList].every((c) => typeof c.prototype[Symbol.iterator] === 'function'),
    stableSort: () =>
      Array.from({ length: 64 }, (_, i) => i)
        .sort(() => 0)
        .every((v, i) => v === i),
    wasm: () => WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])),
  }
  for (const [key, test] of Object.entries(tests)) {
    try {
      apis[key] = test()
    } catch {
      apis[key] = false
    }
  }
  function graphics(type) {
    const gl = document.createElement('canvas').getContext(type)
    if (!gl) return null
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    const info = {
      renderer: gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL || gl.RENDERER),
      maxTextureSize: gl.getParameter(gl.MAX_TEXTURE_SIZE),
    }
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return info
  }
  const video = document.createElement('video')
  const media = {}
  for (const mime of [
    ...['avc1.640028', 'hvc1.1.6.L153.B0', 'hvc1.2.4.L153.B0', 'hev1.2.4.L153.B0', 'dvh1.05.06', 'dvhe.08.06', 'av01.0.13M.10'].map(
      (c) => 'video/mp4; codecs="' + c + '"',
    ),
    ...['mp4a.40.2', 'ac-3', 'ec-3', 'ac-4', 'dtsc', 'dtsh', 'mlpa', 'opus'].map((c) => 'audio/mp4; codecs="' + c + '"'),
    'video/webm; codecs="vp9"',
    'video/x-matroska',
    'application/vnd.apple.mpegurl',
  ]) {
    media[mime] = { direct: video.canPlayType(mime) || '', mse: window.MediaSource?.isTypeSupported(mime) ?? null }
  }
  // Check a known packaged file without the app's fetch wrapper.
  const localFetch = {}
  try {
    const response = await fetch(new URL('./index.html', location.href), { signal: AbortSignal.timeout(3000) })
    localFetch.status = response.status
    localFetch.readable = response.ok && (await response.text()).length > 0
  } catch (error) {
    localFetch.error = error.name
  }
  const assets = {}
  for (const file of ['Roboto-Regular.msdf.json', 'Roboto-Regular.msdf.webp', 'Roboto-Regular.ttf']) {
    try {
      const res = await fetch('./fonts/' + file)
      const bytes = await res.arrayBuffer()
      if (file.endsWith('.json')) JSON.parse(new TextDecoder().decode(bytes))
      if (file.endsWith('.webp')) (await createImageBitmap(new Blob([bytes]))).close()
      if (file.endsWith('.ttf')) await new FontFace('probe', bytes).load()
      assets[file] = res.ok && bytes.byteLength > 0
    } catch {
      assets[file] = false
    }
  }
  return {
    assets,
    localFetch,
    userAgent: navigator.userAgent,
    protocol: location.protocol,
    screen: [screen.width, screen.height],
    apis,
    webgl: graphics('webgl'),
    webgl2: graphics('webgl2'),
    media,
  }
}

async function decode() {
  const v = document.createElement('video')
  v.muted = true
  v.src = './check.mp4'
  try {
    return await new Promise((resolve) => {
      const timer = setTimeout(() => done('timeout'), 6500)
      function done(value) {
        clearTimeout(timer)
        resolve(value)
      }
      v.onerror = () => done('media error ' + v.error?.code)
      v.ontimeupdate = () => {
        if (v.currentTime > 0.25 && v.videoWidth === 320) done('playing')
      }
      v.play().catch((e) => done(e.name))
    })
  } finally {
    v.pause()
    v.removeAttribute('src')
    v.load()
  }
}

if (!process.argv[2]) throw new Error('Usage: node tools/browser-probe.js TV_IP')
const base = new URL('http://' + process.argv[2] + ':9998')
const get = async (path) => (await fetch(new URL(path, base), { signal: AbortSignal.timeout(5000) })).json()
const version = await get('/json/version')
const pages = await get('/json')
const appId = process.argv[3] || 'org.moonfin.webos'
const page = pages.find(
  (p) => p.type === 'page' && p.webSocketDebuggerUrl && (p.description === appId || p.url?.includes('/' + appId + '/')),
)
if (!page) {
  console.error('Engine only. Open Moonfin for the full capability report.')
  console.log(JSON.stringify({ scope: 'engine only', userAgent: version['User-Agent'], v8: version['V8-Version'] }, null, 2))
  process.exitCode = 2
} else {
  await inspect(page)
}

async function inspect(page) {
  const endpoint = new URL(page.webSocketDebuggerUrl)
  endpoint.host = base.host
  const ws = new WebSocket(endpoint)
  const signal = AbortSignal.timeout(12000)
  let id = 0
  async function send(method, params = {}) {
    ws.send(JSON.stringify({ id: ++id, method, params }))
    while (true) {
      const [event] = await once(ws, 'message', { signal })
      const reply = JSON.parse(event.data)
      if (reply.id !== id) continue
      if (reply.error) throw new Error(reply.error.message)
      return reply.result
    }
  }
  try {
    await once(ws, 'open', { signal })
    const { frameTree } = await send('Page.getFrameTree')
    const { executionContextId } = await send('Page.createIsolatedWorld', { frameId: frameTree.frame.id, worldName: 'moonfin-probe' })
    const result = await send('Runtime.evaluate', {
      contextId: executionContextId,
      expression: '(' + probe.toString() + ')()',
      awaitPromise: true,
      returnByValue: true,
    })
    if (result.exceptionDetails) throw new Error(result.result.description)
    const state = await send('Runtime.evaluate', {
      expression: `(() => {
      const app = window.__moonfin
      const canvas = document.querySelector('#app canvas')
      return {ready: !!(app?.renderer?.stage && canvas?.width && canvas.height && app.activeElement?.()),
        visible:!document.hidden, entry:document.getElementById('vite-legacy-entry')?.getAttribute('data-src'),
        textures:app?.renderer?.stage.txMemManager?.memUsed,bitmap:app?.renderer?.stage.txManager?.imageBitmapSupported?.full,
        width:canvas?.width,height:canvas?.height,heap:performance.memory?.usedJSHeapSize,
        domMs:Math.round(performance.getEntriesByType('navigation')[0]?.domContentLoadedEventEnd)}
    })()`,
      returnByValue: true,
    })
    if (state.exceptionDetails) throw new Error(state.result.description)
    if (state.result.value.ready && process.argv[4] === '--decode') {
      const test = await send('Runtime.evaluate', {
        contextId: executionContextId,
        expression: '(' + decode.toString() + ')()',
        awaitPromise: true,
        returnByValue: true,
      })
      state.result.value.decode = test.result.value
    }
    console.log(JSON.stringify({ runtime: state.result.value, v8: version['V8-Version'], ...result.result.value }, null, 2))
  } finally {
    ws.close()
  }
}
