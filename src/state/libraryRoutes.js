import {videoResults} from '../services/videoResults.js'

const SERVER_KEYS = ['_serverId', '_serverName', '_serverUrl', '_serverUserId', '_serverAccessToken', '_serverType']

// The server an item from another server came from, or null for the signed-in one's. Details reads
// the item, its images and its children through it.
export const serverOf = (item) => {
  if (!item || !item._serverUrl || !item._serverAccessToken) return null
  const server = {}
  SERVER_KEYS.forEach((k) => {
    if (item[k] !== undefined) server[k] = item[k]
  })
  return server
}

// What comes from `item`'s server keeps that server, so its cards draw and open there too. Lists of
// items, and entries holding `items`, are tagged one level down.
export const withServer = (item, value) => {
  const tags = serverOf(item)
  if (!tags) return value
  const tag = (v) => {
    if (Array.isArray(v)) return v.map(tag)
    if (!v || typeof v !== 'object') return v
    if (v.Id) return { ...v, ...tags }
    return Array.isArray(v.items) ? { ...v, items: tag(v.items) } : v
  }
  return tag(value)
}

// What a page opening `item` on Details passes along.
export const detailsData = (item) => {
  const server = serverOf(item)
  return server ? { server } : {}
}

// Jellyfin makes a library's id from its name, so two servers can share one and `opened` picks the server.
export const findLibrary = (libraries, id, opened) => {
  const serverId = opened && opened._serverId
  return (libraries || []).find((l) => l.Id === id && (!serverId || l._serverId === serverId)) || null
}

export const routeForLibrary = (lib) => {
  switch (lib && lib.CollectionType) {
    case 'livetv':
      return '/livetv'
    default:
      return `/library/${lib.Id}`
  }
}

// Where a card opens, by item type. Returns [path, data].
export const routeForItem = (item) => {
  if (!item || !videoResults([item]).length) return ['/home', {}]
  switch (item.Type) {
    case 'Person':
      return [`/person/${item.Id}`, {}]
    case 'TvChannel':
      return [`/player/${item.Id}`, { live: true }]
    case 'CollectionFolder':
    case 'UserView':
      return [routeForLibrary(item), { library: item }]
    case 'Playlist':
      return [`/details/${item.Id}`, detailsData(item)]
    case 'Folder':
      return [`/library/${item.Id}`, {}]
    // Details draws the card's backdrop while the full item loads.
    default:
      return [`/details/${item.Id}`, { ...detailsData(item), card: item }]
  }
}

// For Play on a card's menu, Default Action Play and a Smart Hub tile: a title opens its page with
// autoPlay, which starts it there, so Back from the player lands on that page. A song plays straight away, and whatever has no page opens as a pick would.
// The menu's Restart passes `fromStart`, so the song or the title starts at the top.
export const playRoute = (item, fromStart = false) => {
  const restart = fromStart ? { resume: false } : null
  const [path, data] = routeForItem(item)
  return /^\/details\//.test(path) ? [path, { ...data, autoPlay: true, ...restart }] : [path, data]
}
