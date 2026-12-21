// Exercise the webOS video element and its audio tracks.
//   node --conditions=browser src/state/videoEngine.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { dirname, join } from 'node:path'

const src = join(dirname(fileURLToPath(import.meta.url)), '..')
const STUBS = {
  'platform.js': `export const getPlatform = () => globalThis.__platform
    export const isVega = () => !!globalThis.__vega`,
  'services/video.js': `const log = (globalThis.__svc = [])
    export const initVideo = async () => {}
    export const initPlayerPlatform = async () => false
    export const getSharedVideoElement = () => globalThis.__video
    export const cleanupVideoElement = async (v) => { log.push(['cleanup']) }
    export const keepScreenOn = (on) => log.push(['screen', on])
    export const waitForDecoderRelease = async () => log.push(['decoder'])
    export const resumesAfterFirstFrame = () => !!globalThis.__afterFrame
    export const isAudioStreamPlayable = (stream) => stream.Codec !== 'truehd'`,
  'services/playback.js': `export const getCurrentSession = () => ({ capabilities: { screenWidth: 3840, screenHeight: 2160 } })`,
  'services/systemVolume.js': `export const getVolumeState = async () => null
    export const setMuted = async () => true`,
  'services/serverLogger.js': `const logged = (message) => (globalThis.__logged ||= []).push(message)
    export default { LOG_CATEGORIES: {}, playback: logged, warn: (category, message) => logged(message), error: (category, message) => logged(message) }`,
}
registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith('@moonfin/app/src/')) spec = pathToFileURL(join(src, spec.slice('@moonfin/app/src/'.length))).href
    if ((spec.startsWith('.') || spec.startsWith('file:')) && !/\.(m?js|json)$/.test(spec)) spec += '.js'
    if (spec === 'hls.js') return { url: 'stub:hls', shortCircuit: true }
    return next(spec, ctx)
  },
  load(url, ctx, next) {
    if (url === 'stub:hls') return { format: 'module', shortCircuit: true, source: 'export default { isSupported: () => false }' }
    const rel = url.startsWith('file:') ? fileURLToPath(url).slice(src.length + 1) : ''
    if (STUBS[rel]) return { format: 'module', shortCircuit: true, source: STUBS[rel] }
    return next(url, ctx)
  },
})

const wait = (ms) => new Promise((r) => setTimeout(r, ms))

// A page with no DOM to speak of: the engine only places nodes and sets styles.
const node = () => ({ style: {}, parentNode: null, firstChild: null })
globalThis.window = globalThis
globalThis.innerWidth = 1920
globalThis.innerHeight = 1080
globalThis.devicePixelRatio = 2
globalThis.screen = { width: 3840, height: 2160 }
globalThis.addEventListener = () => {}
globalThis.removeEventListener = () => {}
globalThis.document = {
  getElementById: () => null,
  createElement: () => node(),
  body: { firstChild: null, insertBefore: (n) => (n.parentNode = globalThis.document.body) },
}
Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'Mozilla/5.0 (SMART-TV; Linux; Tizen 8.0)' }, configurable: true })
globalThis.fetch = async () => ({ ok: true, text: async () => '#EXTM3U\n' })

const engine = await import('./videoEngine.js')
const events = []
for (const name of ['playing', 'paused', 'time', 'error', 'cue', 'subFallback', 'audioMismatch', 'serverSeek', 'duration', 'held']) {
  engine.on(name, (d) => events.push([name, d]))
}
const named = (n) => events.filter((e) => e[0] === n)

