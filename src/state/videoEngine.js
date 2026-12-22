// Playback through webOS HTML video and hls.js on the title timeline.
import {
  initVideo,
  getSharedVideoElement,
  cleanupVideoElement,
  initPlayerPlatform,
  keepScreenOn,
  waitForDecoderRelease,
  resumesAfterFirstFrame,
  isAudioStreamPlayable,
} from '../services/video.js'
import { getCurrentSession } from '../services/playback.js'
import serverLogger from '../services/serverLogger.js'
import { matchDecodedOrientation } from '../pages/Player/aspectRatioUtils.js'
import { createHls } from '../pages/Player/hlsSetup.js'
import { copyBufferSeconds } from '../pages/Player/copyBuffer.js'
import { copyReaches } from '../pages/Player/copySeek.js'
import { bufferedAheadSeconds } from '../utils/syncStarve.js'
import { matchAudioTrack } from '../pages/Player/webosTrackUtils.js'

const listeners = {}
const emit = (name, data) => (listeners[name] || []).forEach((fn) => fn(data))

export const on = (name, fn) => {
  ;(listeners[name] = listeners[name] || []).push(fn)
  return () => {
    listeners[name] = (listeners[name] || []).filter((f) => f !== fn)
  }
}

// A start that shows nothing for this long is an error, and the fallbacks take it from there.
const START_TIMEOUT_MS = 120000
const MUST_APPLY_LIST_MS = 3000

let mode = null
let video = null
let hls = null
let hlsStarted = () => true
// What the playback stats overlay reads: stalls since the title started, and the bytes hls.js has
// loaded. A fragment's stats.loaded grows as its bytes arrive, so the count moves while it loads.
let rebuffers = 0
let playedSinceSeek = false
let loadedBytes = 0
let loadingFrags = []
let ended = false
// Each open counts up, so a listener or timer left from the last stream does nothing.
let gen = 0
// The open stream: where it starts in the title, whether its seeks go back to Silo, the title's length.
let line = { offset: 0, viaServer: false, runTime: 0, isLive: false, url: '' }
let moved = false
let lastTick = null
let resumeAt = 0
let timedOut = false
let lastError = null
let pendingAudio = null
let screenOn = false
let zoom = { mode: 'fit', aspect: null }
let timers = []
// A stream opened for a group that hasn't started yet: it loads and stops on its first frame until
// play().
let holding = false
let serverSeekFn = null
let lastOpts = null
// webOS's own player sometimes answers a seek in a transcode by putting its clock on the stream's
// end and stopping there, more often right after a pause. A seek's target is kept for a while, and
// a stream that lands on its end instead opens again at the target, as a resume opens it. It's
// looked for on a timer too, since the stalled element can go on without a time update until the
// next key.
const SEEK_WATCH_MS = 15000
let seekWatch = null
const landedOnEnd = (t) => {
  const d = video.duration
  return !!seekWatch && Date.now() < seekWatch.until && d > 0 && isFinite(d) && t >= d - 1 && seekWatch.to - line.offset < d - 10
}
const reopenAtTarget = () => {
  const to = seekWatch.to
  seekWatch = null
  open({ ...lastOpts, startSeconds: to, startDelayMs: 0, hold: false }).catch(() => {})
}
const watchEnd = () => {
  if (!seekWatch || mode !== 'video' || !video) return
  if (landedOnEnd(video.currentTime)) return reopenAtTarget()
  if (Date.now() < seekWatch.until) later(watchEnd, 500)
  else seekWatch = null
}

const later = (fn, ms) => {
  const id = setTimeout(fn, ms)
  timers.push(id)
  return id
}
const clearTimers = () => {
  timers.forEach((id) => clearTimeout(id))
  timers = []
}
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const screen = (onNow) => {
  if (onNow === screenOn) return
  screenOn = onNow
  keepScreenOn(onNow)
}
const playing = () => {
  screen(true)
  emit('playing')
}
const paused = () => {
  screen(false)
  emit('paused')
}

const layerApp = () => {
  const app = document.getElementById('app')
  if (app) {
    app.style.position = 'absolute'
    app.style.left = '0'
    app.style.top = '0'
    app.style.zIndex = '1'
  }
}

