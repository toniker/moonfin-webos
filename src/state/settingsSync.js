// Moonbase settings sync. Synced keys are pulled from the Moonfin plugin's profile envelope and
// pushed back to the active profile on every non-silent change (see the onChange at the end).
import { getFromStorage, saveToStorage } from '../services/storage.js'
import { getMoonfinResolvedProfile, getMoonfinSettings, saveMoonfinProfile, moonfinPing } from '../services/seerrApi.js'
import { getServerUrl, getApiKey, getServerType, getAuthHeader } from '../services/jellyfinApi.js'
import serverLogger from '../services/serverLogger.js'
import { FIXED_SETTING_KEYS } from '../context/defaultSettings.js'
import { normalizeRatingSources, ratingSourcesToServer } from '../utils/ratingSources.js'
import { normalizeSeasonalTheme } from '../utils/seasonalEffects.js'
import { normalizeSeasonalHiddenHolidays, normalizeSeasonalRowCountry } from '../utils/seasonalRow.js'
import { sharePending } from '../utils/sharePending.js'
import { isPlexServer } from '../utils/plexUrls.js'
import { blurFromServer } from '../utils/blurScale.js'
import { resolveSortOrder } from '../utils/homeRowSorting.js'
import { DATE_FORMATS } from '../utils/dateFormat.js'
import { DETAIL_ORIGINAL_TITLE_MODES, LIBRARY_ORIGINAL_TITLE_MODES } from '../utils/originalTitle.js'
import { SUBTITLE_FONTS } from '../services/subtitleFonts.js'
import * as settings from './settings.js'

const SERVER_TO_LOCAL = {
  enableMultiServerLibraries: 'unifiedLibraryMode',
  seasonalSurprise: 'seasonalTheme',
  browsingBlur: 'backdropBlurHome',
  cardFocusExpansion: 'cardFocusZoom',
  watchedIndicator: 'watchedIndicatorBehavior',
  posterSize: 'homeRowsPosterSize',
  mdblistShowRatingNames: 'showRatingLabels',
  homeRowsMdblistShowRatingNames: 'homeRowsShowRatingLabels',
  languageOverride: 'uiLanguage',
  autoplayNextEpisode: 'autoPlay',
  mediaSegmentCountdown: 'nextUpCountdownStyle',
  subtitlesTextWeight: 'subtitleBold',
  subtitlesHdrTextWeight: 'subtitleBoldHdr',
  subtitlesStrokeWidth: 'subtitleStrokeWidth',
  subtitlesShadow: 'subtitleDropShadow',
  subtitlesShadowIntensity: 'subtitleDropShadowIntensity',
  subtitlesShadowOffset: 'subtitleDropShadowOffset',
  subtitlesShadowBlur: 'subtitleDropShadowBlur',
  subtitlesFont: 'subtitleFont',
  unpauseRewindDuration: 'unpauseRewind',
  pgsDirectPlay: 'enablePgsRendering',
  confirmExit: 'exitConfirmation',
}
const LOCAL_TO_SERVER = Object.fromEntries(Object.entries(SERVER_TO_LOCAL).map(([s, l]) => [l, s]))

// Older names still read on a pull but never pushed. The current name wins when both are there.
const LEGACY_SERVER_KEYS = {
  DetailMetadataOrderTv: 'detailMetadataOrderTv',
  HiddenDetailMetadataTv: 'hiddenDetailMetadataTv',
  HiddenDetailSectionsTv: 'hiddenDetailSectionsTv',
}

const blurSetting = { toServer: (v) => String(v), fromServer: blurFromServer }

// Synced values are all JSON, so comparing structure is enough. Key order and webOS's _id don't count.
const sameSyncedValue = (left, right) => {
  if (left === right) return true
  if (!left || !right || typeof left !== 'object' || typeof right !== 'object') return false
  if (Array.isArray(left) !== Array.isArray(right)) return false
  const keys = Object.keys(left).filter((key) => key !== '_id')
  if (keys.length !== Object.keys(right).filter((key) => key !== '_id').length) return false
  return keys.every((key) => sameSyncedValue(left[key], right[key]))
}

// For choices the server names differently. This app's own names still read, since older builds
// sent them.
const words = (toServer) => {
  const fromServer = {}
  Object.keys(toServer).forEach((local) => {
    fromServer[local] = local
    fromServer[toServer[local]] = local
  })
  return { toServer: (v) => toServer[v], fromServer: (v) => fromServer[v] }
}

