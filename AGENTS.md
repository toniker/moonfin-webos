# Moonfin for the LG C5

This fork targets the LG C5 running webOS 26 (Chromium 132) with Jellyfin.
Read [HANDOVER.md](HANDOVER.md) for measured baselines and open work. Use
the [fork README](README.md#build-and-validate) and `package.json` for build
commands, not the upstream multi-platform instructions in `CONTRIBUTING.md`.
Keep native calls in `src/platform/webos/` and use the platform abstraction
from shared code.

## Validate changes

- After every change, run `npm run check` and `npm run test:tv:full` before
  handing back the work. For bundle changes also run `npm run build:webos`.
  Report failures or unavailable TV checks explicitly. Desktop results do
  not establish TV playback or performance.
- Follow [TV validation](README.md#tv-validation). The full suite reads
  `TV_IP` from `.env.local`, builds and installs Moonfin SolidTV
  (`org.moonfin.solidtv`), launches it and checks rendering, focus, silent
  H.264 playback, Jellyfin streaming and focus restoration. The owner
  authorizes this playback and any resulting watch history changes.
  Use `npm run test:tv` for quick intermediate checks. It skips Jellyfin.
  Leave production (`org.moonfin.webos`) and its storage untouched. Always
  pass the test app ID to `tools/browser-probe.js`; it defaults to production.
- The smoke test uses a silent H.264 clip. For authenticated profiling, confirm
  the test app is signed in, foregrounded and idle. Playback can change watch
  history. Coordinate audible tests with the owner to verify language, sync
  and receiver output.

## Measure optimizations

Run `node tools/profile-tv.mjs "$TV_IP" MODE` with a [documented mode](README.md#profile-a-signed-in-c5).
Archive `out/profile/MODE.json` before rerunning that mode; it is overwritten.
Compare the same source, bitrate, tracks, seek distance and cache conditions.
Record reproducible results and remaining uncertainties in `HANDOVER.md`.
Keep TV addresses, URLs, tokens and media identifiers out of reports and commits.

1. Prioritize HDR10 seek latency. In `hdr`, time playlist fetch, first segment
   availability and player buffering separately for startup and the 45-second
   forward seek. Preserve panel HDR10, `videoDirect=true` and `audioDirect=false`
   on the DTS-only reference source. Jellyfin's session label alone is unreliable.
2. Recheck `detail` and `dv` for Dolby Vision Direct Play. Respect manual bitrate
   and track choices. Keep the automatic 120 Mbps ceiling and same-language
   playable audio preference. Preserve HLS origin, resolution and bitrate checks
   and fall back to the master playlist if no suitable variant is available.
   Exercise track changes, subtitles and resume. The ceiling is not evidence
   of sustained playback at that rate.
3. For startup, measure when the authenticated home screen has focus, not just
   when the page loads. For browsing, count actual focus moves, not key events
   or draws. Reproduce texture eviction on a large grid before tuning cache limits.