// The video element sits under the canvas, which only shows it where its pixels are clear.
const mountVideo = () => {
  video = getSharedVideoElement()
  if (!video.parentNode) document.body.insertBefore(video, document.body.firstChild)
  video.style.zIndex = '0'
  layerApp()
  return video
}

let subCanvas = null

// The canvas ASS and PGS tracks draw on. It shares the video's layer and comes after it in the
// page, so it paints over the video and under the app.
export const subtitleCanvas = () => {
  if (!subCanvas) {
    subCanvas = document.createElement('canvas')
    const st = subCanvas.style
    st.position = 'absolute'
    st.left = '0'
    st.top = '0'
    st.width = '100%'
    st.height = '100%'
    st.zIndex = '0'
    st.pointerEvents = 'none'
  }
  if (!subCanvas.parentNode) {
    const after = video && video.parentNode === document.body ? video.nextSibling : document.body.firstChild
    document.body.insertBefore(subCanvas, after)
  }
  layerApp()
  placeSubtitleCanvas()
  return subCanvas
}

const removeSubtitleCanvas = () => {
  if (subCanvas && subCanvas.parentNode) subCanvas.parentNode.removeChild(subCanvas)
}

// The picture's box on the page for each zoom mode, from the declared aspect when the stream has one.
let contentRect = null
const videoRects = () => {
  const sw = window.innerWidth || 1920
  const sh = window.innerHeight || 1080
  const decoded = video && video.videoWidth && video.videoHeight ? video.videoWidth / video.videoHeight : null
  const target = (zoom.aspect > 0 ? matchDecodedOrientation(zoom.aspect, decoded) : decoded) || sw / sh
  const wFull = Math.round(sh * target)
  const hFull = Math.round(sw / target)
  const wide = target >= sw / sh
  const fit = wide ? { x: 0, y: Math.round((sh - hFull) / 2), w: sw, h: hFull } : { x: Math.round((sw - wFull) / 2), y: 0, w: wFull, h: sh }
  const fill = wide ? { x: -Math.round((wFull - sw) / 2), y: 0, w: wFull, h: sh } : { x: 0, y: -Math.round((hFull - sh) / 2), w: sw, h: hFull }
  return { sw, sh, fit, fill }
}

// ASS and PGS lines belong to the picture, so their canvas covers it in every zoom mode (#235).
const placeSubtitleCanvas = () => {
  if (!subCanvas || mode !== 'video' || !contentRect) return
  const st = subCanvas.style
  st.left = `${contentRect.x}px`
  st.top = `${contentRect.y}px`
  st.width = `${contentRect.w}px`
  st.height = `${contentRect.h}px`
}

const applyVideoGeometry = () => {
  if (mode !== 'video' || !video) return
  const r = videoRects()
  const box = zoom.mode === 'stretch' ? { x: 0, y: 0, w: r.sw, h: r.sh } : zoom.mode === 'fill' ? r.fill : r.fit
  const st = video.style
  st.position = 'absolute'
  st.objectFit = 'fill'
  st.transform = 'none'
  st.width = `${box.w}px`
  st.height = `${box.h}px`
  st.left = `${box.x}px`
  st.top = `${box.y}px`
  contentRect = zoom.mode === 'fill' ? r.fill : r.fit
  placeSubtitleCanvas()
  emit('geometry', contentRect)

}

const onResize = () => (mode === 'video' ? applyVideoGeometry() : null)

const videoTime = () => (video ? video.currentTime + line.offset : 0)
const videoDuration = () => {
  if (line.viaServer && line.runTime > 0) return line.runTime
  const d = video && video.duration
  return d && isFinite(d) ? d + line.offset : 0
}

const playsNatively = (stream) => {
  const session = getCurrentSession()
  return isAudioStreamPlayable({ Codec: stream.codec }, (session && session.capabilities) || {})
}

const enableAudioTrack = (index, streams) => {
  const list = video && video.audioTracks
  if (!list || list.length < 2) return -1
  const at = matchAudioTrack(list, streams, index, playsNatively)
  if (at >= 0) for (let i = 0; i < list.length; i++) list[i].enabled = i === at
  return at
}