const rowSort = words({
  PlaylistOrder: 'playlistOrder', SortName: 'name', DateCreated: 'dateAdded', PremiereDate: 'premiereDate',
  OfficialRating: 'rating', Runtime: 'runtime', Random: 'random', CriticRating: 'criticRating', CommunityRating: 'communityRating',
})
const rowSortOrder = words({ Ascending: 'ascending', Descending: 'descending' })
// Each has a SortBy and a SortOrder that go together, since what Auto means depends on the sort.
const SORTED_ROWS = ['favoritesRow', 'collectionsRow', 'genresRow', 'playlistsRow', 'studiosRow']

// An older word for no preference, which is stored empty.
const trackLanguage = { fromServer: (v) => (v === 'anyLanguage' ? '' : v) }

// Below this a time is the seconds an older build sent, since nothing stored as milliseconds is this short.
const MIN_MS = 100
const seconds = {
  toServer: (v) => (typeof v === 'number' ? Math.round(v * 1000) : undefined),
  fromServer: (v) => (typeof v !== 'number' ? undefined : v < MIN_MS ? v : v / 1000),
}

// A choice this app doesn't offer is left out, so the one already picked stays.
const oneOf = (values) => ({ fromServer: (v) => (values.includes(v) ? v : undefined) })

const POSTER_SIZES_TO_SERVER = { default: 'medium', xlarge: 'extraLarge' }
const POSTER_SIZES_FROM_SERVER = { medium: 'default', extraLarge: 'xlarge' }
const posterSizeFromServer = oneOf(['small', 'default', 'large', 'xlarge', 'grandparents']).fromServer
const LIBRARY_POSTER_SIZES = ['small', 'medium', 'large', 'extraLarge']

// The plugin's admin defaults store an unset list as empty, which would hide every rating.
const surfaceRatingSources = {
  toServer: ratingSourcesToServer,
  fromServer: (v) => (Array.isArray(v) && v.length === 0 ? undefined : normalizeRatingSources(v)),
}

const subtitleWeight = { toServer: (v) => (v ? 700 : 400), fromServer: (v) => v >= 600 }

const VALUE_CONVERSIONS = {
  homeRowsPosterSize: {
    toServer: (v) => POSTER_SIZES_TO_SERVER[v] || v,
    fromServer: (v) => posterSizeFromServer(POSTER_SIZES_FROM_SERVER[v] || v),
  },
  dateFormat: oneOf(DATE_FORMATS),
  seasonalTheme: { fromServer: normalizeSeasonalTheme },
  libraryPosterSize: oneOf(LIBRARY_POSTER_SIZES),
  playlistPosterSize: oneOf(LIBRARY_POSTER_SIZES),
  mediaTypeBadgeBehavior: oneOf(['always', 'mixedRowsOnly', 'never']),
  seasonalRowCountry: { fromServer: normalizeSeasonalRowCountry },
  seasonalRowHiddenHolidays: { fromServer: normalizeSeasonalHiddenHolidays },
  subtitleBold: subtitleWeight,
  subtitleBoldHdr: subtitleWeight,
  subtitleFont: oneOf(['', ...SUBTITLE_FONTS.map((font) => font.family)]),
  // This app predates the foreign mode and calls the flagged one default.
  unpauseRewind: seconds,
  videoStartDelay: seconds,
  // The admin's default says shows.
  watchedIndicatorBehavior: words({ always: 'always', hideCount: 'hideUnwatched', episodesOnly: 'episodesOnly', never: 'never' }),
  genresRowItemFilter: words({ all: 'both', Movie: 'movies', Series: 'series' }),
  ...Object.fromEntries(SORTED_ROWS.map((row) => [`${row}SortBy`, rowSort])),
  ...Object.fromEntries(SORTED_ROWS.map((row) => [`${row}SortOrder`, rowSortOrder])),
  // The server only lists studios by name, so this row has fewer sorts.
  studiosRowSortBy: words({ SortName: 'name', Random: 'random' }),
  subtitleLanguage: trackLanguage,
  fallbackAudioLanguage: trackLanguage,
  fallbackSubtitleLanguage: trackLanguage,
  mdblistRatingSources: { toServer: ratingSourcesToServer, fromServer: normalizeRatingSources },
  homeRowsMdblistRatingSources: surfaceRatingSources,
  backdropBlurHome: blurSetting,
  detailOriginalTitleMode: oneOf(DETAIL_ORIGINAL_TITLE_MODES),
  libraryOriginalTitleMode: oneOf(LIBRARY_ORIGINAL_TITLE_MODES),
  detailExpandedTabs: oneOf([true, false]),
}

