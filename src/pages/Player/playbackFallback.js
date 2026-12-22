// What the player does when playback fails. The answer is a step for the player to run and the
// message to show if it comes to that. Messages are English keys for $L().

const CODE_MESSAGES = {
  1: 'Playback was aborted.',
  2: 'A network error occurred. Check your connection.',
  3: 'The video format is not supported by this TV.',
  4: 'The video source is not supported.',
}

export const errorMessage = (code) => (code ? CODE_MESSAGES[code] || 'An unknown playback error occurred.' : 'Playback failed.')

export const errorStep = (c) => {
  const transcoding = c.playMethod === 'Transcode'
  if (!c.paused && c.canReconnect && (c.reconnecting || c.code === 2 || (c.code === 4 && c.played))) return { step: 'reconnect' }
  const startFailure = c.startTimedOut && !c.paused
  const paused = c.paused || c.elementPaused
  if (paused && !startFailure && c.readyState) return { step: 'ignore' }
  if (c.skipTo) return { step: 'skip' }
  if (c.audioOnly) return { step: 'fail', message: 'Audio playback failed for this track on this device.' }
  const message = errorMessage(c.code)
  if (!c.triedTranscode && !transcoding) return { step: 'transcode', message: 'Transcoding failed. The server may not support this format.', plain: message }
  if (transcoding && (!c.forceHlsJs || c.hlsRetries < 1) && c.hlsSupported) {
    return {
      step: 'h264',
      tier2: !c.forceHlsJs,
      message: !c.forceHlsJs ? 'H.264 transcoding fallback failed.' : 'Transcoding failed after retry. Try restarting the app.',
      plain: message,
    }
  }
  return { step: 'fail', message }
}