// The first time updates of a stream: the resume lands if #t= didn't take it there, and the picked
// audio track goes on once the TV lists its tracks, or the server is asked for a stream with only
// that track in it.
const firstTimes = () => {
  if (startTimer) {
    clearTimeout(startTimer)
    startTimer = null
    timedOut = false
  }
  if (resumeAt > 0) {
    const at = Math.max(0, resumeAt - line.offset)
    if (video.currentTime < at * 0.5) video.currentTime = at
    resumeAt = 0
  }
  const p = pendingAudio
  if (!p) return
  const list = video.audioTracks
  if (list && list.length > 1) {
    const at = enableAudioTrack(p.streamIndex, p.audioStreams)
    if (at >= 0) serverLogger.playback('Audio: initial track set', { jellyfinIndex: p.streamIndex, matchIndex: at, nativeTracks: list.length })
    else if (!p.afterReload) emit('audioMismatch', p.streamIndex)
    pendingAudio = null
  } else if (p.mustApply && (!list || list.length <= 1)) {
    // Silo sent the original file for a pick it trusted the player with (mustApply), so a TV that lists no tracks, or
    // one that isn't the pick, has the server send the track instead of playing the file's default. A list can still
    // fill after playback starts, so an empty or unmatched one gets a few seconds.
    const at = list && list.length === 1 ? matchAudioTrack(list, p.audioStreams, p.streamIndex, playsNatively) : -1
    if (at === 0) list[0].enabled = true
    else if (list) {
      if (p.listUntil == null) p.listUntil = Date.now() + MUST_APPLY_LIST_MS
      if (Date.now() < p.listUntil) return
    }
    if (at !== 0 && !p.afterReload) emit('audioMismatch', p.streamIndex)
    pendingAudio = null
  } else if (!list || list.length > 0) pendingAudio = null
}

let startTimer = null
const videoEvents = {
  timeupdate: () => {
    const holding = resumeAt > 0
    firstTimes()
    // Until a resume lands the element reads the file's start, which mustn't go out as the position.
    if (holding) return
    const t = video.currentTime
    if (landedOnEnd(t)) return reopenAtTarget()
    if (lastTick != null && t !== lastTick) moved = true
    lastTick = t
    emit('time', t + line.offset)
  },
  playing: () => {
    playedSinceSeek = true
    playing()
  },
  pause: () => paused(),
  seeking: () => (playedSinceSeek = false),
  waiting: () => {
    // The first load and a seek wait too, and a seek made while paused waits again as it plays, so a
    // stall only counts once it has played since the open or the last seek.
    if (playedSinceSeek && !video.seeking) rebuffers++
    emit('buffering', true)
  },
  canplay: () => emit('buffering', false),
  ended: () => {
    if (landedOnEnd(video.currentTime)) return reopenAtTarget()
    ended = true
    emit('ended')
  },
  error: () => {
    const e = video.error
    lastError = { code: e ? e.code : null, message: (e && e.message) || '' }
    emit('error', { ...lastError, kind: 'media' })
  },
  loadedmetadata: () => {
    emit('duration', videoDuration())
    applyVideoGeometry()
    // hls.js holds the start until its fragments are in, and a group holds it until it plays.
    if (holding || (hls && !hlsStarted())) return
    const p = video.play()
    if (p && p.catch) p.catch(() => {})
  },
}

const bindVideo = () => Object.keys(videoEvents).forEach((n) => video.addEventListener(n, videoEvents[n]))
const unbindVideo = () => video && Object.keys(videoEvents).forEach((n) => video.removeEventListener(n, videoEvents[n]))

const destroyHls = () => {
  if (hls) {
    hls.destroy()
    hls = null
  }
  loadingFrags = []
}