const FIXED_KEYS = new Set(FIXED_SETTING_KEYS)

export const SYNCABLE_KEYS = [
  'mergeContinueWatchingNextUp',
  'continueWatchingDefaultAction',
  'nextUpMaxDays',
  'hiddenContinueWatchingItems', 'hiddenNextUpSeries',
  'mdblistEnabled', 'mdblistRatingSources', 'tmdbEpisodeRatingsEnabled',
  'mdblistWatchingNowEnabled',
  'imdbTop250MoviesEnabled', 'imdbTop250TvShowsEnabled', 'imdbMostPopularMoviesEnabled',
  'imdbMostPopularTvShowsEnabled', 'imdbLowestRatedMoviesEnabled',
  'imdbRowsSortBy', 'imdbRowsSortOrder', 'tmdbRowsSortBy', 'tmdbRowsSortOrder', 'seerrRowsSortBy', 'seerrRowsSortOrder',
  'trailerVolume', 'unifiedLibraryMode', 'mergeLibrariesByType', 'seasonalTheme',
  'seasonalRowEnabled', 'seasonalRowCountry', 'seasonalRowHiddenHolidays', 'seasonalRowAllYear',
  'showRatingLabels',
  'showRatingBadges',
  'homeRowsMdblistEnabled', 'homeRowsMdblistRatingSources', 'homeRowsTmdbEpisodeRatingsEnabled',
  'homeRowsShowRatingLabels', 'homeRowsShowRatingBadges',
  'themeMusicEnabled', 'themeMusicVolume', 'themeMusicOnHomeRows',
  'dateFormat',
  'displayFavoritesRows', 'displayCollectionsRows', 'displayGenresRows', 'displayPlaylistsRows',
  'displayStudiosRows', 'playlistsRowShowEpisodes',
  ...SORTED_ROWS.map((row) => `${row}SortBy`), ...SORTED_ROWS.map((row) => `${row}SortOrder`),
  'genresRowItemFilter', 'collectionsRowShowEpisodes',
  'stillWatchingBehavior', 'watchedIndicatorBehavior', 'showPosterLabels',
  'playbackTimeAboveLeft', 'playbackTimeAboveCenter', 'playbackTimeAboveRight',
  'playbackTimeBelowLeft', 'playbackTimeBelowCenter', 'playbackTimeBelowRight',
  'autoPlay', 'nextUpBehavior', 'nextUpTimeout', 'nextUpCountdownStyle',
  'replaceSkipOutroWithNextUp',
  'detailsBackdropIntervalMs', 'backdropBlurHome',
  'detailOriginalTitleMode', 'detailExpandedTabs', 'fullScreenRows', 'homeRowsPosterSize',
  'episodePreviewEnabled', 'mediaPreviewMode', 'previewAudioEnabled', 'previewVolume',
  'hideDetailsMediaDescription', 'detailUseSeriesThumbnails', 'detailShowFullDate', 'hideHomeMediaDescription',
  'hideHomeWatchProgress', 'hideHomeUnwatchedCount', 'mediaTypeBadgeBehavior',
  'personPageSortOption', 'personPageGroupItems',
  'recentlyReleasedSeriesType', 'mergeRecentRowsByType', 'playlistsGroupByType', 'groupItemsIntoCollections',
  'useDetailedSubHeadings', 'showMediaDetailsOnLibraryPage', 'libraryCardTitles', 'libraryOriginalTitleMode', 'hideLibraryWatchProgress', 'hideLibraryUnwatchedCount',
  'libraryPosterSize', 'playlistPosterSize',
  'videoStartDelay', 'cinemaModeEnabled', 'cinemaModeEpisodesEnabled', 'cinemaModeSkipEnabled',
  'fallbackAudioLanguage', 'preferDefaultAudioTrack', 'preferAudioDescription',
  'fallbackSubtitleLanguage', 'preferExternalSubtitles',
  'quickSubtitleToggle', 'quickSubtitleToggleToast',
  'subtitleBold', 'subtitleBoldHdr', 'subtitleStrokeWidth', 'subtitleDropShadow', 'subtitleDropShadowIntensity',
  'subtitleDropShadowOffset', 'subtitleDropShadowBlur', 'subtitleFont',
  'assDirectPlay', 'enablePgsRendering',
  'resumeSubtractDuration', 'unpauseRewind', 'skipBackLength', 'showDescriptionOnPause',
  'controlsHideDelay',
  'playerZoomMode', 'mediaSegmentAutoHide',
  'exitConfirmation',
  'diagnosticLoggingEnabled', 'updateNotificationsEnabled',
  'uiLanguage',
  'mergeRadarrSonarrCalendars',
  'radarrCalendarShowCinema', 'radarrCalendarShowDigital', 'radarrCalendarShowPhysical',
  'radarrCalendarShowDate', 'sonarrCalendarShowDate', 'sonarrCalendarShowEpisodeInfo',
  'radarrCalendarHideDownloaded', 'sonarrCalendarHideDownloaded',
  'seerrShowMissingCollectionItems', 'showSeerrAvailabilityBadges',
  'calendarWeekStart', 'calendarScope', 'calendarShowEpisodes', 'calendarShowMovies',
  'calendarLibraryIds', 'calendarIncludeUnmonitored', 'calendarShowSpecials', 'calendarShowBadges', 'calendarColorBy',
  'calendarImageType', 'calendarSpoilerSafe', 'calendarSelectAction', 'calendarRequestButton', 'calendarRowSeeAll',
  'showNextAirDate',
  'themeMusicLoop',
  'classicHomeRowsPadding', 'modernHomeRowsPadding',
  'hideDetailsMediaDescriptionMovie', 'hideDetailsMediaDescriptionShow', 'hideDetailsMediaDescriptionSeason',
  'hideDetailsMediaDescriptionEpisode', 'hideDetailsMediaDescriptionBoxSet',
  'recommendationSystemSource', 'recommendationsApplyParentalRatingCap',
  'calendarReminders',
  'detailButtonsMaxVisible',
  'detailButtonOrderTv', 'hiddenDetailButtonsTv', 'osdButtonOrderTv', 'hiddenOsdButtonsTv',
  'detailMetadataOrderTv', 'hiddenDetailMetadataTv',
  'hiddenDetailSectionsTv',
  'cardFocusZoom',
].filter((key) => !FIXED_KEYS.has(key))

