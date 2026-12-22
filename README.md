# Moonfin for the LG C5

This personal fork of [Moonfin Smart-TV](https://github.com/Moonfin-Client/Smart-TV) targets webOS 26 with Chromium 132. It builds a single webOS package for Jellyfin.

The interface is built with [SolidTV](https://github.com/solid-tv/solid), SolidJS on a fork of the LightningJS renderer, and draws every screen into one WebGL canvas, with the video playing underneath it.

## Features

Open [the feature dashboard](features.html) locally to review the remaining features by number.

- **Playback** through webOS Starfish, with direct play, remux and server transcoding.
- **Audio** follows the connected output and passthrough settings. Experimental TrueHD requires an explicit opt-in and a compatible setup.
- **Multiple Jellyfin servers** with merged libraries, user profiles, sign-in PINs and Quick Connect.
- **A setup wizard on first run** that walks you through the look of the app with live previews built from your own artwork, including ten detail screen styles, with Frost as the default, and four extra looks for the top bar and sidebar. Settings show a live preview of what each setting changes.
- **A proper on-screen keyboard** in four styles with layouts that follow your language, plus sign-in that finds servers on your network by itself.
- **Native Seerr integration** for browsing, discovering, and requesting content in HD or 4K from your TV, with requests, issue reporting, and a watchlist button built into the detail screen. Season and collection requests start in HD. If only 4K is available, turn on 4K before submitting.
- **A Calendar** of upcoming episodes and movies from Sonarr and Radarr, and **smart search** that finds titles from a few words describing them, through the Moonbase plugin.
- **Advanced subtitles**, including PGS image subtitles, styled ASS/SSA through libass, dual subtitles, and in-app subtitle downloads in up to five languages at once.
- **The Glass theme**, a dark frosted-glass look with a focus color you can set yourself.
- **A featured media bar** with six layouts, including the rounded Aya hero, over **Carousel home rows** that show the focused title's details in a panel under each row. Each row can also have its own look, Carousel, Modern or Classic. Rows can also come from IMDb, TMDB, MDBList and JustWatch charts, Seerr, Sonarr and Radarr, and your own lists, see [Home Rows](https://github.com/Moonfin-Client/Plugin/wiki/Home-Rows).
- **Personal ratings** as a like, stars, or a score out of ten, with half and quarter steps on Jellyfin, usable as a library filter.
- **Notifications and avatars** through Moonbase: choose your alerts and look back at old ones, and pick a profile picture from a big set of people and animals.
- **Live playback statistics** show buffer and bitrate information.
- **Performance Mode** defaults to High and supports manual overrides.

## Screenshots

<p align="center">
  <img src="images/1-home.webp" width="100%" alt="Home screen with the featured media bar" />
</p>
<p align="center">
  <img src="images/2-playback.webp" width="49%" alt="Player with trickplay thumbnails and the subtitle menu" />
</p>
<p align="center">
  <img src="images/3-details.webp" width="49%" alt="The five detail screen styles" />
  <img src="images/4-mediabars.webp" width="49%" alt="The six media bar styles" />
</p>
<p align="center">
  <img src="images/8-home-rows.webp" width="49%" alt="Modern and Classic home rows" />
  <img src="images/6-navigation.webp" width="49%" alt="Top and Sidebar navigation" />
</p>

**Disclaimer:** Screenshots shown in this documentation feature media content, artwork, and actor likenesses for demonstration purposes only. None of the media, studios, actors, or other content depicted are affiliated with, sponsored by, or endorsing the Moonfin client or the Jellyfin project. All rights to the portrayed content belong to their respective copyright holders. These screenshots are used solely to demonstrate the functionality and interface of the application.

## Build and validate

Use Node.js 24 or newer, npm and the webOS CLI with `ares-package` on your PATH. Run the following from the repository root.

```sh
npm ci
npm run check
npm run package:webos
```

The release in `out/Moonfin_webOS_v*.ipk` uses `org.moonfin.webos` and includes its Luna service. Installing it replaces the release on the TV. The SystemJS loader supports lazy chunks under `file://`. Vite labels these files `legacy` even though the only target is Chromium 132.

### Desktop snapshots

The suite uses the SolidTV screen preferences captured on 22 December 2026, with a fixed clock and snow animation. It runs against the snapshots account without connecting to the TV.

Run `npx playwright install chromium --only-shell`, export `JELLYFIN_URL` with the server's HTTPS origin, then run `node tools/visual-login.mjs <private-password-file>` once for the snapshots account. The session stays in `~/.moonfin-visual/session.json`. Run `npm run test:visual` to compare Home and Nouveau Details for the first movie by sort name. Review live artwork changes before updating `tools/visual-baselines` with `npm run test:visual -- --update-snapshots`. Keep `out/visual` private.

## TV validation

The TV test requires SSH key access as root on port 22, the TV's developer installer and the webOS debugging endpoint on port 9998. Install FFmpeg with libx264 on the development machine. Set `TV_IP` in the ignored `.env.local` at the repository root. An exported variable takes precedence, and an explicit host argument overrides both.

```sh
npm run test:tv       # install, launch, render and decode a silent local clip
npm run test:tv:full  # also play a movie from the signed-in Jellyfin account
```

This builds and installs or replaces **Moonfin SolidTV** (`org.moonfin.solidtv`), brings it to the foreground and leaves it installed. It keeps release storage separate and omits the release Luna service. The command records the system, IPK size, loaded entry, canvas, focus, texture use, browser APIs, native font loading and playback of a generated silent H.264 clip in `out/probe/latest.json`. A failed assertion exits nonzero. The clip runs in a video element. The full run requires a saved Jellyfin login in SolidTV. It opens the player directly with a movie near 6 Mbps up to 1080p, longer than 30 minutes and without a resume point. It mutes the video, checks for a playing event, video dimensions, current frame data and three seconds of progress. It also requires 20 non-dropped frames when counters work (the native player can report zero throughout playback). It then verifies playback stops and focus returns to the previous route. This can change watch history. The full report includes a `stream` section. Neither test verifies picture quality, panel HDR output, audio sync or receiver passthrough.

To inspect an already running build without installing anything, use `tools/tv-probe.sh root@TV_IP` and `node tools/browser-probe.js TV_IP org.moonfin.solidtv`. Both print JSON. The browser probe defaults to the release app when the ID is omitted.

### C5 playback defaults

Automatic streaming uses a 120 Mbps ceiling. A manual bitrate setting takes precedence. For automatic Direct Play, Moonfin prefers a playable track in the same language when the preferred mix is unsupported. An explicit track choice still takes precedence.

For eligible Jellyfin audio conversions, Moonfin looks for an HDR HEVC variant in the HLS master playlist. It checks the source resolution, bitrate limit and server origin before selecting the variant. If the playlist cannot be read or no variant qualifies, webOS receives the master playlist.

### Profile a signed-in C5

See the [C5 handover](HANDOVER.md) for measured results and the next tests.

Run `node tools/profile-tv.mjs TV_IP MODE` with Moonfin SolidTV in the foreground and Jellyfin signed in. The profiler uses the existing session and writes timing data to `out/profile/MODE.json`. Each run replaces that mode's previous report. It leaves the app package and settings intact.

| Mode | Workload |
| --- | --- |
| `launch` | Close and reopen the test app three times over SSH, keeping its caches |
| `reload` | Reload the page three times with the browser cache enabled |
| `browse` | Send four sets of 12 down and 12 up presses on an open library grid |
| `extended` | Run eight grid cycles with 12 down, four right, four left and 12 up presses, then wait 12 seconds for texture cleanup |
| `dv`, `hdr` | Play the highest-bitrate eligible 4K Dolby Vision or HDR10 movie |
| `hdr-stages` | Repeat `hdr` while timing playlist, segment and buffering stages for startup and seeking |
| `ac3` | Request AC-3 for the Dolby Vision selection without specifying the source |
| `detail`, `detail-ac3` | Pass the source ID as the Details screen does, using automatic audio or an explicit AC-3 track |
| `light` | Play the eligible Dolby Vision movie nearest 18 Mbps |

Playback uses up to 100 Jellyfin results, skips titles with resume progress and seeks forward 45 seconds. It may affect watch history. Compare source bitrate and audio tracks across runs to confirm the same selection. The video element is muted during the run, so these tests cannot confirm audible output. The display probe reads LG's active video output and picture mode every five seconds via SSH. For audio-only conversion, check that `session.videoDirect` is true, `session.audioDirect` is false and the panel reports HDR. The session method alone can misidentify video transcoding as Direct Stream.

In `hdr-stages`, `stages.startup.summary` and `stages.seek.summary` give milliseconds from the playback or seek request, except `playlistMs`, which is the fetch duration, and `firstSegmentToPlayingMs`, which is the gap between those events. The webOS player hides its own requests, so the profiler requests the same playlist and two segments 300 ms after loading or seeking starts. It times the first byte and cancels each body. These are upper bounds on availability and the extra requests can affect timing, so confirm totals against `hdr`. Segment `bytes` is the server's reported size. `masterPlaylist` times the app's own fetch.

Launch timing starts at browser navigation and ends on the first poll with an authenticated, focused page and canvas. The poll interval is 125 ms. Browsing measures CPU time in the renderer and browser animation frame intervals. Cleanup rows report elapsed milliseconds, CPU milliseconds and bytes freed. Only key presses followed by a draw within 220 ms count toward key-to-draw latency.

Playback event rows contain event name, elapsed milliseconds, media seconds, ready state and error code. Sample rows contain elapsed milliseconds, media seconds, buffered seconds, total frames, dropped frames and ready state. Zero total frames means the native decoder supplied no usable frame counter. For startup, use the final `playing` event before the seek when the player retries. For seek recovery, use the next `playing` event after `seekAt`.

## Documentation

The deeper reference material lives in the [Wiki](https://github.com/Moonfin-Client/Smart-TV/wiki):

| Page | What it covers |
|------|----------------|
| [Features](https://github.com/Moonfin-Client/Smart-TV/wiki/Features) | The full feature list, section by section |
| [Playback and Codecs](https://github.com/Moonfin-Client/Smart-TV/wiki/Playback-and-Codecs) | Video pipelines, direct play and fallback, audio passthrough, and subtitles |
| [Installation and Sideloading](https://github.com/Moonfin-Client/Smart-TV/wiki/Installation-and-Sideloading) | Which release file to pick, and how to sideload on Samsung and LG |
| [Getting Started](https://github.com/Moonfin-Client/Smart-TV/wiki/Getting-Started) | Connecting to your server, Quick Connect, the setup wizard, and the settings worth a look on day one |
| [User Guide](https://github.com/Moonfin-Client/Smart-TV/wiki/User-Guide) | The remote inside the player, typing on a TV, themes, home rows, and parental controls |
| [Common Problems](https://github.com/Moonfin-Client/Smart-TV/wiki/Common-Problems) | Plain fixes for connection, login, install, playback, sound and subtitle trouble |
| [Seerr Setup](https://github.com/Moonfin-Client/Smart-TV/wiki/Seerr-Setup) | Connecting Seerr through the Moonfin server plugin |
| [Building from Source](https://github.com/Moonfin-Client/Smart-TV/wiki/Building-from-Source) | Build scripts, the Tizen variants, and dev servers |
| [Development](https://github.com/Moonfin-Client/Smart-TV/wiki/Development) | Project structure, platform abstraction, and developer notes |
| [Collecting Logs](https://github.com/Moonfin-Client/Smart-TV/wiki/Collecting-Logs) | Diagnostic logging and what to attach to an issue |

## Contributing

Contributions are welcome. Check the existing issues first, open an issue before starting a large change, match the existing code style, and test on real Samsung or LG hardware where you can. See [Development](https://github.com/Moonfin-Client/Smart-TV/wiki/Development) for how the codebase is laid out and how platform-specific code is kept isolated.

To submit a change, fork the repo, create a feature branch, make your changes with clear commit messages, and open a pull request with a clear description.

## Help translate Moonfin [here](https://translate.moonfin.io/projects/moonfin/smart-tv/)

<a href="https://translate.moonfin.io/projects/moonfin/smart-tv/">
  <img
    src="https://translate.moonfin.io/widget/moonfin/smart-tv/multi-auto.svg"
    alt="Moonfin SmartTV translation status by language"
  />
</a>

## Support and Community

- **Issues** for bugs and feature requests: [GitHub Issues](https://github.com/Moonfin-Client/Smart-TV/issues)
- **Discussions** for questions and ideas: [GitHub Discussions](https://github.com/Moonfin-Client/Smart-TV/discussions)
- **Jellyfin** for server-related questions: [jellyfin.org](https://jellyfin.org)

## Credits

Moonfin is built on the work of others:

- **[Jellyfin Project](https://jellyfin.org)** for the media server
- **[SolidTV](https://github.com/solid-tv/solid)**, **[SolidJS](https://www.solidjs.com)** and **[LightningJS](https://lightningjs.io)** for the framework and the renderer it draws with
- **Jellyfin Tizen and webOS Contributors** for the original clients
- **Moonfin Contributors** for everything they have added to the project

## License

This project is licensed under the MPL 2.0 license. Some parts incorporate content licensed under the Apache 2.0 license. All images are taken from and licensed under the same license as https://github.com/jellyfin/jellyfin-ux. See the [LICENSE](LICENSE) file for details.

---
<p align="center">
   <strong>Moonfin for Smart TVs</strong> is an independent client and isn't affiliated with the Jellyfin, Emby or Silo projects or with Plex.<br>
   <a href="https://github.com/Moonfin-Client">Back to main Moonfin project</a>
</p>