const openVideo = async (o) => {
  const mine = gen
  destroyHls()
  if (o.startDelayMs > 0) {
    await wait(o.startDelayMs)
    if (mine !== gen) return
  }
  mountVideo()
  unbindVideo()
  bindVideo()
  video.autoplay = !o.hold
  video.muted = false
  video.defaultMuted = false
  video.volume = 1
  video.removeAttribute('muted')
  video.playbackRate = 1
  const url = o.url
  const source = o.mediaSource || {}
  const isHls = o.mimeType === 'application/x-mpegURL' || url.indexOf('.m3u8') >= 0
  const startAt = !o.isLive && o.startSeconds > 0 ? o.startSeconds : 0
  const streamStart = Math.max(0, startAt - line.offset)
  resumeAt = startAt
  // Where a seek made before the first frame never lands, the file opens at its start and the
  // resume waits for that frame.
  const afterFrame = startAt > 0 && !isHls && resumesAfterFirstFrame(source)
  const src = startAt > 0 && !afterFrame ? `${url}#t=${streamStart}` : url
  const nativeHlsOk = !o.forceHlsJs && !!video.canPlayType('application/x-mpegURL').replace(/no/, '')
  const growingCopy = isHls && !!source.SiloDelivery && line.viaServer
  while (video.firstChild) video.removeChild(video.firstChild)
  video.removeAttribute('src')
  video.load()
  const Hls = isHls && (!nativeHlsOk || growingCopy) ? (await import('hls.js')).default : null
  if (mine !== gen) return
  if (Hls && Hls.isSupported()) {
    const made = createHls(
      Hls,
      video,
      {
        url,
        isLive: !!o.isLive,
        copyBuffer: growingCopy ? copyBufferSeconds(source.Bitrate) : null,
        // hls.js takes its start from here, not a #t= in the address.
        startPosition: streamStart,
        hold: () => holding,
      },
      (details) => {
        if (mine !== gen) return
        lastError = { code: null, message: details }
        emit('error', { ...lastError, kind: 'hls' })
      }
    )
    hls = made.hls
    hlsStarted = made.started
    // A retry replaces the fragment's stats, so a failed load is counted before it.
    hls.on(Hls.Events.ERROR, countLoaded)
    hls.on(Hls.Events.FRAG_LOADING, (_event, data) => {
      countLoaded()
      // A retry loads the same fragment again with fresh stats, so its old entry goes first.
      loadingFrags = loadingFrags.filter((entry) => entry.frag !== data.frag)
      loadingFrags.push({ frag: data.frag, counted: 0 })
    })
  } else {
    video.src = src
    if (o.mimeType) video.type = o.mimeType
    video.load()
  }
  if (afterFrame) {
    video.addEventListener(
      'loadeddata',
      () => {
        if (mine === gen && resumeAt > 0) video.currentTime = streamStart
      },
      { once: true }
    )
  }
  startTimer = later(() => {
    startTimer = null
    if (mine !== gen) return
    const expected = startAt > 0 ? streamStart : 0
    const stuck = expected > 0 ? video.currentTime < expected * 0.5 && (video.readyState < 3 || video.paused) : video.currentTime === 0 && (video.readyState < 3 || video.paused)
    if (!stuck) return
    timedOut = true
    lastError = { code: video.error ? video.error.code : null, message: 'timeout' }
    emit('error', { ...lastError, kind: 'timeout' })
  }, START_TIMEOUT_MS)
  if (o.hold) {
    // A set joining a paused group would sit on a black screen until play, and a seek to where it
    // already is makes it draw the frame. Not on a transcode, where a seek restarts the stream.
    video.addEventListener(
      'loadeddata',
      () => {
        if (mine !== gen || !holding) return
        if (o.playMethod !== 'Transcode') video.currentTime = video.currentTime
        emit('held')
      },
      { once: true }
    )
  } else if (!hls) {
    const p = video.play()
    if (p && p.catch) p.catch(() => {})
  }
}

// opts: url, mimeType, playMethod, mediaSource, startSeconds, isLive, runTimeSeconds, startDelayMs,
// forceHlsJs (the H.264 fallback), audio ({ streamIndex, audioStreams, afterReload, mustApply }: a pick to put
// on in the player), hold (load and wait on
// the first frame for play(), with 'held' once it's there).
export const open = async (opts) => {
  const mine = ++gen
  clearTimers()
  dropPlayOnSeeked()
  lastOpts = opts
  seekWatch = null
  holding = !!opts.hold
  ended = false
  moved = false
  playedSinceSeek = false
  lastTick = null
  timedOut = false
  lastError = null
  resumeAt = 0
  const source = opts.mediaSource || {}
  line = {
    offset: (source.SiloTimelineOffsetTicks || 0) / 10000000,
    viaServer: source.SiloSeeksThroughServer === true,
    runTime: opts.runTimeSeconds || 0,
    isLive: !!opts.isLive,
    url: opts.url,
  }
  await initVideo()
  try {
    await initPlayerPlatform()
  } catch (e) {
    // Luna setup is best effort
  }
  if (mine !== gen) return
  screen(true)
  window.removeEventListener('resize', onResize)
  mode = 'video'
  pendingAudio = opts.audio || null
  await waitForDecoderRelease()
  if (mine !== gen) return
  window.addEventListener('resize', onResize)
  await openVideo(opts)
}