export const profileToLocal = (serverProfile) => {
  if (!serverProfile) return {}
  const local = {}
  for (const [rawKey, value] of Object.entries(serverProfile)) {
    if (value === null || value === undefined) continue
    const current = LEGACY_SERVER_KEYS[rawKey]
    if (current && serverProfile[current] != null) continue
    const key = current || rawKey
    const localKey = SERVER_TO_LOCAL[key] || key
    if (SYNCABLE_KEYS.includes(localKey)) {
      const conv = VALUE_CONVERSIONS[localKey]
      const converted = conv && conv.fromServer ? conv.fromServer(value) : value
      // Undefined means the stored value makes no sense here, so keep what we have.
      if (converted === undefined) continue
      local[localKey] = converted
    }
  }
  if (typeof local.hideDetailsMediaDescription === 'boolean') {
    if (local.hideDetailsMediaDescriptionMovie === undefined) local.hideDetailsMediaDescriptionMovie = local.hideDetailsMediaDescription
    if (local.hideDetailsMediaDescriptionEpisode === undefined) local.hideDetailsMediaDescriptionEpisode = local.hideDetailsMediaDescription
  }
  // The TMDB and MDBList keys are read only and never pushed back.
  if (serverProfile.tmdbApiKey !== undefined && serverProfile.tmdbApiKey !== null) local.tmdbApiKey = serverProfile.tmdbApiKey
  if (serverProfile.mdblistApiKey !== undefined && serverProfile.mdblistApiKey !== null) local.mdblistApiKey = serverProfile.mdblistApiKey
  return local
}

