import assert from 'node:assert/strict'

const { HOME_ROW_IDS, HOME_ROW_TYPES, fixedHomeSections, homeRuntimeSettings } = await import('./homeRuntime.js')

assert.deepEqual(HOME_ROW_IDS, ['resume', 'nextup', 'latest-media'])
assert.deepEqual(
  fixedHomeSections([{ id: 'collections' }, { id: 'nextup' }, { id: 'resume' }, { id: 'latest-media' }, { id: 'seasonal' }]),
  [{ id: 'resume' }, { id: 'nextup' }, { id: 'latest-media' }],
)
const settings = homeRuntimeSettings({
  homeRows: [{ id: 'collections', enabled: true }],
  mergeContinueWatchingNextUp: true,
  hideWatchedInRecentRows: false,
  hideHomeMediaDescription: false,
  homeRowsStyle: 'carousel',
  homeRowOverlay: true,
  showHomeBackdrop: false,
  homeBackdropStyle: 'corner',
  seasonalRowEnabled: true,
  mdblistWatchingNowEnabled: true,
  customHomeRows: [{ id: 'outside', enabled: true }],
})
assert.deepEqual(settings.homeRows, [
  { id: 'resume', enabled: true, order: 0 },
  { id: 'nextup', enabled: true, order: 1 },
  { id: 'latest-media', enabled: true, order: 2 },
])
assert.equal(settings.mergeContinueWatchingNextUp, false)
assert.equal(settings.hideWatchedInRecentRows, true)
assert.equal(settings.hideHomeMediaDescription, true)
assert.equal(settings.homeRowsStyle, 'v2')
assert.equal(settings.homeRowOverlay, false)
assert.equal(settings.showHomeBackdrop, true)
assert.equal(settings.homeBackdropStyle, 'fullScreen')
assert.equal(settings.seasonalRowEnabled, false)
assert.equal(settings.mdblistWatchingNowEnabled, false)
assert.deepEqual(settings.customHomeRows, [])
assert.deepEqual(
  [settings.displayFavoritesRows, settings.displayCollectionsRows, settings.displayGenresRows, settings.displayPlaylistsRows, settings.displayStudiosRows],
  [false, false, false, false, false],
)
assert.deepEqual(HOME_ROW_TYPES, { all: { type: 'modern', details: false }, rows: {} })
console.log('homeRuntime ok')