// A play asked for while the element is still seeking waits for the seek to land. webOS's own
// player told to play mid-seek jumps a transcode to its end, and a held scrub's commit and Unpause
// Rewind both seek and then play.
let playOnSeeked = null
const dropPlayOnSeeked = () => {
  if (!playOnSeeked) return
  playOnSeeked.v.removeEventListener('seeked', playOnSeeked.go)
  clearTimeout(playOnSeeked.timer)
  playOnSeeked = null
}
const playVideo = () => {
  dropPlayOnSeeked()
  const v = video
  const mine = gen
  const go = () => {
    dropPlayOnSeeked()
    if (mine !== gen || v !== video) return
    const p = v.play()
    if (p && p.catch) p.catch(() => {})
  }
  if (!v.seeking) return go()
  playOnSeeked = { v, go, timer: setTimeout(go, SEEK_LAND_TIMEOUT_MS) }
  v.addEventListener('seeked', go)
}

export const play = () => {
  holding = false
  if (video) playVideo()
}

export const pause = () => {
  if (video) {
    dropPlayOnSeeked()
    video.pause()
  }
}

export const isPaused = () => !video || (video.paused && !playOnSeeked)

export const toggle = () => (isPaused() ? play() : pause())

export const currentTime = () => videoTime()

export const duration = () => videoDuration()

// Whether the open stream's time has moved, which is what makes a later failure a lost stream
// rather than one the set can't play.
export const hasMoved = () => moved

export const startTimedOut = () => timedOut

export const readyState = () => (mode === 'video' && video ? video.readyState : 0)
export const elementPaused = () => (mode === 'video' && video ? video.paused : false)
export const usesAvplay = () => false

// Whether the open stream's seeks go back to Silo, and whether its copy already lists a title
// position, which a seek there reaches without a reload.
export const seeksThroughServer = () => !!line.viaServer
export const copyHolds = (seconds) => {
  if (!line.viaServer || mode !== 'video' || !hls) return false
  const level = hls.levels && hls.levels[Math.max(0, hls.currentLevel)]
  return copyReaches(level && level.details, seconds - line.offset)
}
// Seconds the <video> element has buffered past the playhead.
export const bufferedAhead = () => (mode === 'video' && video ? bufferedAheadSeconds(video.buffered, video.currentTime) : 0)

// A live stream's rewindable range in seconds on the player's clock, or null: the element's seekable range.
export const liveRange = () => {
  if (!video || !video.seekable || !video.seekable.length) return null
  try {
    return { start: video.seekable.start(0) + line.offset, end: video.seekable.end(video.seekable.length - 1) + line.offset }
  } catch (e) {
    return null
  }
}

// The web player's dropped frame count, null where there is none.
export const droppedFrames = () =>
  mode === 'video' && video && typeof video.getVideoPlaybackQuality === 'function' ? video.getVideoPlaybackQuality().droppedVideoFrames : null

const countLoaded = () => {
  loadingFrags = loadingFrags.filter((entry) => {
    const stats = entry.frag.stats || {}
    const loaded = stats.loaded || 0
    loadedBytes += Math.max(0, loaded - entry.counted)
    entry.counted = loaded
    return !(stats.loading && stats.loading.end > 0) && !stats.aborted
  })
}
export const resetPlaybackStats = () => {
  rebuffers = 0
}
// What the playback stats overlay shows, when available. The device's
// own player says what it has buffered but not what it downloads or how far it will buffer, so
// `bytes` and `bufferCeiling` are null without hls.js.
export const playbackStats = () => {
  if (mode !== 'video' || !video) return null
  let bufferCeiling = null
  if (hls) {
    countLoaded()
    bufferCeiling = Math.round(hls.maxBufferLength)
  }
  return { bufferAhead: bufferedAhead(), bufferCeiling, bytes: hls ? loadedBytes : null, rebuffers }
}
// The picture's box on the page, which the ASS renderer sizes itself to.
export const subtitleRect = () => (mode === 'video' ? contentRect : null)

