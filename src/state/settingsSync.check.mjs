// Self-check for what synced settings turn into on their way in and out, and for the pulls:
// node --conditions=browser src/state/settingsSync.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { stubUnloadable } from '../../scripts/stubUnloadable.mjs'

stubUnloadable()
const STORAGE = 'data:text/javascript,const kept={};export const getFromStorage=async(k)=>kept[k];export const saveToStorage=async(k,v)=>{kept[k]=v}'
registerHooks({ resolve: (spec, ctx, next) => (spec === '@moonfin/platform-webos/storage' ? { url: STORAGE, shortCircuit: true } : next(spec, ctx)) })
const { profileToLocal, localToProfile, resolveFromEnvelope } = await import('./settingsSync.js')
const settings = await import('./settings.js')
const { defaultSettings, FIXED_SETTING_KEYS } = await import('../context/defaultSettings.js')

const selectedDefaults = {
  theme: 'dark',
  oledMode: 'subtle',
  focusBorderColor: '#ffffff',
  performanceMode: 'high',
  keyboardStyle: 'docked',
  homeRowsStyle: 'v2',
  homeBackdropStyle: 'fullScreen',
  libraryStyle: 'modern',
  detailScreenStyle: 'v4',
  calendarStyle: 'agenda',
  audioLanguage: 'eng',
  subtitleLanguage: 'eng',
  subtitleMode: 'always',
  maxVideoResolution: 'res2160p',
  nextUpBehavior: 'minimal',
}
for (const [key, value] of Object.entries(selectedDefaults)) {
  assert.equal(defaultSettings[key], value, `${key} matches the selected TV profile`)
  assert.ok(FIXED_SETTING_KEYS.includes(key), `${key} is fixed for this profile`)
}
assert.equal(defaultSettings.seasonalTheme, 'snow')
const { getSeasonalThemeOptions } = await import('../pages/Settings/settingsOptions.js')
assert.deepEqual(
  getSeasonalThemeOptions(),
  [{ value: 'none', label: 'Off' }, { value: 'snow', label: 'Snow' }],
  'Snow and Off remain the only seasonal choices',
)
const { SETTINGS_SCHEMA } = await import('../pages/Settings/settingsSchema.js')
const schemaRows = SETTINGS_SCHEMA.flatMap((category) => category.subcategories.flatMap((subcategory) => subcategory.rows || []))
assert.ok(!schemaRows.some((row) => row.key && FIXED_SETTING_KEYS.includes(row.key)), 'fixed settings have no Settings rows')
assert.ok(!schemaRows.some((row) => ['homeRows', 'mediaBar', 'runSetupAgain'].includes(row.id)), 'retired Settings links are absent')

const switches = (local) => ['Movie', 'Show', 'Season', 'Episode', 'BoxSet'].map((type) => local[`hideDetailsMediaDescription${type}`])
assert.deepEqual(switches(profileToLocal({ hideDetailsMediaDescription: true })), [true, undefined, undefined, true, undefined], 'the old switch fills in movies and episodes only')
assert.deepEqual(switches(profileToLocal({ hideDetailsMediaDescription: false })), [false, undefined, undefined, false, undefined], 'turned off too, so another device can bring the text back')
assert.deepEqual(
  switches(profileToLocal({ hideDetailsMediaDescription: true, hideDetailsMediaDescriptionMovie: false, hideDetailsMediaDescriptionShow: true })),
  [false, true, undefined, true, undefined],
  'a switch that\'s set keeps its value',
)

const fixedProfile = { theme: 'light', homeRows: [], detailScreenStyle: 'v1', audioLanguage: 'fra', seasonalSurprise: 'none' }
assert.deepEqual(profileToLocal(fixedProfile), { seasonalTheme: 'none' }, 'fixed settings are ignored while Snow/Off remains adjustable')
assert.deepEqual(
  localToProfile({ theme: 'light', homeRows: [], detailScreenStyle: 'v1', audioLanguage: 'fra', seasonalTheme: 'none', fallbackAudioLanguage: 'jpn' }, ['theme', 'homeRows', 'detailScreenStyle', 'audioLanguage', 'seasonalTheme', 'fallbackAudioLanguage']),
  { seasonalSurprise: 'none', fallbackAudioLanguage: 'jpn' },
  'fixed keys never leave, while seasonal and manual language choices do',
)

