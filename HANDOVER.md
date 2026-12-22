# LG C5 handover

Last tested on 22 December 2026 with webOS 26, Chromium 132 and Jellyfin. The TV was left on the signed-in home screen of Moonfin SolidTV (`org.moonfin.solidtv`). The production app (`org.moonfin.webos`) was unchanged.

## Resume testing

Follow the [TV validation and profiling instructions](README.md#tv-validation). Use the TV address from the local setup. The test scripts use root SSH and port 9998. Confirm the test app is in the foreground and idle before profiling. Playback can update watch history.

```sh
npm run check
npm run test:tv -- "$TV_IP" next
node tools/profile-tv.mjs "$TV_IP" detail
node tools/profile-tv.mjs "$TV_IP" hdr
```

Check the selected bitrate and tracks before comparing runs. The profiler chooses from the current library and replaces each mode's JSON file. Archive previous results before repeating a mode. The original workspace has local results under `out/profile-before/` and `out/profile/`. The table below preserves the comparison for fresh checkouts.

## Measured results

All 250 local checks and the TV smoke test passed. Playback was muted. Each trial included a 45-second forward seek. Times are seconds from playback request to the last playing event before the seek, then from seek request to resumed playback.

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

## Next steps in priority order

1. **Reduce HDR10 seek latency.** Transfer time is the largest stage. In three `hdr-stages` runs on the 68.2 Mbps source, the first segment was ready within 1.9 to 2.4 s of the seek request, but playback resumed after 7.8 to 8.7 s. The target scene runs at 80 to 90 Mbps, and its first two segments total 125 MB. The TV was on Wi-Fi and read the original file at 112 to 128 Mbps in the browser. Forcing `SegmentLength=3` in a temporary profiler copy gave seeks of 6.7, 6.9 and 10.7 s. First playback fell from 4.8 to 7.1 s to about 2.9 s, but one run stalled for 5 s after 11 s of playback. The owner confirmed the link cannot be made faster, so further gains must come from sending less data before playback resumes. Preserve `videoDirect=true`, `audioDirect=false` and panel HDR10. Keep URLs, tokens and media identifiers out of reports.
2. **Fix sustained playback of the 68.2 Mbps DTS title.** In a 10-minute run from 20:00 it stalled about 30 times, nearly all after the first six minutes, and lost about a minute. HDR10 and video copy held. The buffer reached 0.2 s. The likely cause is scene bitrate close to the Wi-Fi rate, but server output speed during the stalls was not measured. Compare the two before choosing a lower bitrate or another delivery method. Switching to DTS mid-film took 15 to 17 s in two runs and over 40 s in a third.
3. **Improve measurement precision.** Add an in-app timestamp for focused, authenticated home readiness. Repeat launches under comparable cache conditions. For browsing, record actual focus moves and test a larger grid that triggers texture eviction before tuning cache limits.