// Seeks in title time. A Silo stream that can't reach the spot itself asks the player to have Silo
// reopen it there ('serverSeek').
// Resolves once the seek has landed, which a group waits on before it reports Ready.
const SEEK_LAND_TIMEOUT_MS = 10000
const viaServer = (to) => {
  emit('serverSeek', to)
  return serverSeekFn ? serverSeekFn(to) : undefined
}
export const seek = async (seconds) => {
  const to = Math.max(0, seconds)
  if (video) {
    if (line.viaServer && !copyHolds(to)) return viaServer(to)
    const v = video
    const mine = gen
    if (!hls && !line.isLive) {
      if (!seekWatch) later(watchEnd, 500)
      seekWatch = { to, until: Date.now() + SEEK_WATCH_MS }
    }
    await new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer)
        v.removeEventListener('seeked', done)
        resolve()
      }
      const timer = setTimeout(done, SEEK_LAND_TIMEOUT_MS)
      v.addEventListener('seeked', done)
      v.currentTime = Math.max(0, to - line.offset)
      if (mine !== gen) done()
    })
  }
}

// Who reopens a Silo stream at a title position, resolving once it plays there. 'serverSeek' is
// heard too.
export const setServerSeek = (fn) => {
  serverSeekFn = fn
}

export const hasEnded = () => ended

// How far the <video> element has buffered past a position, in seconds, for the seek bar's buffered
// part.
export const bufferedEnd = (at) => {
  if (mode !== 'video' || !video || !video.buffered) return 0
  const local = at - line.offset
  let end = local
  try {
    for (let i = 0; i < video.buffered.length; i++) {
      const s = video.buffered.start(i)
      const e = video.buffered.end(i)
      end = Math.max(end, e)
      if (local >= s && local <= e + 0.1) break
    }
  } catch (e) {
    return 0
  }
  return end + line.offset
}

// The Zoom setting's fit, fill and stretch from the stream's declared aspect: the video element's box. Kept for every stream that opens after.
export const setZoom = (mode0, aspect) => {
  zoom = { mode: mode0 || 'fit', aspect: aspect || null }
  applyVideoGeometry()
}

// Whether this browser lists a file's audio tracks, which switching them in the player needs.
export const listsAudioTracks = () => typeof HTMLMediaElement !== 'undefined' && 'audioTracks' in HTMLMediaElement.prototype

// Switches the audio to a stream index in the player itself, without the server. True when it took.
// The caller checks the play method and whether the set decodes the track.
export const switchAudio = (index, streams) => {
  return enableAudioTrack(index, streams) >= 0
}

// Register the system media controls for this session.
const MEDIA_ACTIONS = ['play', 'pause', 'seekforward', 'seekbackward', 'stop']
const mediaSession = () => (typeof navigator !== 'undefined' && navigator.mediaSession) || null
const setAction = (session, action, fn) => {
  try {
    session.setActionHandler(action, fn || null)
  } catch (e) {
    // an action this browser doesn't know
  }
}
export const setMediaSession = (meta, handlers) => {
  const session = mediaSession()
  if (!session) return () => {}
  if (meta && meta.title && typeof window.MediaMetadata === 'function') {
    session.metadata = new window.MediaMetadata({ title: meta.title, artist: meta.artist || '', artwork: meta.artwork ? [{ src: meta.artwork }] : [] })
  }
  MEDIA_ACTIONS.forEach((a) => setAction(session, a, handlers[a]))
  return () => {
    session.metadata = null
    session.playbackState = 'none'
    MEDIA_ACTIONS.forEach((a) => setAction(session, a, null))
  }
}
export const setMediaPlaybackState = (pausedNow) => {
  const session = mediaSession()
  if (session) session.playbackState = pausedNow ? 'paused' : 'playing'
}

export const setMuted = (onNow) => {
  if (video) video.muted = !!onNow
}

// Lets go of the stream at once, as an app exit needs.
export const release = () => {
  gen++
  clearTimers()
}

export const stop = async () => {
  gen++
  clearTimers()
  dropPlayOnSeeked()
  seekWatch = null
  startTimer = null
  pendingAudio = null
  screen(false)
  removeSubtitleCanvas()
  window.removeEventListener('resize', onResize)
  if (video) {
    unbindVideo()
    destroyHls()
    await cleanupVideoElement(video)
  }
  mode = null
}
