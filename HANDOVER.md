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

## Next steps in priority order

1. **Reduce HDR10 seek latency.** Repeat `hdr` on the same source. Measure playlist fetch, first segment availability and player buffering separately for startup and seeking. Preserve `videoDirect=true`, `audioDirect=false` and panel HDR10. Keep URLs, tokens and media identifiers out of reports.
2. **Verify audio and sustained playback.** Arrange an audible check with the owner for language, sync and receiver output. Exercise explicit track changes, subtitles and resume. Try a sustained stream closer to 120 Mbps if available. The highest measured source was 68.2 Mbps and the native decoder supplied no useful dropped-frame counters.
3. **Improve measurement precision.** Add an in-app timestamp for focused, authenticated home readiness. Repeat launches under comparable cache conditions. For browsing, record actual focus moves and test a larger grid that triggers texture eviction before tuning cache limits.
