// Run against an already signed-in test app. Playback may update Jellyfin watch history.
// Only aggregate metrics cross the DevTools connection. Never serialize media URLs or user data.
import { execFile, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'

const [host, mode] = process.argv.slice(2)
if (
  !/^[a-zA-Z0-9.-]+$/.test(host || '') ||
  !['smoke', 'dv', 'ac3', 'detail', 'detail-ac3', 'hdr', 'hdr-stages', 'light', 'browse', 'extended', 'reload', 'launch'].includes(mode)
)
  throw Error('Usage: node tools/profile-tv.mjs TV_IP smoke|dv|ac3|detail|detail-ac3|hdr|hdr-stages|light|browse|extended|reload|launch')
const base = new URL('http://' + host + ':9998')
const ssh = [
  '-o',
  'BatchMode=yes',
  '-o',
  'ConnectTimeout=3',
  ...(process.platform === 'darwin' ? ['-o', 'UseKeychain=yes'] : []),
  'root@' + host,
  'node -',
]
async function connect() {
  const pages = await (await fetch(new URL('/json', base), { signal: AbortSignal.timeout(5000) })).json()
  const page = pages.find((p) => p.description === 'org.moonfin.solidtv' && p.type === 'page')
  if (!page) throw Error('Open Moonfin SolidTV first')
  const url = new URL(page.webSocketDebuggerUrl)
  url.host = base.host
  const socket = new WebSocket(url)
  await once(socket, 'open', { signal: AbortSignal.timeout(4000) })
  return socket
}
let ws = await connect()
// Close and relaunch only the side-by-side app. Do not clear any caches or stored login.
function relaunch() {
  const { execFileSync } = require('node:child_process')
  const id = 'org.moonfin.solidtv'
  const call = (method, params) =>
    JSON.parse(
      execFileSync('luna-send', ['-n', '1', 'luna://com.webos.applicationManager/' + method, JSON.stringify(params)], { timeout: 4000 }),
    )
  if (!call('dev/closeByAppId', { id }).returnValue) throw Error('Close failed')
  for (let n = 0; n < 40; n++) {
    if (!call('dev/running', {}).running?.some((a) => a.id === id)) break
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 250)
  }
  if (!call('launch', { id }).returnValue) throw Error('Launch failed')
}
const signal = AbortSignal.timeout(180000)
let id = 0
async function send(method, params = {}) {
  ws.send(JSON.stringify({ id: ++id, method, params }))
  while (true) {
    const [event] = await once(ws, 'message', { signal })
    const r = JSON.parse(event.data)
    if (r.id !== id) continue
    if (r.error) throw Error(method + ' failed')
    return r.result
  }
}
async function evaluate(fn, arg) {
  const r = await send('Runtime.evaluate', {
    expression: '(' + fn.toString() + ')(' + JSON.stringify(arg) + ')',
    awaitPromise: true,
    returnByValue: true,
  })
  if (r.exceptionDetails) throw Error('TV evaluation failed at line ' + r.exceptionDetails.lineNumber)
  return r.result.value
}

