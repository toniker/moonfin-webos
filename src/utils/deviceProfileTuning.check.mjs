// The C5 has no DTS decoder, so DTS and TrueHD are always taken off the profile and never settings-dependent.
//   node src/utils/deviceProfileTuning.check.mjs
import assert from 'node:assert/strict'
import { applyProfileTuning, transcodesAudioCodec } from './deviceProfileTuning.js'

for (const codec of ['dts', 'DTS', 'dca', 'dts-hd', 'dtshd']) assert.equal(transcodesAudioCodec(codec), true, codec)
for (const codec of ['truehd', 'mlp']) assert.equal(transcodesAudioCodec(codec), true, codec)
for (const codec of ['ac3', 'eac3', 'aac', undefined]) assert.equal(transcodesAudioCodec(codec), false, String(codec))

const profile = {
	DirectPlayProfiles: [
		{Type: 'Video', Container: 'mkv', AudioCodec: 'aac,ac3,dts,dca,truehd'},
		{Type: 'Video', Container: 'ts', AudioCodec: 'dts'},
		{Type: 'Audio', Container: 'dts', AudioCodec: 'dts'}
	],
	TranscodingProfiles: [{Type: 'Video', Context: 'Streaming', Protocol: 'hls', AudioCodec: 'aac,ac3'}]
}
const tuned = applyProfileTuning(profile, {})
assert.deepEqual(tuned.DirectPlayProfiles.map((p) => p.AudioCodec), ['aac,ac3', 'dts'])
assert.equal(tuned.TranscodingProfiles[0].AudioCodec, 'aac,ac3')

console.log('deviceProfileTuning ok')