// With a key list only those keys go out, since every value sent outranks the admin's later
// defaults. Without one the whole profile goes.
export const localToProfile = (localSettings, keys) => {
  const wanted = keys ? new Set(keys) : null
  const sorts = SORTED_ROWS.map((row) => [`${row}SortBy`, `${row}SortOrder`]).filter((pair) => !wanted || pair.some((key) => wanted.has(key)))
  if (wanted) sorts.forEach((pair) => pair.forEach((key) => wanted.add(key)))
  const profile = {}
  for (const key of SYNCABLE_KEYS) {
    if (wanted && !wanted.has(key)) continue
    const value = localSettings[key]
    if (value === undefined || value === null) continue
    const serverKey = LOCAL_TO_SERVER[key] || key
    const conv = VALUE_CONVERSIONS[key]
    const converted = conv && conv.toServer ? conv.toServer(value) : value
    if (converted === undefined) continue
    profile[serverKey] = converted
  }
  // Auto has no name on the server, so it goes out as the direction it gives the row.
  sorts.forEach(([by, order]) => {
    if (localSettings[order] !== undefined) profile[order] = rowSortOrder.toServer(resolveSortOrder(localSettings[by], localSettings[order]))
  })
  return profile
}

const SYNC_PROFILES = ['global', 'desktop', 'mobile', 'tv']
const DEVICE_SYNC_PROFILE = 'tv'
export const activeSyncProfile = (syncProfile) => (SYNC_PROFILES.includes(syncProfile) ? syncProfile : DEVICE_SYNC_PROFILE)

// The active profile wins, then global, then the admin defaults.
export const resolveFromEnvelope = (envelope, adminDefaults, profile) => {
  const active = activeSyncProfile(profile)
  const sources =
    active === 'global'
      ? [envelope && envelope.global, adminDefaults]
      : [envelope && envelope[active], envelope && envelope.global, adminDefaults]
  const layers = sources.map((source) => profileToLocal(source))
  const firstWith = (key) => layers.find((layer) => layer[key] !== undefined)

  const resolved = {}
  for (const key of SYNCABLE_KEYS) {
    const layer = firstWith(key)
    if (layer) resolved[key] = layer[key]
  }
  // A direction from another profile than the sort's was picked for a different sort.
  SORTED_ROWS.forEach((row) => {
    const layer = firstWith(`${row}SortBy`)
    if (layer) resolved[`${row}SortOrder`] = layer[`${row}SortOrder`]
  })
  const tmdbLayer = firstWith('tmdbApiKey')
  if (tmdbLayer) resolved.tmdbApiKey = tmdbLayer.tmdbApiKey
  const mdblistLayer = firstWith('mdblistApiKey')
  if (mdblistLayer) resolved.mdblistApiKey = mdblistLayer.mdblistApiKey

  return resolved
}

// A burst of changes goes out as one request a second later, carrying the newest values.
const PUSH_DEBOUNCE_MS = 1000
let pushTimer = null
let pendingPush = null
let inFlightPush = null
// Keys changed here that the server hasn't taken yet. A pull landing in between keeps them.
const unpushedKeys = new Set()
// Bumped when the marks are thrown away, so a late send leaves newer marks alone.
let markGeneration = 0
// A push sent while the login pull resolves would lay fresh-install defaults over the profile.
let holdPushesForLoginSync = false
let creds = null

const flushProfilePush = () => {
  if (pushTimer) {
    clearTimeout(pushTimer)
    pushTimer = null
  }
  if (!pendingPush) return inFlightPush || Promise.resolve()
  const { serverUrl, token, profile } = pendingPush
  pendingPush = null
  const sent = Array.from(unpushedKeys)
  if (sent.length === 0) return inFlightPush || Promise.resolve()
  const generation = markGeneration
  inFlightPush = saveMoonfinProfile(profile, localToProfile(settings.all(), sent), serverUrl, token)
    .then(() => {
      if (generation !== markGeneration) return
      sent.forEach((key) => unpushedKeys.delete(key))
    })
    .catch((e) => console.warn(`[settingsSync] pushing the ${profile} profile failed:`, e.message))
  return inFlightPush
}

const forgetUnpushedMarks = () => {
  unpushedKeys.clear()
  markGeneration += 1
}

// Settles even when the server is unreachable, so a reload after it always happens.
export const flushSettingsPush = (timeoutMs = 2000) =>
  Promise.race([
    Promise.resolve().then(flushProfilePush),
    new Promise((resolve) => setTimeout(resolve, timeoutMs)),
  ]).catch(() => {})

