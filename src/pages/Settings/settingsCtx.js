// The context the settings schema resolves its rows with: the settings, what the device and
// server offer, and the actions a row's press calls. loadCtx reads what has to come from the
// server once Settings opens.
import $L from '../../services/i18n.js'
import * as settings from '../../state/settings.js'
import * as sync from '../../state/settingsSync.js'
import * as auth from '../../state/auth.js'
import { checkSeerr, seerrState } from '../../state/seerr.js'
import { saveToStorage } from '../../services/storage.js'
import { loadStrings } from '../../services/i18n.js'
import * as seerrApi from '../../services/seerrApi.js'
import { api, getApiKey, getAuthHeader, getServerType, getServerUrl, getUserId } from '../../services/jellyfinApi.js'
import { findPlexMoonbase, plexMoonbaseBase } from '../../services/plexMoonbase.js'
import { fetchWithTimeout } from '../../utils/fetchTimeout.js'
import { getDeviceCapabilities, clearCapabilitiesCache } from '../../services/deviceProfile.js'
import { NOTIFICATION_PREF_DEFAULTS, loadNotificationPrefs, setNotificationPref, subscribeNotificationPrefs } from '../../services/notificationPrefs.js'
import { isWebOS } from '../../platform.js'
import { isSignInPinEnabled, signInPinFor } from '../../utils/signInPin.js'
import { RATING_SETTING_KEYS, ratingKey } from '../../utils/ratingSources.js'
import { defaultSettings } from '../../context/defaultSettings.js'
import { SCHEMA_BY_KEY, resolve } from './settingsSchema.js'
import { LOADERS } from './screens/index.js'
import { getSubtitleLanguageOptions } from './settingsOptions.js'
import { MAX_SUBTITLE_DOWNLOAD_LANGUAGES } from '../../ui/components/modals/remoteSubtitleUtils.js'

const asOptions = (items) => items.map((item) => ({ value: item.Id, label: item.Name }))
// Libraries new media can come from, so music and books aren't offered. Moonbase for Plex knows a
// library by its bare section key.
const NEW_MEDIA_LIBRARY_TYPES = ['movies', 'tvshows', 'mixed', '']
const newMediaLibrariesOf = (libraries) =>
  libraries
    .filter((lib) => NEW_MEDIA_LIBRARY_TYPES.indexOf(String(lib.CollectionType || '').toLowerCase()) >= 0)
    .map((lib) => ({ value: String(lib.Id).replace(/^section-/, ''), label: lib.Name }))
const notificationCenterOn = (data) => !!(data.seerr && data.seerr.pluginInfo && data.seerr.pluginInfo.notificationCenter === true)
const countLabel = (count, one, many) => (count === 1 ? one : many.replace('{count}', String(count)))
// What a test send says it did: the in-app alert always goes, each phone answers for itself.
const testResultLabel = (result) => {
  if (!result || !result.success) return $L('Failed to send test notification')
  if (!result.pushEnabled) return $L('In-app notification sent. Server push is not enabled.')
  const devices = Array.isArray(result.devices) ? result.devices : []
  if (!devices.length) return $L('In-app notification sent. No devices are registered for push.')
  const sent = devices.filter((d) => d.ok).length
  const removed = devices.filter((d) => !d.ok && d.dead).length
  const unreachable = devices.length - sent - removed
  return [
    sent > 0 && countLabel(sent, $L('Sent to 1 device.'), $L('Sent to {count} devices.')),
    removed > 0 && countLabel(removed, $L('1 device is no longer registered and was removed.'), $L('{count} devices are no longer registered and were removed.')),
    unreachable > 0 && countLabel(unreachable, $L("1 device couldn't be reached."), $L("{count} devices couldn't be reached.")),
  ]
    .filter(Boolean)
    .join(' ')
}
const listOf = (value) => (Array.isArray(value) ? value : [])
const CALENDAR_LIBRARY_TYPES = ['movies', 'tvshows', 'mixed']