await settings.loadSettings({
  blurScale: 25,
  theme: 'light',
  homeRows: [],
  detailScreenStyle: 'v1',
  audioLanguage: 'fra',
  seasonalTheme: 'none',
  mediaPreviewMode: 'off',
  fallbackAudioLanguage: 'jpn',
  minimalistEpisodeDetails: true,
})
assert.equal(settings.get('theme'), defaultSettings.theme, 'a stale local theme returns to the fixed default')
assert.deepEqual(settings.get('homeRows'), defaultSettings.homeRows, 'a stale local row layout returns to the fixed default')
assert.equal(settings.get('detailScreenStyle'), defaultSettings.detailScreenStyle, 'a stale local details style returns to the fixed default')
assert.equal(settings.get('audioLanguage'), defaultSettings.audioLanguage, 'a stale local track choice returns to the fixed default')
assert.equal(settings.get('seasonalTheme'), 'none', 'Snow and Off remain user-selectable')
assert.equal(settings.get('mediaPreviewMode'), 'off', 'manual preview controls remain user-selectable')
assert.equal(settings.get('fallbackAudioLanguage'), 'jpn', 'manual fallback language remains user-selectable')
assert.equal(settings.get('minimalistEpisodeDetails'), undefined, 'retired Details options are discarded')
settings.update({
  theme: 'light',
  homeRows: [],
  detailScreenStyle: 'v1',
  audioLanguage: 'fra',
  seasonalTheme: 'off',
  mediaPreviewMode: 'off',
})
assert.equal(settings.get('theme'), defaultSettings.theme, 'fixed settings cannot be changed through update')
assert.deepEqual(settings.get('homeRows'), defaultSettings.homeRows, 'fixed row layout cannot be changed through update')
assert.equal(settings.get('detailScreenStyle'), defaultSettings.detailScreenStyle, 'fixed Details style cannot be changed through update')
assert.equal(settings.get('audioLanguage'), defaultSettings.audioLanguage, 'fixed player preferences cannot be changed through update')
assert.equal(settings.get('mediaPreviewMode'), 'off', 'manual preview controls still accept updates')

const resolved = resolveFromEnvelope({ tv: { ...fixedProfile, hideDetailsMediaDescription: false }, global: { hideDetailsMediaDescriptionMovie: true } }, null, 'tv')
assert.equal(resolved.hideDetailsMediaDescriptionMovie, false, 'the old switch on the active profile beats a new one on global')
assert.equal(resolved.theme, undefined, 'fixed settings never resolve from a profile')
assert.equal(resolved.homeRows, undefined, 'fixed Home layouts never resolve from a profile')
assert.equal(resolved.detailScreenStyle, undefined, 'fixed Details styles never resolve from a profile')
assert.equal(resolved.seasonalTheme, 'none', 'Off remains an adjustable profile value')

const kids = resolveFromEnvelope({ global: { kidsModeShowIds: ['a'] } }, { kidsModeShowIds: ['b'], kidsModeMovieIds: ['m'] }, 'tv')
assert.equal(kids.kidsModeShowIds, undefined)
assert.equal(localToProfile({ kidsModeShowIds: ['a'], kidsModeGrownUps: [{ userId: 'u', title: 'Mom' }] }).kidsModeShowIds, undefined, 'the picks are never pushed')

// Choices the server names differently: this app's value, the server's key and the server's value.
const named = {
  watchedIndicatorBehavior: ['hideCount', 'watchedIndicator', 'hideUnwatched'],
  genresRowItemFilter: ['Series', 'genresRowItemFilter', 'series'],
  videoStartDelay: [0.5, 'videoStartDelay', 500],
  enablePgsRendering: [false, 'pgsDirectPlay', false],
  favoritesRowSortBy: ['DateCreated', 'favoritesRowSortBy', 'dateAdded'],
  studiosRowSortBy: ['Random', 'studiosRowSortBy', 'random'],
}
for (const [key, [local, serverKey, wire]] of Object.entries(named)) {
  assert.equal(localToProfile({ [key]: local }, [key])[serverKey], wire, `${key} goes out as ${wire}`)
  assert.equal(profileToLocal({ [serverKey]: wire })[key], local, `${key} comes back as ${local}`)
}
assert.equal(profileToLocal({ favoritesRowSortBy: 'DateCreated' }).favoritesRowSortBy, 'DateCreated', 'as does what this app used to send')
assert.equal(profileToLocal({ favoritesRowSortBy: 'dateEpisodeAdded' }).favoritesRowSortBy, undefined, "a sort this app doesn't offer keeps the one picked")
for (const [serverKey, key] of [['videoStartDelay', 'videoStartDelay'], ['unpauseRewindDuration', 'unpauseRewind']]) {
  assert.equal(profileToLocal({ [serverKey]: 3 })[key], 3, `the seconds an older build sent as ${serverKey} still read as seconds`)
}
assert.equal(profileToLocal({ fallbackSubtitleLanguage: 'anyLanguage' }).fallbackSubtitleLanguage, '', 'the older word for no preference')

