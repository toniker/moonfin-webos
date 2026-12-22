import assert from 'node:assert/strict'
import { hdrPlaylist } from './hdrPlaylist.js'

const master = 'https://server/jellyfin/Videos/movie/master.m3u8?TranscodeReasons=AudioCodecNotSupported'
const video = { Codec: 'hevc', VideoRangeType: 'HDR10', Width: 3840, Height: 2160 }
const pq = '#EXT-X-STREAM-INF:BANDWIDTH=68045023,VIDEO-RANGE=PQ,CODECS="hvc1.2.4.L153.B0,mp4a.40.2",RESOLUTION=3840x2160'
const original = globalThis.fetch
try {
  let manifest
  globalThis.fetch = async () => ({ ok: true, text: async () => manifest })
  const choose = (line = pq, path = 'main.m3u8?AudioCodec=aac', cap = 120_000_000) => {
    manifest = ['#EXTM3U', pq.replace('PQ', 'SDR'), 'main.m3u8?AllowVideoStreamCopy=false', line, path].join('\r\n')
    return hdrPlaylist(master, video, cap)
  }
  assert.equal(await choose(), 'https://server/jellyfin/Videos/movie/main.m3u8?AudioCodec=aac')
  assert.equal(await choose(pq, 'https://other.example/main.m3u8'), master)
  assert.equal(await choose(pq, 'main.m3u8?AllowVideoStreamCopy=false'), master)
  assert.equal(await choose(pq, undefined, 60_000_000), master)
  for (const line of [pq.replace('PQ', 'SDR'), pq.replace('3840', '1920'), pq.replace('hvc1', 'avc1'), pq + ',AUDIO="other"']) {
    assert.equal(await choose(line), master)
  }
  globalThis.fetch = async () => { throw Error('offline') }
  assert.equal(await choose(), master)
} finally {
  globalThis.fetch = original
}