async function playback(mode) {
  const app = window.__moonfin
  const mod = await System.import(document.querySelector('[data-src]').dataset.src)
  const api = Object.values(mod).find((value) => typeof value?.getItems === 'function' && typeof value.getOwnSessions === 'function')
  if (!api) return { error: 'Jellyfin API unavailable' }
  const result = await api.getItems({
    Recursive: true,
    IncludeItemTypes: 'Movie',
    ...(mode === 'smoke' ? { MaxWidth: 1920, IsResumable: false } : { MinWidth: 3000 }),
    Fields: 'MediaStreams,MediaSources',
    Limit: 100,
  })
  const options = result.Items.filter((i) => !i.UserData?.PlaybackPositionTicks && i.RunTimeTicks > 1800e7)
    .map((i) => {
      const v = i.MediaStreams?.find((t) => t.Type === 'Video')
      return { i, v, mbps: i.MediaSources?.[0]?.Bitrate / 1e6 }
    })
    .filter(
      ({ v, mbps }) =>
        mbps > 0 &&
        (mode === 'smoke'
          ? v?.Width > 0 && v.Width <= 1920
          : v?.Width >= 3000 && (mode.startsWith('hdr') ? v.VideoRangeType === 'HDR10' : v.VideoRangeType?.startsWith('DOVI'))),
    )
  const score = (x) => (mode === 'smoke' ? Math.abs(x.mbps - 6) : mode === 'light' ? Math.abs(x.mbps - 18) : -x.mbps)
  const pick = options.sort((a, b) => score(a) - score(b))[0]
  if (!pick) return { error: 'No eligible movie' }
  const { i, v, mbps } = pick
  const main = i.MediaStreams.find((s) => s.Type === 'Audio' && s.IsDefault)
  const alt = i.MediaStreams.find(
    (s) =>
      s.Type === 'Audio' &&
      s.Codec === 'ac3' &&
      (!main?.Language || main.Language === s.Language) &&
      !/commentary|audio description/i.test(s.Title || ''),
  )
  const withAudio = mode === 'ac3' || mode === 'detail-ac3'
  const withSource = mode.startsWith('detail')
  if (withAudio && !alt) return { error: 'No AC-3 track' }
  const path = '/player/' + i.Id
  const output = {
    audio: i.MediaStreams.filter((s) => s.Type === 'Audio').map((s) => [s.Index, s.Codec, s.IsDefault]),
    mbps,
    codec: v.Codec,
    sourceFps: v.RealFrameRate,
    range: v.VideoRangeType,
    profile: v.DvProfile,
    container: i.MediaSources[0].Container,
    events: [],
    samples: [],
  }
  if (mode === 'hdr-stages') output.stages = {}
  if (withAudio) output.requestedAudio = alt.Index
  const wait = (ms) => new Promise((r) => setTimeout(r, ms))
  const start = performance.now()
  const elapsed = () => Math.round(performance.now() - start)
  const controller = new AbortController()
  let video, muted, firstFrame, seekAt
  const active = () => app.router.currentRoute?.path === path
  // The native player's requests are invisible to the page. Ask for the same playlist and segments just
  // after it does and time the first byte, which Jellyfin sends once a segment is complete.
  // Bodies are cancelled so the probe does not compete for bandwidth.
  const PROBE_DELAY = 300
  const probes = []
  function probeStages(name, target, requestedAt) {
    const phase = { target: +target.toFixed(3), requestedAt, segments: [], buffer: [] }
    output.stages[name] = phase
    const timeout = AbortSignal.any([controller.signal, AbortSignal.timeout(name === 'seek' ? 14500 : 25000)])
    async function network() {
      await wait(PROBE_DELAY)
      const url = new URL(video.currentSrc)
      if (!/\/main\.m3u8$/i.test(url.pathname)) throw Error('not a media playlist')
      const playlistAt = elapsed()
      const response = await fetch(url, { signal: timeout, cache: 'no-store' })
      const text = await response.text()
      phase.playlist = { at: playlistAt, ms: elapsed() - playlistAt, status: response.status }
      if (!response.ok) throw Error('playlist rejected')
      const segments = []
      let seconds = 0
      let duration
      for (const line of text.split(/\r?\n/)) {
        if (line.startsWith('#EXTINF:')) duration = parseFloat(line.slice(8))
        else if (line && !line.startsWith('#') && duration != null) {
          segments.push({ line, start: seconds, duration })
          seconds += duration
          duration = null
        }
      }
      const first = segments.findIndex((x) => target < x.start + x.duration)
      if (first < 0) throw Error('target outside playlist')
      // One at a time, since asking far ahead can make Jellyfin restart its encoder.
      for (let n = first; n < Math.min(first + 2, segments.length); n++) {
        const at = elapsed()
        const res = await fetch(new URL(segments[n].line, url), { signal: timeout, cache: 'no-store' })
        const reader = res.body.getReader()
        await reader.read()
        phase.segments.push({
          index: n,
          start: +segments[n].start.toFixed(3),
          seconds: segments[n].duration,
          at,
          firstByteAt: elapsed(),
          status: res.status,
          bytes: Number(res.headers.get('content-length')) || null,
        })
        reader.cancel().catch(() => {})
        if (!res.ok) throw Error('segment rejected')
      }
    }
    async function buffering() {
      let last = 0
      while (!timeout.aborted && active()) {
        const t = video.currentTime
        let end = 0
        for (let j = 0; j < video.buffered.length; j++)
          if (video.buffered.start(j) <= t + 0.1 && video.buffered.end(j) > t) end = video.buffered.end(j)
        if (Math.abs(t - target) < 10 && end > last + 0.05) {
          phase.buffer.push([elapsed(), +(end - t).toFixed(2)])
          last = end
        }
        await wait(100)
      }
    }
    // Fetch errors can name the URL, so only the error type leaves the page.
    probes.push(
      network().catch((e) => {
        phase.failed = e.constructor === Error ? e.message : e.name
      }),
      buffering().catch(() => {}),
    )
  }
  function event(e) {
    const el = e.target
    if (el.tagName !== 'VIDEO' || !active()) return
    if (!video) {
      video = el
      muted = el.muted
      el.muted = true
      el.requestVideoFrameCallback?.(() => {
        firstFrame = elapsed()
      })
    }
    if (video !== el) return
    if (output.stages && e.type === 'loadstart' && !output.stages.startup) probeStages('startup', 0, 0)
    if (output.events.length < 100) output.events.push([e.type, elapsed(), +el.currentTime.toFixed(3), el.readyState, el.error?.code || 0])
  }
  for (const name of [
    'loadstart',
    'loadedmetadata',
    'loadeddata',
    'playing',
    'waiting',
    'seeking',
    'seeked',
    'stalled',
    'pause',
    'error',
    'ended',
  ])
    document.addEventListener(name, event, { capture: true, signal: controller.signal })
  // The app fetches the master playlist itself, so the browser already times that one.
  if (output.stages) {
    output.masterPlaylist = []
    const observer = new PerformanceObserver((list) => {
      for (const r of list.getEntries())
        if (/\/master\.m3u8\?/i.test(r.name))
          output.masterPlaylist.push({ at: Math.round(r.startTime - start), ms: Math.round(r.duration) })
    })
    observer.observe({ type: 'resource' })
    controller.signal.addEventListener('abort', () => observer.disconnect())
  }
  // Observe only numeric track decisions. Do not enable recording or upload app logs.
  const logger = Object.values(mod).find((value) => value?.LOG_CATEGORIES && typeof value.playback === 'function')
  const original = logger?.playback
  output.decisions = []
  if (logger)
    logger.playback = function (message, context) {
      if (typeof message !== 'string') return original.apply(this, arguments)
      const type = message.startsWith('Audio: initial track set')
        ? 'mapped'
        : message.startsWith("Audio: TV track list doesn't match")
          ? 'mismatch'
          : message.startsWith('Audio: default track unplayable, swapped')
            ? 'alternate'
            : null
      if (type)
        output.decisions.push({
          type,
          ms: elapsed(),
          asked: context?.jellyfinIndex,
          selected: context?.selectedIndex,
          native: context?.matchIndex,
        })
      return original.apply(this, arguments)
    }
  const request = api.getPlaybackInfo
  let lastSessionCheck = 0
  output.negotiation = []
  if (request)
    api.getPlaybackInfo = async function (itemId, params) {
      const res = await request.apply(this, arguments)
      if (itemId === i.Id) {
        const source = res?.MediaSources?.[0]
        output.negotiation.push({
          ms: elapsed(),
          audio: params?.AudioStreamIndex,
          sourceSpecified: !!params?.MediaSourceId,
          limit: params?.MaxStreamingBitrate,
          direct: source?.SupportsDirectPlay,
          selected: source?.DefaultAudioStreamIndex,
          transcode: Object.fromEntries(
            [...new URLSearchParams(source?.TranscodingUrl?.split('?')[1])].filter(([key]) =>
              /^(VideoCodec|AudioCodec|VideoBitrate|TranscodeReasons|SegmentContainer|AllowVideoStreamCopy|AllowAudioStreamCopy)$/i.test(key),
            ),
          ),
        })
      }
      return res
    }
  try {
    await app.router.to(path, {
      startPositionTicks: 0,
      resume: false,
      ...(withSource ? { mediaSourceId: i.MediaSources[0].Id } : {}),
      ...(withAudio ? { audioStreamIndex: alt.Index } : {}),
    })
    let playingAt
    while (active() && !document.hidden && elapsed() < 60000) {
      await wait(500)
      if (!active() || document.hidden) break
      if (!video || !video.videoWidth || video.paused || video.currentTime <= 0) {
        if (!playingAt && elapsed() > 25000) break
        continue
      }
      const q = video.getVideoPlaybackQuality?.()
      const t = video.currentTime
      let buffer = 0
      for (let j = 0; j < video.buffered.length; j++)
        if (video.buffered.start(j) <= t && video.buffered.end(j) >= t) buffer = video.buffered.end(j) - t
      output.samples.push([elapsed(), +t.toFixed(3), +buffer.toFixed(2), q?.totalVideoFrames, q?.droppedVideoFrames, video.readyState])
      playingAt ??= elapsed()
      output.size = [video.videoWidth, video.videoHeight]
      output.activeAudio = Array.from(video.audioTracks || [], (x, j) => (x.enabled ? j : null)).filter((x) => x != null)
      output.audioTrackCount = video.audioTracks?.length
      output.transport = video.currentSrc.startsWith('blob:') ? 'blob' : /\.m3u8/i.test(video.currentSrc) ? 'HLS' : 'file stream'
      output.textures = Math.round(app.renderer.stage.txMemManager.memUsed)
      if (mode === 'smoke') {
        const first = output.samples[0]
        const seconds = t - first[1]
        const frames = q?.totalVideoFrames - first[3] - (q?.droppedVideoFrames - first[4])
        // The C5 native player can report zero total frames throughout playback.
        const counters = q?.totalVideoFrames > 0
        const playing = output.events.some(([type]) => type === 'playing')
        if (playing && seconds >= 3 && elapsed() - first[0] >= 3000 && video.readyState >= 2 &&
            !video.error && (!counters || frames >= 20)) {
          return { seconds: +seconds.toFixed(2), frames: counters ? frames : null, size: output.size, transport: output.transport }
        }
        if (elapsed() > 30000) break
        continue
      }
      if (output.session?.videoDirect == null && elapsed() - playingAt > 3500 && elapsed() - lastSessionCheck > 5000) {
        lastSessionCheck = elapsed()
        const sessions = await api.getOwnSessions().catch(() => [])
        const session = sessions.find((s) => s.NowPlayingItem?.Id === i.Id)
        if (session) {
          const tr = session.TranscodingInfo
          output.session = {
            selectedAudio: session.PlayState?.AudioStreamIndex,
            method: session.PlayState?.PlayMethod,
            videoDirect: tr?.IsVideoDirect,
            audioDirect: tr?.IsAudioDirect,
            video: tr?.VideoCodec,
            audio: tr?.AudioCodec,
            reasons: tr?.TranscodeReasons,
          }
        }
      }
      if (!seekAt && elapsed() - playingAt >= 16000 && active()) {
        seekAt = elapsed()
        video.currentTime = t + 45
        if (output.stages) probeStages('seek', t + 45, seekAt)
      }
      if (seekAt && elapsed() - seekAt >= 15000) break
    }
    output.firstFrame = firstFrame
    output.seekAt = seekAt
    output.elapsed = elapsed()
    controller.abort()
    await Promise.all(probes)
    for (const [name, phase] of Object.entries(output.stages || {})) {
      const playing = output.events.filter(
        ([type, at]) => type === 'playing' && at >= phase.requestedAt && (name === 'seek' || !seekAt || at < seekAt),
      )
      const playingAt = (name === 'seek' ? playing[0] : playing.at(-1))?.[1]
      const since = (at) => (at == null ? null : at - phase.requestedAt)
      const ready = phase.segments[0]?.firstByteAt
      phase.summary = {
        playlistMs: phase.playlist?.ms ?? null,
        firstSegmentReadyMs: since(ready),
        secondSegmentReadyMs: since(phase.segments[1]?.firstByteAt),
        firstBufferedMs: since(phase.buffer[0]?.[0]),
        playingMs: since(playingAt),
        firstSegmentToPlayingMs: ready == null || playingAt == null ? null : playingAt - ready,
      }
    }
    if (mode === 'smoke') return { error: 'Playback failed (last sample, first frame time, recent events) ' + JSON.stringify([output.samples.at(-1),firstFrame,output.events.slice(-3)]) }
    return output
  } finally {
    if (request) api.getPlaybackInfo = request
    if (logger) logger.playback = original
    controller.abort()
    if (active()) app.router.back()
    if (video) video.muted = muted
  }
}

