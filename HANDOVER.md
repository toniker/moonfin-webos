# LG C5 handover

On 22 December 2026, `npm run test:tv:full` passed on the C5 with the signed-in SolidTV app. It installed and launched the test build, checked the focused 1920×1080 canvas and silent clip, then played a 1920×1080 Jellyfin file stream for 3.01 seconds of measured progress and returned to the previous route with focus. The native player reported zero total frames even during a separate 28.9-second playback sample. A null frame count means the test verified playback through events, readiness and clock progress. It cannot confirm visible picture quality or audio output. See [TV validation](README.md#tv-validation) for setup.

On 22 December 2026, the feature cleanup on top of `b2266a2f` passed all 222 checks with `npm run check`, the webOS build and the silent H.264 smoke test with `npm run test:tv -- "$TV_IP" next`. Moonfin SolidTV (`org.moonfin.solidtv`) was left signed in, focused and idle on Home on the C5 running webOS 26 and Chromium 132. The production app (`org.moonfin.webos`) was unchanged.

The cleanup removed feature IDs 25, 26, 33, 34, 44, 60, 113, 114 and 139. The Jellyfin playback measurements below are from `c2c1805d`. HDR, seeking, track switching and subtitles have not been retested on the cleanup build.

## Start here

The 68.2 Mbps HDR10 title stalls because its only audio is DTS, which the C5 cannot decode. Jellyfin converts the audio and sends HLS, and that stream has almost no headroom on the internet route to the server. The owner chose to fix the files rather than the app:

- The owner is adding an E-AC-3 track to that title with `ffmpeg`, then plans a Tdarr rule for the library. This was in progress at handover. **Ask whether the file has been replaced and rescanned before testing.**
- The rule adds E-AC-3 5.1 at 1024 kbps after any DTS or TrueHD track that has no playable track in the same language with enough channels. It keeps the original track, default flag and language tag, and copies the video.
- Two of the 22 4K films matched: the 68.2 Mbps title and a 28.4 Mbps Dolby Vision title with DTS 5.1 and only stereo AC-3. 1080p films and TV shows were not checked.

## Resume testing

Follow the [TV validation and profiling instructions](README.md#tv-validation). Use the TV address from the local setup. The test scripts use root SSH and port 9998. Confirm the test app is in the foreground and idle before profiling. Playback can update watch history.

```sh
npm run check
npm run test:tv -- "$TV_IP" next
node tools/profile-tv.mjs "$TV_IP" detail
node tools/profile-tv.mjs "$TV_IP" hdr
```

Check the selected bitrate and tracks before comparing runs. The profiler chooses from the current library and replaces each mode's JSON file. Archive previous results before repeating a mode. The original workspace has local results under `out/profile-before/` and `out/profile/`. The table below preserves the comparison for fresh checkouts.

`hdr` and `hdr-stages` pick the highest-bitrate HDR10 film without a resume position. Once the 68.2 Mbps title has E-AC-3, `hdr` will measure Direct Play and is no longer comparable with the results below. `hdr-stages` only times HLS, so it will report a failure for the network stage. Local segment-length results are in `out/profile-experiments/stages-*.json`. The scripts used for track changes, sustained playback and network logging were temporary and are not in the repository.

## Measured results

All 250 local checks and the TV smoke test passed. Playback was muted in these trials. Each trial included a 45-second forward seek. Times are seconds from playback request to the last playing event before the seek, then from seek request to resumed playback.

| Mode | Source | Startup before → after | Seek before → after | Final TV output |
| --- | --- | --- | --- | --- |
| `detail` | 56.1 Mbps HEVC, source specified | 11.09 → 0.86 | 12.48 → 0.80 | Dolby Vision |
| `dv` | Same movie, automatic source | 9.05 → 0.65 | 9.80 → 0.84 | Dolby Vision |
| `hdr` | 68.2 Mbps HEVC, DTS only | 17.16 → 5.82 | >15 → 7.55 | HDR10 |

All three previously displayed SDR. Both Dolby Vision paths now use AC-3 track 5 via Direct Play instead of retrying TrueHD track 4. The automatic bitrate ceiling is 120 Mbps. Jellyfin offered HDR and SDR variants at the same bandwidth for the DTS title. Selecting the matching PQ playlist preserved HEVC while converting DTS to AAC. Check the panel and per-stream flags because Jellyfin reported Direct Stream even during an H.264 encode.

The 72-second grid test sent 256 keys. Of those, 151 had a draw within 220 ms. Renderer CPU time was 2.7 ms at p95 and frame intervals were 16.9 ms at p95. Texture memory settled at 56.1 MB with no cleanups or repeated uploads. Cache limits stayed unchanged.

Startup now shares a settings snapshot and overlaps independent reads. Median launch went from 989 to 1074 ms and reload from 594 to 545 ms. Three trials per mode with 125 ms polling were inconclusive.

## Audio, subtitles and resume

Tested on the 51.4 Mbps HDR10 and 56.1 Mbps Dolby Vision titles. AC-3 track changes in Direct Play took under 1 s and selected the right native track. Embedded and external subtitles were drawn, and resume returned to within about 1 s. A 5-minute Dolby Vision run had no stalls. Panel HDR held throughout.

After a DTS conversion, picking AC-3 used to stay on the server stream and had not started after 40 s. It now returns to Direct Play in 3.5 to 4.7 s. This applies only on Jellyfin, for a track the TV can decode, and only if Direct Play has not already failed for the title. If the TV does not list the track, the server is asked for it.

The owner confirmed language and sync on TV speakers for English AC-3, Spanish AC-3 and DTS converted to AAC. AC-3 seemed to have less dynamic range than the converted DTS. The cause was not measured. No receiver was available, so passthrough is untested. Subtitles on the converted DTS title and saved track preferences were not checked.

## HLS findings for the DTS title

These apply whenever the server converts audio, including when a viewer picks DTS by hand.

- **Stalls:** three 10-minute runs from 20:00 stalled about 30, 9 and 25 times. A fresh 150-second run from 26:10, inside the worst stretch, had none. Results vary, so one run proves little. HDR10 and video copy held.
- **Server:** conversion ran at several times playback speed and sampled segments were usually ready in about 0.1 s. Conversion speed is not the main limit.
- **Network:** the TV's 5 GHz link held 360 to 480 Mbps at about -60 dBm. The server is reached over the internet with a round trip of about 27 ms. Browser downloads levelled off near 140 Mbps with one, two or four streams. The owner says the connection cannot be made faster.
- **Unexplained:** during HLS playback the TV received only 56 to 86 Mbps on average, against scenes of 50 to 98 Mbps. Gaps between segment requests and server load during conversion are untested.
- **Seeking:** in three `hdr-stages` runs the first segment was ready 1.9 to 2.4 s after the request, but playback resumed after 7.8 to 8.7 s. The first two segments total 125 MB.
- **3-second segments:** seeks took 6.7, 6.9 and 10.7 s. The first picture came after about 2.9 s instead of 4.8 to 7.1 s, but one run stalled for 5 s. This was a temporary profiler change and is not in the app.
- **Switching to DTS mid-film:** 13 to 24 s in three tries and over 40 s in another.

## Next steps in priority order

1. **Verify the E-AC-3 title.** Confirm Direct Play, the E-AC-3 track selected automatically, and HDR10 on the panel. Measure startup and a 45-second seek with `hdr`. Then play 10 minutes from 20:00, muted, and count `waiting` events. Direct Play removes the conversion, but the route is unchanged and this is the highest-bitrate film, so stalls are still possible. Repeat before the owner runs the rule on the library.
2. **Verify the 28.4 Mbps Dolby Vision title** once converted. The app should prefer E-AC-3 5.1 over stereo AC-3 and keep Dolby Vision.
3. **Decide whether HLS still needs work.** If the files cover the owner's viewing, stop there. Otherwise find out why HLS receives less than a plain download, then test longer segments over at least three alternating runs. A lower bitrate forces a video re-encode, so treat it as a last resort. Preserve `videoDirect=true`, `audioDirect=false` and panel HDR10.
4. **Improve measurement precision.** Add an in-app timestamp for focused, authenticated home readiness. Repeat launches under comparable cache conditions. For browsing, record actual focus moves and test a larger grid that triggers texture eviction before tuning cache limits.
5. **Close the remaining gaps.** Check subtitles on a converted DTS stream and saved track preferences. Receiver passthrough needs hardware the owner does not have.

Keep TV and server addresses, URLs, tokens and media identifiers out of reports and commits. Restore resume positions after tests, and ask the owner before any audible check.
