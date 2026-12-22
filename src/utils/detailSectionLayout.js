import { hiddenSet } from './buttonLayout'

// Sections used by the Details pages. Nouveau is the main screen; Modern remains for playlists,
// albums, artists, books and audiobooks.
const MODERN = 'v2'
const NOUVEAU = 'v4'
const ACTIVE_STYLES = [MODERN, NOUVEAU]

export const DETAIL_SECTION_GROUPS = [
  { id: 'header', label: 'Header' },
  { id: 'sections', label: 'Sections' },
  { id: 'seerr' },
  { id: 'person', label: 'Person pages' },
  { id: 'collection', label: 'Collection pages' },
]

const DETAIL_SECTIONS = [
  { id: 'logo', label: 'Logo', subtitle: 'Shows the title as text when off', group: 'header', styles: ACTIVE_STYLES },
  { id: 'tagline', label: 'Tagline', group: 'header', styles: ACTIVE_STYLES },
  { id: 'versionBadge', label: 'Version badge', group: 'header', styles: [MODERN] },
  { id: 'upNext', label: 'Next Up', group: 'header', styles: [MODERN] },
  { id: 'cast', label: 'Cast', subtitle: 'Also on collection pages', group: 'sections', styles: ACTIVE_STYLES },
  { id: 'crew', label: 'Directors & writers', group: 'sections', styles: ACTIVE_STYLES },
  { id: 'studios', label: 'Studios', group: 'sections', styles: ACTIVE_STYLES },
  { id: 'chapters', label: 'Chapters', group: 'sections', styles: ACTIVE_STYLES },
  { id: 'extras', label: 'Extras', group: 'sections', styles: ACTIVE_STYLES },
  { id: 'collections', label: 'Collections', group: 'sections', styles: ACTIVE_STYLES },
  { id: 'moreLikeThis', label: 'More Like This', subtitle: 'Also similar albums and artists', group: 'sections', styles: ACTIVE_STYLES },
  { id: 'reviews', label: 'Reviews', group: 'sections', styles: ACTIVE_STYLES },
  { id: 'moreEpisodes', label: 'More episodes', subtitle: 'On episode pages', group: 'sections', styles: [MODERN] },
  { id: 'mediaInfo', label: 'Media info', subtitle: 'File, streams and Direct Play check', group: 'sections', styles: ACTIVE_STYLES },
  { id: 'seerrGenresTags', label: 'Genres & tags', group: 'seerr', styles: ACTIVE_STYLES },
  { id: 'seerrStats', label: 'Stats', group: 'seerr', styles: ACTIVE_STYLES },
  { id: 'seerrStreaming', label: 'Streaming services', group: 'seerr', styles: ACTIVE_STYLES },
  { id: 'seerrRecommendations', label: 'Recommendations', group: 'seerr', styles: ACTIVE_STYLES },
  { id: 'seerrSimilar', label: 'Similar titles', group: 'seerr', styles: ACTIVE_STYLES },
  { id: 'seerrCollection', label: 'Collection banner', group: 'seerr', styles: [MODERN] },
  { id: 'seerrPersonAppearances', label: 'Appearances', subtitle: 'On person pages', group: 'seerr', styles: ACTIVE_STYLES },
  { id: 'seerrPersonCrew', label: 'Crew credits', subtitle: 'On person pages', group: 'seerr', styles: ACTIVE_STYLES },
  { id: 'biography', label: 'Biography', group: 'person', styles: ACTIVE_STYLES },
  { id: 'birthplace', label: 'Birthplace', group: 'person', styles: ACTIVE_STYLES },
  { id: 'guestAppearances', label: 'Guest appearances', group: 'person', styles: ACTIVE_STYLES },
  { id: 'musicVideos', label: 'Music videos', group: 'person', styles: ACTIVE_STYLES },
  { id: 'playlistOrder', label: 'Playlist order', group: 'collection', styles: ACTIVE_STYLES },
]

// The settings editor still receives the saved style while it is being migrated; section choices
// now cover both active Details pages regardless of that old value.
export const offeredSections = (_style, seerrAvailable) =>
  DETAIL_SECTIONS.filter((section) => section.styles.some((style) => ACTIVE_STYLES.includes(style)) && (section.group !== 'seerr' || seerrAvailable))

// Reads the stored list once and answers for every section, so one render agrees with itself
// on what's hidden. Other clients store ids this app has no switch for, and those pass
// through untouched since a toggle only ever adds or removes its own id.
export const sectionVisibility = (stored) => {
  const off = hiddenSet(stored)
  return (id) => !off.has(id)
}

export const SHOWS_EVERYTHING = () => true

export const toggleHiddenSection = (stored, id) => {
  const off = hiddenSet(stored)
  if (off.has(id)) off.delete(id)
  else off.add(id)
  return [...off]
}