async function profile() {
  if (
    !(await evaluate(() => {
      const a = window.__moonfin,
        s = a?.getStore()
      return (
        !document.hidden &&
        s?.authenticated &&
        s.serverType === 'jellyfin' &&
        !s.watchPartyActive &&
        !a.router.currentRoute?.pattern.includes('player') &&
        ![...document.querySelectorAll('video')].some((v) => !v.paused)
      )
    }))
  )
    throw Error('Expected idle Jellyfin session in foreground')
  if (mode === 'smoke') {
    const focused = () => {
      const a = window.__moonfin
      return !document.hidden && a.getStore().authenticated && a.activeElement() && a.getActivePage() &&
        ![...document.querySelectorAll('video')].some((v) => !v.paused) && a.router.currentRoute?.pattern
    }
    const route = await evaluate(focused)
    if (!route) throw Error('Expected a focused page before playback')
    const result = await evaluate(playback, mode)
    for (let n = 0; n < 40; n++) {
      await sleep(250)
      if ((await evaluate(focused)) === route) return { ...result, returned: true }
    }
    throw Error('Player did not stop and restore focus')
  }
  if (mode === 'browse' || mode === 'extended') {
    const initial = await evaluate(() => {
      const a = window.__moonfin
      if (a.router.currentRoute?.pattern !== '/library/:id') return null
      const b = (window.__profileUI = { keys: [], frames: [], draw: [], memory: [], start: performance.now() })
      const stage = a.renderer.stage
      const orig = stage.drawFrame
      const manager = stage.txMemManager
      const setMemory = manager.setTextureMemUse
      const seen = new WeakSet(manager.loadedTextures)
      const uploads = { fresh: 0, repeated: 0 }
      manager.setTextureMemUse = function (texture, size) {
        if (size > 0 && !texture.memUsed) {
          if (seen.has(texture)) uploads.repeated++
          else uploads.fresh++
          seen.add(texture)
        }
        return setMemory.call(this, texture, size)
      }
      const cleanup = manager.cleanup
      const cleanups = []
      manager.cleanup = function (...args) {
        const before = this.memUsed
        const start = performance.now()
        try {
          return cleanup.apply(this, args)
        } finally {
          cleanups.push([Math.round(start - b.start), performance.now() - start, Math.round(before - this.memUsed)])
        }
      }
      const memory = () =>
        b.memory.push([Math.round(performance.now() - b.start), Math.round(stage.txMemManager.memUsed), performance.memory?.usedJSHeapSize])
      memory()
      const timer = setInterval(memory, 1000)
      function record(e) {
        if (e.key.startsWith('Arrow')) b.keys.push(performance.now())
      }
      stage.drawFrame = function (...args) {
        const t = performance.now()
        try {
          return orig.apply(this, args)
        } finally {
          b.draw.push([t, performance.now()])
        }
      }
      window.addEventListener('keydown', record, true)
      let frame
      function tick() {
        b.frames.push(performance.now())
        frame = requestAnimationFrame(tick)
      }
      tick()
      b.stop = () => {
        clearTimeout(timeout)
        cancelAnimationFrame(frame)
        clearInterval(timer)
        window.removeEventListener('keydown', record, true)
        stage.drawFrame = orig
        manager.cleanup = cleanup
        manager.setTextureMemUse = setMemory
        memory()
        delete window.__profileUI
        return { uploads, cleanups, keys: b.keys, frames: b.frames, draw: b.draw, memory: b.memory }
      }
      const timeout = setTimeout(b.stop, 165000)
      return true
    })
    if (!initial) throw Error('Open a library grid first')
    let data
    try {
      for (let rep = 0; rep < (mode === 'extended' ? 8 : 4); rep++) {
        for (const [key, code] of [
          ['ArrowDown', 40],
          ...(mode === 'extended' ? [['ArrowRight', 39], ['ArrowLeft', 37]] : []),
          ['ArrowUp', 38],
        ]) {
          for (let j = 0; j < (code === 37 || code === 39 ? 4 : 12); j++) {
            for (const type of ['rawKeyDown', 'keyUp'])
              await send('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode: code })
            await sleep(220)
          }
        }
      }
      await sleep(mode === 'extended' ? 12000 : 6000)
    } finally {
      data = await evaluate(() => window.__profileUI?.stop())
    }
    const { keys, frames, draw, memory } = data
    function stats(a) {
      a.sort((x, y) => x - y)
      return {
        n: a.length,
        p50: a[Math.floor(a.length * 0.5)],
        p95: a[Math.floor(a.length * 0.95)],
        max: a.at(-1),
        over50: a.filter((t) => t > 50).length,
      }
    }
    const latency = keys.map((t) => draw.find(([start]) => start >= t)?.[1] - t).filter((t) => t >= 0 && t < 220)
    return {
      presses: keys.length,
      cleanups: data.cleanups,
      uploads: data.uploads,
      drawMs: stats(draw.map(([a, b]) => b - a)),
      frameGapMs: stats(frames.slice(1).map((t, j) => t - frames[j])),
      keyToDrawMs: stats(latency),
      memory,
    }
  }
  if (mode === 'reload' || mode === 'launch') {
    const runs = []
    for (let n = 0; n < 3; n++) {
      const before = await evaluate(() => performance.timeOrigin)
      if (mode === 'launch') {
        ws.close()
        execFileSync('ssh', ssh, { input: '(' + relaunch.toString() + ')()', timeout: 25000 })
        let next
        for (let i = 0; i < 50 && !next; i++) {
          await sleep(200)
          next = await connect().catch(() => null)
        }
        if (!next) throw Error('Test app did not return')
        ws = next
      } else await send('Page.reload', { ignoreCache: false })
      for (let j = 0; j < 120; j++) {
        await sleep(125)
        const timing = await evaluate((old) => {
          const a = window.__moonfin
          if (
            performance.timeOrigin === old ||
            !a?.getStore().authenticated ||
            !a.activeElement() ||
            !a.getActivePage() ||
            !document.querySelector('#app canvas')
          )
            return null
          return {
            route: a.router.currentRoute?.pattern,
            dom: Math.round(performance.getEntriesByType('navigation')[0].domContentLoadedEventEnd),
            ready: Math.round(performance.now()),
          }
        }, before).catch(() => null)
        if (timing) {
          runs.push(timing)
          break
        }
      }
      if (runs.length !== n + 1) throw Error('Login or app startup did not complete')
      await sleep(4500)
    }
    return { runs }
  }

  const panel = []
  const start = Date.now()
  let busy = false
  const timer = setInterval(() => {
    if (busy) return
    busy = true
    const proc = execFile('ssh', ssh, { timeout: 7000 }, (err, out) => {
      busy = false
      if (!err)
        try {
          panel.push({ at: Date.now() - start, ...JSON.parse(out) })
        } catch {}
    })
    proc.stdin.on('error', () => {})
    proc.stdin.end(readFileSync(new URL('./display-status.cjs', import.meta.url)))
  }, 5000)
  try {
    return { ...(await evaluate(playback, mode)), panel }
  } finally {
    clearInterval(timer)
  }
}
try {
  const result = await profile()
  if (result.error) throw Error(result.error)
  if (mode === 'smoke') console.log(JSON.stringify(result))
  else {
    mkdirSync('out/profile', { recursive: true })
    writeFileSync('out/profile/' + mode + '.json', JSON.stringify(result, null, 2) + '\n')
    console.log(result.samples ? { ...result, samples: result.samples.length } : result)
  }
} finally {
  ws.close()
}
