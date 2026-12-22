// Local settings, stored under the 'settings' key earlier versions used. get() and all() read
// store.settingsVersion, which bumps on every change, so a memo or JSX that reads a setting runs
// again when settings change. Listeners (settingsSync) hear every change except silent ones, which
// are values pulled from the server.
import { defaultSettings, FIXED_SETTING_KEYS } from '../context/defaultSettings.js'
import { getFromStorage, saveToStorage } from '../services/storage.js'
import { withoutRetiredRows } from '../utils/homeLayout.js'
import { migrateBlurs } from '../utils/blurScale.js'
import { getStore } from './store.js'

let settings = { ...defaultSettings }
let saveTimer = null
const listeners = []
const fixedSettingKeys = new Set(FIXED_SETTING_KEYS)
const retiredSettingKeys = [
  'customHomeRows', 'excludedGenres', 'autoAdvance', 'autoAdvanceInterval',
  'featuredContentType', 'featuredItemCount', 'mediaBarRowPeek', 'featuredTrailerPreview',
  'featuredTrailerMuted', 'mediaBarTrailerCaptions', 'mediaBarOverlayColor', 'mediaBarOverlayOpacity',
  'mediaBarSourceType', 'mediaBarSortOrder', 'mediaBarNewReleaseBanner', 'mediaBarNewReleaseDays',
  'mediaBarNewReleaseKinds', 'mediaBarNewMovieDays', 'mediaBarNewMovieDetail', 'mediaBarFollowedFirst',
  'mediaBarLibraryIds', 'mediaBarCollectionIds', 'mediaBarExternalLists', 'mediaBarMdblistEnabled',
  'mediaBarMdblistRatingSources', 'mediaBarShowRatingLabels', 'mediaBarShowRatingBadges',
  'seasonalDensity', 'seasonalFollower', 'minimalistEpisodeDetails',
]
const retiredSettingKeySet = new Set(retiredSettingKeys)
const copyDefault = (value) => {
  if (Array.isArray(value)) return value.map((entry) => (entry && typeof entry === 'object' ? { ...entry } : entry))
  if (value && typeof value === 'object') return { ...value }
  return value
}

export const onChange = (fn) => {
  listeners.push(fn)
}

const tell = (keys, options) => {
  if (options && options.silent) return
  listeners.forEach((fn) => fn(keys))
}

const track = () => getStore().settingsVersion

// The Tizen and webOS playback code reads the TrueHD opt-in from localStorage, since it can't reach this store.
const mirrorTruehd = () => {
  try {
    if (settings.experimentalTruehd) window.localStorage.setItem('moonfin.experimentalTruehd', 'true')
    else window.localStorage.removeItem('moonfin.experimentalTruehd')
  } catch (e) {}
}

const bump = () => {
  const s = getStore()
  s.settingsVersion = s.settingsVersion + 1
}

export const loadSettings = async (stored) => {
  if (stored === undefined) stored = await getFromStorage('settings')
  settings = { ...defaultSettings, ...(stored || {}) }
  let needsPersist = false
  // Discard preferences for features removed from this fork.
  for (const key of [
    'customThemeId', 'showShuffleButton', 'shuffleContentType', 'showLiveTvButton', 'liveTvSkipGuide', 'liveTvChannelSortBy',
    'displayRewatchRow', 'rewatchIncludeMovies', 'rewatchIncludeShows', 'rewatchIncludeCollections', 'rewatchSortBy',
    'sinceYouWatchedSource', 'sinceYouWatchedSourceItem', 'sinceYouWatchedSourceType', 'sinceYouWatchedIncludeWatched',
    'xboxNativePlayer', 'xboxDolbyVision', 'xboxPassthrough',
    'loadingAnimationImage', 'loadingAnimationSize', 'loadingAnimationPosition', 'loadingAnimationSpeed', 'showLoadingAnimationText',
    'visualTheme', 'themeScreenLayouts', 'themeMediaBarLayout',
    ...retiredSettingKeys,
  ]) {
    if (Object.prototype.hasOwnProperty.call(settings, key)) needsPersist = true
    delete settings[key]
  }
  settings.homeRows = withoutRetiredRows(settings.homeRows)
  if (stored && stored.blurScale !== 25) {
    settings = migrateBlurs(settings)
    persist()
  }
  if (stored && stored.hideDetailsMediaDescription === true) {
    if (stored.hideDetailsMediaDescriptionMovie === undefined) settings.hideDetailsMediaDescriptionMovie = true
    if (stored.hideDetailsMediaDescriptionEpisode === undefined) settings.hideDetailsMediaDescriptionEpisode = true
  }
  FIXED_SETTING_KEYS.forEach((key) => {
    const value = copyDefault(defaultSettings[key])
    if (
      stored &&
      Object.prototype.hasOwnProperty.call(stored, key) &&
      JSON.stringify(stored[key]) !== JSON.stringify(value)
    ) needsPersist = true
    settings[key] = value
  })
  if (needsPersist) persist()
  mirrorTruehd()
  // Anything computed from the defaults before this ran computes again.
  bump()
  return settings
}

export const get = (key) => {
  track()
  return settings[key]
}
export const all = () => {
  track()
  return settings
}

const persist = () => {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => saveToStorage('settings', settings), 300)
}

export const set = (key, value, options) => {
  if (settings[key] === value) return
  update({ [key]: value }, options)
}

export const update = (patch, options) => {
  patch = Object.fromEntries(
    Object.entries(patch).filter(([key]) => !fixedSettingKeys.has(key) && !retiredSettingKeySet.has(key)),
  )
  if (Object.keys(patch).length === 0) return
  settings = { ...settings, ...patch }
  mirrorTruehd()
  persist()
  bump()
  tell(Object.keys(patch), options)
}
