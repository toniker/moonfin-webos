export const HOME_ROW_IDS = ['resume', 'nextup', 'latest-media']

export const HOME_ROW_TYPES = {
  all: { type: 'modern', details: false },
  rows: {},
}

export const fixedHomeSections = (sections) =>
  HOME_ROW_IDS.map((id) => sections.find((section) => section.id === id)).filter(Boolean)

export const homeRuntimeSettings = (saved) => ({
  ...saved,
  homeRows: HOME_ROW_IDS.map((id, order) => ({ id, enabled: true, order })),
  mergeContinueWatchingNextUp: false,
  hideWatchedInRecentRows: true,
  hideHomeMediaDescription: true,
  homeRowsStyle: 'v2',
  homeRowOverlay: false,
  showHomeBackdrop: true,
  homeBackdropStyle: 'fullScreen',
  displayFavoritesRows: false,
  displayCollectionsRows: false,
  displayGenresRows: false,
  displayPlaylistsRows: false,
  displayStudiosRows: false,
  seasonalRowEnabled: false,
  mdblistWatchingNowEnabled: false,
  customHomeRows: [],
})