// webOS: the <video> path.
globalThis.__platform = 'webos'
const makeVideo = (audioTracks) => {
  const listeners = {}
  const v = {
    style: {},
    parentNode: null,
    firstChild: null,
    currentTime: 0,
    duration: 3600,
    readyState: 4,
    paused: false,
    videoWidth: 1920,
    videoHeight: 1080,
    audioTracks,
    attrs: {},
    canPlayType: () => 'maybe',
    addEventListener: (n, fn) => (listeners[n] = (listeners[n] || []).concat(fn)),
    removeEventListener: (n, fn) => (listeners[n] = (listeners[n] || []).filter((f) => f !== fn)),
    removeAttribute: () => {},
    load: () => {},
    play: () => Promise.resolve(),
    pause: () => {},
    fire: (n) => (listeners[n] || []).slice().forEach((fn) => fn({ currentTarget: v })),
  }
  return v
}
{
  // The TV lists its tracks, and the picked Japanese one goes on at the first time update.
  const tracks = [
    { language: 'eng', enabled: true },
    { language: 'jpn', enabled: false },
  ]
  const v = makeVideo(tracks)
  globalThis.__video = v
  events.length = 0
  globalThis.__svc.length = 0
  await engine.open({
    url: 'http://s/v.mkv',
    playMethod: 'DirectPlay',
    mimeType: 'video/x-matroska',
    startSeconds: 100,
    audio: {
      streamIndex: 2,
      audioStreams: [
        { index: 1, language: 'eng', codec: 'aac' },
        { index: 2, language: 'jpn', codec: 'aac' },
      ],
    },
  })
  assert.equal(v.src, 'http://s/v.mkv#t=100')
  assert.ok(globalThis.__svc.some((c) => c[0] === 'decoder'), 'waits for the last decoder')
  // A set that ignored #t= is put there on the first time update, which isn't reported as the position.
  v.fire('timeupdate')
  assert.equal(v.currentTime, 100)
  assert.equal(named('time').length, 0)
  assert.deepEqual(
    tracks.map((t) => t.enabled),
    [false, true]
  )
  v.fire('timeupdate')
  v.currentTime = 100.5
  v.fire('timeupdate')
  assert.deepEqual(named('time').at(-1), ['time', 100.5])
  assert.equal(engine.hasMoved(), true)
  // Audio switches through audioTracks.
  assert.equal(
    engine.switchAudio(1, [
      { index: 1, language: 'eng', codec: 'aac' },
      { index: 2, language: 'jpn', codec: 'aac' },
    ]),
    true
  )
  assert.deepEqual(
    tracks.map((t) => t.enabled),
    [true, false]
  )
  // Stretch fills the UI viewport.
  globalThis.__svc.length = 0
  engine.setZoom('stretch', 16 / 9)
  assert.deepEqual([v.style.width, v.style.height], ['1920px', '1080px'])
  // A media error carries its code.
  v.error = { code: 3, message: 'DECODER_ERROR_NOT_SUPPORTED' }
  v.fire('error')
  assert.deepEqual(named('error').at(-1), ['error', { code: 3, message: 'DECODER_ERROR_NOT_SUPPORTED', kind: 'media' }])
  await engine.stop()
}
{
  // A list that can't be matched has the server send the track instead.
  const v = makeVideo([{ language: 'eng' }, { language: 'eng' }, { language: 'eng' }])
  globalThis.__video = v
  events.length = 0
  await engine.open({ url: 'http://s/v.mkv', playMethod: 'DirectPlay', audio: { streamIndex: 2, audioStreams: [{ index: 1, codec: 'aac' }, { index: 2, codec: 'aac' }] } })
  v.fire('timeupdate')
  assert.deepEqual(named('audioMismatch'), [['audioMismatch', 2]])
  await engine.stop()
}
// Silo sent the original file for a pick it trusted the player with (mustApply): a TV that lists no tracks, or one that
// isn't the pick, has the server send it. Any other pick keeps what the TV plays, as before.
const twoAac = [{ index: 1, language: 'jpn', codec: 'aac', isDefault: true }, { index: 2, language: 'eng', codec: 'aac' }]
for (const [tracks, mustApply, afterReload, mismatch] of [
  [undefined, true, false, true],
  [[{ language: 'jpn', enabled: true }], true, false, true],
  [undefined, false, false, false],
  [[{ language: 'jpn', enabled: true }], false, false, false],
  [undefined, true, true, false],
  [[], true, false, true],
]) {
  const v = makeVideo(tracks)
  globalThis.__video = v
  events.length = 0
  await engine.open({ url: 'http://s/v.mkv', playMethod: 'DirectPlay', audio: { streamIndex: 2, audioStreams: twoAac, mustApply, afterReload } })
  v.fire('timeupdate')
  if (tracks && mustApply) {
    // A listed but short list may still fill, so the server is asked only once it has had its few seconds.
    assert.deepEqual(named('audioMismatch'), [], JSON.stringify({ tracks, early: true }))
    const realNow = Date.now
    Date.now = () => realNow() + 3001
    try { v.fire('timeupdate') } finally { Date.now = realNow }
  }
  assert.deepEqual(named('audioMismatch'), mismatch ? [['audioMismatch', 2]] : [], JSON.stringify({ tracks, mustApply, afterReload }))
  await engine.stop()
}
{
  // A list that fills during the wait is paired as usual, with no server ask.
  const v = makeVideo([{ language: 'jpn', enabled: true }])
  globalThis.__video = v
  events.length = 0
  await engine.open({ url: 'http://s/v.mkv', playMethod: 'DirectPlay', audio: { streamIndex: 2, audioStreams: twoAac, mustApply: true } })
  v.fire('timeupdate')
  v.audioTracks.push({ language: 'eng', enabled: false })
  v.fire('timeupdate')
  assert.deepEqual(named('audioMismatch'), [])
  assert.equal(v.audioTracks[1].enabled, true)
  await engine.stop()
}
{
  // One listed track that is the pick (the TV left out a track it can't play) is put on.
  const v = makeVideo([{ language: 'eng', enabled: false }])
  globalThis.__video = v
  events.length = 0
  await engine.open({ url: 'http://s/v.mkv', playMethod: 'DirectPlay', audio: { streamIndex: 2, audioStreams: [{ index: 1, language: 'jpn', codec: 'truehd', isDefault: true }, { index: 2, language: 'eng', codec: 'aac' }], mustApply: true } })
  v.fire('timeupdate')
  assert.deepEqual(named('audioMismatch'), [])
  assert.equal(v.audioTracks[0].enabled, true)
  await engine.stop()
}
{
  // Where a seek before the first frame never lands, the file opens at its start and the resume waits for the frame.
  globalThis.__afterFrame = true
  const v = makeVideo()
  globalThis.__video = v
  await engine.open({ url: 'http://s/hevc.mp4', playMethod: 'DirectPlay', startSeconds: 50 })
  assert.equal(v.src, 'http://s/hevc.mp4')
  v.fire('loadeddata')
  assert.equal(v.currentTime, 50)
  globalThis.__afterFrame = false
  await engine.stop()
}
{
  // The playback stats: a stall once it plays is a rebuffer, but the first load and a seek, up to when it
  // plays again, aren't. The device's own player reports no bytes or buffer limit.
  const v = makeVideo()
  v.buffered = { length: 1, start: () => 0, end: () => 42 }
  globalThis.__video = v
  engine.resetPlaybackStats()
  await engine.open({ url: 'http://s/v.mp4', playMethod: 'DirectPlay' })
  v.fire('waiting')
  assert.equal(engine.playbackStats().rebuffers, 0)
  v.fire('playing')
  v.seeking = true
  v.currentTime = 12
  v.fire('seeking')
  v.fire('waiting')
  v.seeking = false
  v.fire('waiting')
  assert.equal(engine.playbackStats().rebuffers, 0)
  v.fire('playing')
  v.fire('waiting')
  assert.deepEqual(engine.playbackStats(), { bufferAhead: 30, bufferCeiling: null, bytes: null, rebuffers: 1 })
  engine.resetPlaybackStats()
  assert.equal(engine.playbackStats().rebuffers, 0)
  await engine.stop()
}
{
  // A held start loads without playing, draws its frame by seeking in place, and says so.
  const v = makeVideo()
  let plays = 0
  v.play = () => {
    plays++
    return Promise.resolve()
  }
  globalThis.__video = v
  events.length = 0
  await engine.open({ url: 'http://s/v.mkv', playMethod: 'DirectPlay', hold: true })
  assert.equal(plays, 0)
  assert.equal(v.autoplay, false)
  v.fire('loadedmetadata')
  assert.equal(plays, 0, 'loadedmetadata leaves a held start alone')
  v.currentTime = 12
  v.fire('loadeddata')
  assert.equal(named('held').length, 1)
  engine.play()
  assert.equal(plays, 1)
  // A seek resolves once it lands.
  let landed = false
  const seeking = engine.seek(40).then(() => (landed = true))
  await wait(5)
  assert.equal(v.currentTime, 40)
  assert.equal(landed, false)
  v.fire('seeked')
  await seeking
  assert.equal(landed, true)
  // The seekable range, and the dropped frame count.
  v.seekable = { length: 1, start: () => 5, end: () => 905 }
  assert.deepEqual(engine.liveRange(), { start: 5, end: 905 })
  v.getVideoPlaybackQuality = () => ({ droppedVideoFrames: 7 })
  assert.equal(engine.droppedFrames(), 7)
  await engine.stop()
}
{
  // Play during a seek waits for it to land (webOS's own player jumps a transcode to its end
  // otherwise), a pause meanwhile drops it, and the wait counts as playing.
  const v = makeVideo()
  let plays = 0
  v.play = () => {
    plays++
    return Promise.resolve()
  }
  globalThis.__video = v
  await engine.open({ url: 'http://s/master.m3u8', playMethod: 'Transcode', startSeconds: 4496 })
  plays = 0
  v.paused = true
  v.seeking = true
  engine.seek(4470)
  engine.play()
  assert.equal(plays, 0, 'no play mid-seek')
  assert.equal(engine.isPaused(), false)
  v.seeking = false
  v.fire('seeked')
  assert.equal(plays, 1, 'plays once the seek lands')
  v.seeking = true
  engine.play()
  engine.pause()
  v.seeking = false
  v.fire('seeked')
  assert.equal(plays, 1, 'a pause drops the waiting play')
  assert.equal(engine.isPaused(), true)
  await engine.stop()
}
{
  // A seek the element answers by jumping to its end opens the stream again at the target, and a
  // seek near the end that ends is left alone.
  const v = makeVideo()
  v.duration = 10709
  globalThis.__video = v
  await engine.open({ url: 'http://s/master.m3u8', mimeType: 'application/x-mpegURL', playMethod: 'Transcode', startSeconds: 4496 })
  assert.equal(v.src, 'http://s/master.m3u8#t=4496')
  v.fire('timeupdate')
  events.length = 0
  engine.seek(4470)
  v.currentTime = 10709
  v.fire('timeupdate')
  await wait(5)
  assert.equal(v.src, 'http://s/master.m3u8#t=4470', 'opened again at the target')
  assert.equal(named('time').length, 0, 'the end never goes out as the position')
  v.currentTime = 4470
  v.fire('timeupdate')
  // The stalled element may send no time update at all, so the end is looked for on a timer too.
  engine.seek(4440)
  v.currentTime = 10709
  await wait(700)
  assert.equal(v.src, 'http://s/master.m3u8#t=4440', 'found on the timer')
  v.currentTime = 4440
  v.fire('timeupdate')
  engine.seek(10705)
  v.currentTime = 10709
  v.fire('ended')
  assert.equal(engine.hasEnded(), true)
  await engine.stop()
}
console.log('videoEngine ok')
process.exit(0)