const noteChanged = (keys) => {
  const synced = keys.filter((key) => SYNCABLE_KEYS.includes(key))
  if (!synced.length || !settings.get('useMoonfinPlugin')) return
  const profile = activeSyncProfile(settings.get('syncProfile'))
  if (pendingPush && pendingPush.profile !== profile) {
    flushProfilePush()
    forgetUnpushedMarks()
  }
  synced.forEach((key) => unpushedKeys.add(key))
  if (!creds) return
  pendingPush = { serverUrl: creds.serverUrl, token: creds.token, profile }
  if (holdPushesForLoginSync) return
  if (pushTimer) clearTimeout(pushTimer)
  pushTimer = setTimeout(flushProfilePush, PUSH_DEBOUNCE_MS)
}

// Keep Auto when the server echoes the resolved sort order.
const comesFromHere = (key, incoming, prev, resolved) => {
  if (!key.endsWith('SortOrder') || prev[key] !== 'auto') return false
  const by = key.replace('SortOrder', 'SortBy')
  return resolveSortOrder(resolved[by] || prev[by], 'auto') === incoming
}

// Reads the plugin's profile and applies what changed. Only reads from the server.
const pullFromServer = async (serverUrl, token) => {
  try {
    creds = { serverUrl, token }
    const before = settings.all()
    let adminDefaults = null
    let pluginAnswered = false
    try {
      const ping = await moonfinPing(serverUrl, token, activeSyncProfile(before.syncProfile))
      pluginAnswered = !!ping && ping.installed !== false && ping.settingsSyncEnabled !== false
      if (ping && ping.defaultSettings) adminDefaults = ping.defaultSettings
    } catch (e) {
      // the ping is optional
    }
    const serverData = await getMoonfinSettings(serverUrl, token)
    if (!serverData && !adminDefaults) return pluginAnswered ? 'empty' : 'unavailable'

    const resolved = resolveFromEnvelope(serverData, adminDefaults, settings.get('syncProfile'))
    const hasServerValues =
      resolved.tmdbApiKey !== undefined || resolved.mdblistApiKey !== undefined || SYNCABLE_KEYS.some((key) => resolved[key] !== undefined)
    if (!hasServerValues) return pluginAnswered ? 'empty' : 'unavailable'
    const prev = settings.all()
    const patch = {}
    for (const key of SYNCABLE_KEYS) {
      const incoming = resolved[key]
      if (incoming === undefined || unpushedKeys.has(key) || sameSyncedValue(incoming, prev[key])) continue
      // Changed here while the server's answer was on its way.
      if (prev[key] !== before[key] || comesFromHere(key, incoming, prev, resolved)) continue
      patch[key] = incoming
    }
    if (resolved.tmdbApiKey !== undefined && resolved.tmdbApiKey !== prev.tmdbApiKey) patch.tmdbApiKey = resolved.tmdbApiKey
    if (resolved.mdblistApiKey !== undefined && resolved.mdblistApiKey !== prev.mdblistApiKey) patch.mdblistApiKey = resolved.mdblistApiKey
    if (Object.keys(patch).some((key) => !sameSyncedValue(patch[key], prev[key]))) settings.update(patch, { silent: true })
    return 'applied'
  } catch (e) {
    console.warn('[settingsSync] pull failed:', e.message)
    return 'error'
  }
}

const syncFromServer = sharePending((serverUrl, token) => `${serverUrl}|${token}`, pullFromServer)

