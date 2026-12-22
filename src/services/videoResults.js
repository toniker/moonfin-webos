// Mixed libraries, search and remote lists can include items without a video screen.
// Preserve totals for paginated queries because offsets refer to the server's results.
const hiddenLibraries = new Set(['livetv', 'music', 'books', 'audiobooks', 'photos', 'games', 'game', 'romm'])
const hiddenItems = new Set(['TvChannel', 'LiveTvChannel', 'Program', 'LiveTvProgram', 'Recording', 'Audio', 'AudioBook', 'MusicArtist', 'AlbumArtist', 'MusicAlbum', 'MusicGenre', 'Photo', 'PhotoAlbum', 'Book', 'Game', 'GameSystem'])
const visible = item => !hiddenLibraries.has(item?.CollectionType?.toLowerCase()) &&
  !hiddenItems.has(item?.Type) && !(item?.Type === 'Playlist' && item.MediaType === 'Audio')

export function videoResults(data) {
  if (Array.isArray(data)) return data.filter(visible)
  if (Array.isArray(data?.Items)) data.Items = data.Items.filter(visible)
  if (Array.isArray(data?.SearchHints)) data.SearchHints = data.SearchHints.filter(visible)
  return data
}