// Whether this viewer gets any poster labels here, so the switch shows only when it would do something.
const readPosterLabels = async () => {
  const type = getServerType()
  if (!getServerUrl() || (type !== 'jellyfin' && type !== 'emby' && type !== 'plex')) return false
  if (type === 'plex' && !(await findPlexMoonbase(getServerUrl(), getApiKey()))) return false
  const base = type === 'plex' ? plexMoonbaseBase(getServerUrl()) : getServerUrl()
  const response = await fetchWithTimeout(`${base}/Moonfin/PosterBadges/Items?profile=tv`, { headers: { Authorization: getAuthHeader() } }, 30000)
  if (!response.ok) return false
  const body = await response.json()
  return !!(body && body.enabled === true)
}

// What the context reads from the server, kept per page.
const blank = () => ({
  caps: null,
  serverVersion: null,
  seerr: seerrState(),
  accounts: [],
  activeKey: '',
  hasLibrary: false,
  libraries: [],
  calendarLibraries: [],
  notificationPrefs: NOTIFICATION_PREF_DEFAULTS,
  notificationUnread: 0,
  notificationTest: '',
  ratingsResetArmed: false,
})

const seerrCtx = (state) => ({
  isEnabled: !!state.enabled,
  isAuthenticated: !!state.authenticated,
  issuesOnly: !!state.issuesOnly,
  isMoonfin: true,
  variant: 'seerr',
  displayName: state.displayName,
  pluginInfo: state.pluginInfo,
  user: state.user,
  api: seerrApi,
})

const loadNotificationUnread = (data) =>
  seerrApi
    .getMoonfinNotificationHistory(getServerUrl(), getApiKey(), 1)
    .then((history) => {
      data.notificationUnread = (history && history.unreadCount) || 0
    })
    .catch(() => {})

const LOADED_MS = 250

export const loadCtx = (page) => {
  const data = page._ctxData || (page._ctxData = blank())
  // Answers that land close together share one rebuild of the list.
  let due = false
  const done = () => {
    if (due) return
    due = true
    page.$setTimeout(() => {
      due = false
      page.loaded++
    }, LOADED_MS)
  }
  auth.loadServers().then(({ all, unique, active }) => {
    data.accounts = all
    data.active = active
    data.hasMultipleServers = unique.filter((entry) => entry.userCount > 0).length > 1
    done()
  })
  getDeviceCapabilities()
    .then((caps) => {
      data.caps = caps
      done()
    })
    .catch(() => {})
  api
    .getPublicInfo()
    .then((info) => {
      if (info && info.Version) {
        data.serverVersion = info.Version
        done()
      }
    })
    .catch(() => {})
  sync.syncOnLogin().catch(() => {})
  checkSeerr(false)
    .then((state) => {
      data.seerr = state
      page.$store.seerrAvailable = !!state.available
      page.$store.seerrName = state.displayName || 'Seerr'
      done()
      if (notificationCenterOn(data)) loadNotificationUnread(data).then(done)
    })
    .catch(() => {})
  Promise.resolve(api.getAllLibraries())
    .then((result) => {
      const items = (result && result.Items) || []
      data.libraries = items
      data.hasLibrary = items.some((lib) => ['movies', 'tvshows', 'music', 'books', 'audiobooks'].indexOf(String(lib.CollectionType || '').toLowerCase()) >= 0)
      data.calendarLibraries = items.filter((lib) => !lib.CollectionType || CALENDAR_LIBRARY_TYPES.indexOf(lib.CollectionType) >= 0)
      done()
    })
    .catch(() => {})
  const loadPrefs = () =>
    loadNotificationPrefs(getServerUrl(), getUserId())
      .then((prefs) => {
        data.notificationPrefs = prefs
        done()
      })
      .catch(() => {})
  loadPrefs()
  if (!page._prefsSub) page._prefsSub = subscribeNotificationPrefs(loadPrefs)
  readPosterLabels()
    .then((on) => {
      data.posterLabels = on
      done()
    })
    .catch(() => {})
  LOADERS.forEach((load) => {
    try {
      load(page, data, done)
    } catch (e) {
      console.warn('[Settings] loader failed', e)
    }
  })
}