// Tracks which servers went through the first plugin detection, so a server without the
// plugin isn't probed on every sign-in.
const PLUGIN_SYNC_INIT_KEY = 'pluginSyncInitialized'
const PLUGIN_SYNC_MARK = 2
const normalizeServerKey = (serverUrl) => (serverUrl || '').replace(/^https?:\/\//i, '').replace(/\/+$/, '').toLowerCase()

const isServerSyncInitialized = async (serverUrl) => {
  const key = normalizeServerKey(serverUrl)
  if (!key) return false
  const map = await getFromStorage(PLUGIN_SYNC_INIT_KEY)
  const mark = map && map[key]
  // A Plex server marked before Moonbase for Plex existed is looked at once more.
  return isPlexServer(serverUrl) ? mark === PLUGIN_SYNC_MARK : Boolean(mark)
}

const markServerSyncInitialized = async (serverUrl) => {
  const key = normalizeServerKey(serverUrl)
  if (!key) return
  const map = (await getFromStorage(PLUGIN_SYNC_INIT_KEY)) || {}
  if (map[key] === PLUGIN_SYNC_MARK) return
  map[key] = PLUGIN_SYNC_MARK
  await saveToStorage(PLUGIN_SYNC_INIT_KEY, map)
}

const running = {}

// The first time a server is seen it detects the plugin and, when it answers, turns sync on and
// pulls. After that it pulls only while sync stays on.
export const syncOnLogin = async (serverUrl = getServerUrl(), token = getApiKey()) => {
  if (!serverUrl || !token) return
  if (!creds || creds.serverUrl !== serverUrl) forgetUnpushedMarks()
  creds = { serverUrl, token }
  const key = normalizeServerKey(serverUrl)
  if (!key || running[key]) return
  running[key] = true
  holdPushesForLoginSync = true
  try {
    if (await isServerSyncInitialized(serverUrl)) {
      if (settings.get('useMoonfinPlugin')) await syncFromServer(serverUrl, token)
      return
    }
    const outcome = await syncFromServer(serverUrl, token)
    if (outcome === 'applied' || outcome === 'empty') {
      settings.set('useMoonfinPlugin', true, { silent: true })
      await markServerSyncInitialized(serverUrl)
    } else if (outcome === 'unavailable') {
      await markServerSyncInitialized(serverUrl)
    }
  } finally {
    running[key] = false
    holdPushesForLoginSync = false
    // Anything queued while the pull ran goes out now with the merged settings.
    if (pendingPush && !pushTimer) pushTimer = setTimeout(flushProfilePush, PUSH_DEBOUNCE_MS)
    applyLogging()
  }
}

// Takes in what other devices changed. Whatever waits here goes out first, so the pull can't bring an
// older value back over it.
let latestPull = Promise.resolve()
export const pullLatestSettings = () => {
  latestPull = latestPull.catch(() => {}).then(async () => {
    if (!creds || holdPushesForLoginSync) return
    if (!settings.get('useMoonfinPlugin')) {
      return
    }
    await flushProfilePush()
    await syncFromServer(creds.serverUrl, creds.token)
    applyLogging()
  })
  return latestPull
}

const currentCreds = () => creds || { serverUrl: getServerUrl(), token: getApiKey() }

// Picking a profile only moves where automatic sync points. A change still waiting goes to the old
// profile first, and nothing is fetched, so the device keeps what it shows until the next sync or
// a Load.
export const selectSyncProfile = (profile) => {
  if (!SYNC_PROFILES.includes(profile)) return
  if (activeSyncProfile(settings.get('syncProfile')) !== profile) {
    flushProfilePush()
    forgetUnpushedMarks()
  }
  settings.set('syncProfile', profile === DEVICE_SYNC_PROFILE ? '' : profile)
}

// Load and Save on the profile sync follows. Load lays the server's profile over this device
// without sending anything back, so a queued push of the values it replaces is dropped. Resolves
// false when the profile holds nothing.
// shortcut: no Reset, which deletes the profile on the server. Add resetProfile if it's wanted.
export const loadSyncProfile = async () => {
  const c = currentCreds()
  const resolved = await getMoonfinResolvedProfile(activeSyncProfile(settings.get('syncProfile')), c.serverUrl, c.token)
  if (!resolved) return false
  if (pushTimer) clearTimeout(pushTimer)
  pushTimer = null
  pendingPush = null
  forgetUnpushedMarks()
  const local = profileToLocal(resolved)
  settings.update(local, { silent: true })
  applyLogging()
  return true
}

export const saveSyncProfile = () => {
  const c = currentCreds()
  return saveMoonfinProfile(activeSyncProfile(settings.get('syncProfile')), localToProfile(settings.all()), c.serverUrl, c.token)
}

// The logging switches reach the logger here rather than from the Settings screen, so one turned
// on survives a restart. Values pulled from the server arrive silently, so the login sync and a
// Load apply them too.
let loggerReady = false
const LOGGING_KEYS = ['serverLogging', 'diagnosticLoggingEnabled']
const applyLogging = () => {
  if (!loggerReady) {
    loggerReady = true
    serverLogger.init({
      getAuth: () => ({ serverUrl: getServerUrl(), accessToken: getApiKey(), serverType: getServerType(), authHeader: getAuthHeader() }),
    })
  }
  serverLogger.setEnabled(settings.get('serverLogging') === true)
  serverLogger.setRecording(settings.get('diagnosticLoggingEnabled') === true)
}

// Changes made anywhere in the app go out to the profile, values pulled from it don't.
settings.onChange((keys) => {
  noteChanged(keys)
  if (keys.some((k) => LOGGING_KEYS.includes(k))) applyLogging()
})
