// Which page draws each kind of item.   node --conditions=browser src/pages/Details/screenPick.check.mjs
import assert from 'node:assert/strict'
import { stubUnloadable } from '../../../scripts/stubUnloadable.mjs'

stubUnloadable()
const { needsSeriesEpisodes, pickScreen, routeType } = await import('./screenPick.js')

const STYLES = ['v1', 'v3', 'v4', 'v5', 'v6', 'v7', 'v8', 'v9', 'v10', 'kids']
const has = (st) => STYLES.indexOf(st) >= 0
const pick = (type, style, o = {}) => pickScreen({ type, style, quickLook: false, kids: false, has, ...o })
assert.equal(needsSeriesEpisodes(pick('Series', 'v8', { quickLook: true })), false)
assert.equal(needsSeriesEpisodes(pick('Series', 'v8')), true, 'Quick Look full page opens Modern with Episodes')
assert.equal(needsSeriesEpisodes(pick('Series', 'v9')), false, 'Frost loads lazily')

// kind, style, the page it draws
const table = [
  ['Movie', 'v1', 'v1'],
  ['Movie', 'v2', 'v2'],
  ['Movie', 'v8', 'v2'],
  ['Series', 'v5', 'v5'],
  ['Episode', 'v10', 'v10'],
  ['BoxSet', 'v4', 'v4'],
  ['MusicVideo', 'v9', 'v9'],
  ['Person', 'v1', 'v1'],
  ['Person', 'v5', 'v3'],
  ['Person', 'v6', 'v2'],
  ['Person', 'v10', 'v10'],
  ['MusicAlbum', 'v1', 'v1'],
  ['MusicAlbum', 'v4', 'v2'],
  ['MusicArtist', 'v4', 'v2'],
  ['MusicArtist', 'v1', 'v1'],
  ['MusicAlbum', 'v5', 'v3'],
  ['MusicAlbum', 'v6', 'v2'],
  ['MusicAlbum', 'v10', 'v10'],
  ['Playlist', 'v1', 'v1'],
  ['Playlist', 'v3', 'v2'],
  ['Book', 'v10', 'v10'],
  ['Book', 'v7', 'v2'],
  ['Book', 'v4', 'v2'],
  ['AudioBook', 'v4', 'v2'],
  ['Audio', 'v10', 'v2'],
]
table.forEach(([type, style, page]) => {
  assert.equal(pick(type, style), page, `${type} ${style}`)
})

// A route that names its type picks the screen that type gets before the record loads.
assert.equal(routeType('/person/:id'), 'Person')
assert.equal(routeType('/seerr/item/:mediatype/:id', 'person'), 'Person')
assert.equal(routeType('/seerr/item/:mediatype/:id', 'collection'), 'BoxSet')
assert.equal(routeType('/details/:id'), '')
assert.equal(routeType('/album/:id'), '')
assert.equal(routeType('/artist/:id'), '')
// Quick Look's drawer stays its own.
assert.equal(pick('Movie', 'v8', { quickLook: true }), 'v8')
assert.equal(pick('Person', 'v8', { quickLook: true }), 'v8')
// Kids Mode keeps its own page for shows and movies.
assert.equal(pick('Movie', 'v6', { kids: true }), 'kids')
assert.equal(pick('Series', 'v1', { kids: true }), 'kids')
assert.equal(pick('Person', 'v1', { kids: true }), 'v1')
// A style without a component falls back to Modern.
assert.equal(pickScreen({ type: 'Movie', style: 'v4', has: () => false }), 'v2')

console.log('screenPick ok')