let cacheKey = null
let cached = null

export const buildCtx = (page, s, version) => {
  const data = page._ctxData || (page._ctxData = blank())
  if (cached && cacheKey && cacheKey.s === s && cacheKey.v === version && cacheKey.page === page) return cached
  cacheKey = { s, v: version, page }
  const seerr = seerrCtx(data.seerr)
  const seerrLabel = seerr.isEnabled ? seerr.displayName || $L('Seerr') : $L('Seerr')
  const actions = makeActions(page, data)
  cached = {
    settings: s,
    capabilities: data.caps,
    seerr,
    seerrLabel,
    isSeerr: seerr.isEnabled,
    hasLibrary: data.hasLibrary,
    posterLabelsAvailable: !!(s.useMoonfinPlugin && data.posterLabels),
    serverType: getServerType(),
    isWebOS: isWebOS(),
    consoleDolbyVision: !!(data.caps && data.caps.consoleDolbyVision),
    serverUrl: getServerUrl(),
    serverVersion: data.serverVersion,
    ratingsResetArmed: data.ratingsResetArmed,
    signInPin: signInPinFor(s, getUserId()),
    calendarLibraries: data.calendarLibraries,
    notificationPrefs: data.notificationPrefs,
    notificationUnread: data.notificationUnread,
    notificationTest: data.notificationTest,
    newMediaLibraries: newMediaLibrariesOf(data.libraries),
    accounts: data.accounts,
    activeServer: data.active,
    hasMultipleServers: !!data.hasMultipleServers,
    data,
    actions,
  }
  return cached
}