const sortOut = (local, keys) => {
  const out = localToProfile(local, keys)
  return [out.genresRowSortBy, out.genresRowSortOrder]
}
assert.deepEqual(sortOut({ genresRowSortBy: 'DateCreated', genresRowSortOrder: 'auto' }, ['genresRowSortBy']), ['dateAdded', 'descending'], 'Auto goes out as the direction it gives, along with the sort')
assert.deepEqual(sortOut({ genresRowSortBy: 'SortName', genresRowSortOrder: 'auto' }, ['genresRowSortOrder']), ['name', 'ascending'])
const oldTv = resolveFromEnvelope({ tv: { genresRowSortBy: 'DateCreated' }, global: { genresRowSortBy: 'name', genresRowSortOrder: 'ascending' } }, null, 'tv')
assert.deepEqual([oldTv.genresRowSortBy, oldTv.genresRowSortOrder], ['DateCreated', undefined], "another profile's direction isn't laid on this one's sort")

// Pulls against a made up server, which keeps what's pushed to it.
const tv = { ...fixedProfile, genresRowSortBy: 'dateAdded', genresRowSortOrder: 'descending', videoStartDelay: 1500 }
globalThis.window = { screen: {} }
const calls = []
let whileReading = async () => {}
globalThis.fetch = async (url, options = {}) => {
  const path = String(url).replace('http://tv.test', '')
  calls.push(path)
  let body = {}
  if (path.startsWith('/Moonfin/Ping')) body = { installed: true, settingsSyncEnabled: true }
  else if (path.startsWith('/Moonfin/Settings/Profile/')) Object.assign(tv, JSON.parse(options.body).profile)
  else if (path === '/Moonfin/Settings') {
    body = JSON.parse(JSON.stringify({ tv }))
    await whileReading()
  }
  return { ok: true, status: 200, headers: new Map(), text: async () => JSON.stringify(body), json: async () => body }
}
const { flushSettingsPush, pullLatestSettings, syncOnLogin } = await import('./settingsSync.js')
await syncOnLogin('http://tv.test', 'token')
assert.ok(calls.includes('/Moonfin/Ping?profile=tv'), "the admin's TV defaults are asked for")
assert.equal(settings.get('videoStartDelay'), 1.5)
assert.equal(settings.get('theme'), defaultSettings.theme, 'the server cannot override a fixed setting')
assert.equal(settings.get('detailScreenStyle'), defaultSettings.detailScreenStyle, 'the server cannot override a fixed Details style')
assert.equal(settings.get('seasonalTheme'), 'none', 'the server can still supply Off')
assert.equal(tv.theme, 'light', 'fixed local values are not sent back over server preferences')
assert.deepEqual([settings.get('genresRowSortBy'), settings.get('genresRowSortOrder')], ['DateCreated', 'auto'], 'Auto stays while it gives the same direction')

tv.genresRowSortOrder = 'ascending'
settings.set('skipBackLength', 25)
whileReading = () => {
  settings.set('videoStartDelay', 4)
  return flushSettingsPush()
}
await pullLatestSettings()
whileReading = async () => {}
assert.equal(settings.get('genresRowSortOrder'), 'Ascending', "another device's change comes in")
assert.equal(tv.skipBackLength, settings.get('skipBackLength'), 'a change still waiting here goes out before the pull')
assert.equal(settings.get('videoStartDelay'), 4, "one made and sent while the answer was on its way isn't undone")
await pullLatestSettings()
assert.deepEqual([tv.videoStartDelay, settings.get('videoStartDelay')], [4000, 4])

// Old plugin profiles cannot replace the fixed Home row layout or card style.
Object.assign(tv, { homeRows: [], homeRowTypes: { all: { type: 'classic' }, rows: {} } })
await pullLatestSettings()
assert.deepEqual(settings.get('homeRows'), defaultSettings.homeRows)
assert.deepEqual(settings.get('homeRowTypes'), defaultSettings.homeRowTypes)
const { getStore } = await import('./store.js')
const version = getStore().settingsVersion
await pullLatestSettings()
assert.equal(getStore().settingsVersion, version, 'a pull that changes nothing redraws nothing')
console.log('settings sync ok')
