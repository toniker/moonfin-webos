const ROUTE_TYPES = { '/person/:id': 'Person' }
const SEERR_TYPES = { movie: 'Movie', tv: 'Series', person: 'Person', collection: 'BoxSet' }
const MODERN_ONLY_TYPES = ['MusicAlbum', 'MusicArtist', 'Book', 'AudioBook']

// Modern is kept for playlists, music and books; Nouveau draws the other details pages.
export const needsSeriesEpisodes = (screen) => ['v2', 'v4'].includes(screen)

// The item type a details route already names before its record loads, from its pattern and a Seerr
// route's media type, or empty when only the record can tell.
export const routeType = (pattern, mediatype) => (mediatype ? SEERR_TYPES[mediatype] : ROUTE_TYPES[pattern]) || ''

// Nouveau draws the main Details page. `kids` preserves the Kids screen override, while `has`
// lets a build without Nouveau fall back to Modern.
export const pickScreen = ({ type, kids, has }) => {
  if ((type === 'Series' || type === 'Movie') && kids) return 'kids'
  if (type === 'Playlist' || MODERN_ONLY_TYPES.includes(type)) return 'v2'
  return has('v4') ? 'v4' : 'v2'
}