const makeActions = (page, data) => {
  const s = () => settings.all()
  const push = (view) => page.push(view)
  const checklist = (list) => page.openChecklist(list)
  // A notification choice shows at once and goes up to the server behind it.
  const saveNotificationPref = (key, value) => {
    data.notificationPrefs = { ...data.notificationPrefs, [key]: value }
    page.refresh()
    setNotificationPref(getServerUrl(), getApiKey(), getUserId(), key, value, notificationCenterOn(data))
  }
  return {
    setSetting: (key, value) => settings.set(key, value),
    setSettings: (patch) => settings.update(patch),
    // A row on one screen can open a screen that lives elsewhere in the schema.
    openScreen: (categoryId, subcategoryId, returnFocusTo) => {
      const sub = SCHEMA_BY_KEY[`${categoryId}.${subcategoryId}`]
      if (!sub) return
      push({ view: 'subcategory', categoryId, subcategoryId, label: resolve(sub.label, page.ctx), returnFocusTo })
    },
    openQrLink: (label, url, returnFocusTo) => push({ view: 'qrLink', label, url, returnFocusTo }),
    openDetailButtons: () => push({ view: 'buttonLayout', kind: 'detail', returnFocusTo: 'setting-detailButtons' }),
    openOsdButtons: () => push({ view: 'buttonLayout', kind: 'osd', returnFocusTo: 'setting-osdButtons' }),
    openDetailMetadata: () => push({ view: 'buttonLayout', kind: 'metadata', returnFocusTo: 'setting-detailMetadata' }),
    openDetailSections: () => push({ view: 'detailSections', returnFocusTo: 'setting-detailSections' }),
    openDiagnostics: () => push({ view: 'diagnostics', returnFocusTo: 'setting-diagnostics' }),
    // Turning the PIN off, changing it and removing it all take the current one first.
    toggleSignInPin: () =>
      push({ view: 'pinCode', purpose: isSignInPinEnabled(signInPinFor(s(), getUserId())) ? 'disable' : 'enable', returnFocusTo: 'setting-pinCodeProtection' }),
    changeSignInPin: () => push({ view: 'pinCode', purpose: 'change', returnFocusTo: 'setting-pinCode' }),
    removeSignInPin: () => push({ view: 'pinCode', purpose: 'remove', returnFocusTo: 'setting-removePin' }),
    openLibraries: () => push({ view: 'libraries', returnFocusTo: 'setting-hideLibraries' }),
    openLibraryOrder: () => push({ view: 'libraryOrder', returnFocusTo: 'setting-libraryOrder' }),
    openImdbLists: () => push({ view: 'imdbLists', returnFocusTo: 'setting-imdbLists' }),
    openSeasonalRow: () => push({ view: 'seasonalRow', returnFocusTo: 'setting-seasonalRow' }),
    openExternalTmdbLists: () => push({ view: 'externalTmdbLists', returnFocusTo: 'setting-externalTmdbLists' }),
    openExternalCalendars: () => push({ view: 'externalCalendars', returnFocusTo: 'setting-externalCalendars' }),
    openExternalCustomRows: () => push({ view: 'externalCustomRows', returnFocusTo: 'setting-externalCustomRows' }),
    openSeerrHomeRows: () => push({ view: 'seerrHomeRows', returnFocusTo: 'setting-seerrHomeRows' }),
    openRatingSources: (surface = '') =>
      push({ view: 'ratingSources', surface, returnFocusTo: `setting-${ratingKey(surface, 'ratingSources')}` }),
    // Covers every ratings setting, so one action puts the whole integration back the way it
    // shipped. It asks for a second press, and an armed reset left behind doesn't fire later.
    resetRatingsSettings: (surface = '') => {
      if (!data.ratingsResetArmed) {
        data.ratingsResetArmed = true
        page.refresh()
        return
      }
      data.ratingsResetArmed = false
      const reset = {}
      RATING_SETTING_KEYS.forEach((name) => {
        const key = ratingKey(surface, name)
        if (key in defaultSettings) reset[key] = Array.isArray(defaultSettings[key]) ? [...defaultSettings[key]] : defaultSettings[key]
      })
      settings.update(reset)
    },
    openSubtitleDownloadLanguages: () =>
      checklist({
        title: $L('Subtitle Download Languages'),
        options: getSubtitleLanguageOptions().filter((option) => option.value),
        picked: s().subtitleDownloadLanguages || [],
        max: MAX_SUBTITLE_DOWNLOAD_LANGUAGES,
        onSave: (picked) => settings.set('subtitleDownloadLanguages', picked),
        returnFocusTo: 'setting-subtitleDownloadLanguages',
      }),
    openCalendarLibraries: () =>
      checklist({
        title: $L('Libraries'),
        options: asOptions(data.calendarLibraries),
        picked: listOf(s().calendarLibraryIds),
        onSave: (picked) => settings.update({ calendarLibraryIds: picked }),
        returnFocusTo: 'setting-calendarLibraries',
      }),
    toggleExperimentalTruehd: () => {
      settings.set('experimentalTruehd', !s().experimentalTruehd)
      clearCapabilitiesCache()
    },
    setNotificationPref: saveNotificationPref,
    openNewMediaLibraries: () =>
      checklist({
        title: $L('Libraries'),
        options: newMediaLibrariesOf(data.libraries),
        picked: listOf(data.notificationPrefs.newMediaLibraryIds),
        onSave: (picked) => saveNotificationPref('newMediaLibraryIds', picked),
        returnFocusTo: 'setting-newMediaLibraries',
      }),
    openNotificationHistory: () => push({ view: 'notificationHistory', returnFocusTo: 'setting-notificationHistory' }),
    sendTestNotification: () => {
      if (data.testSending) return
      data.testSending = true
      data.notificationTest = $L('Sending')
      page.refresh()
      seerrApi
        .sendMoonfinTestNotification(getServerUrl(), getApiKey())
        .catch(() => null)
        .then((result) => {
          data.testSending = false
          data.notificationTest = testResultLabel(result)
          page.refresh()
        })
    },
    refreshPlugin: () => {
      checkSeerr(true)
        .then((state) => {
          data.seerr = state
          page.refresh()
        })
        .catch(() => {})
    },
    // The language reaches the server on a debounce, so the reload waits for it.
    changeLanguage: async (locale) => {
      await saveToStorage('settings', settings.all())
      await sync.flushSettingsPush()
      await loadStrings(locale || navigator.language || 'en-US')
      window.location.reload()
    },
  }
}
