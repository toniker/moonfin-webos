// Which page draws each kind of item. node --conditions=browser src/pages/Details/screenPick.check.mjs
import assert from 'node:assert/strict'
import { stubUnloadable } from '../../../scripts/stubUnloadable.mjs'

stubUnloadable()
const { needsSeriesEpisodes, pickScreen, routeType } = await import('./screenPick.js')

const has = (style) => style === 'v4'
const pick = (type, options = {}) => pickScreen({ type, kids: false, has, ...options })

assert.equal(needsSeriesEpisodes('v4'), true, "Nouveau loads a show's episodes")
assert.equal(needsSeriesEpisodes('v2'), true, 'Modern fallback loads a show’s episodes')
assert.equal(needsSeriesEpisodes('kids'), false, 'Kids keeps its own loading path')

for (const type of ['Movie', 'Series', 'Season', 'Episode', 'Video', 'MusicVideo', 'BoxSet', 'Person']) {
  assert.equal(pick(type), 'v4', `${type} uses Nouveau`)
}
for (const type of ['Playlist', 'MusicAlbum', 'MusicArtist', 'Book', 'AudioBook']) {
  assert.equal(pick(type), 'v2', `${type} keeps the Modern fallback`)
}

assert.equal(routeType('/person/:id'), 'Person')
assert.equal(routeType('/seerr/item/:mediatype/:id', 'person'), 'Person')
assert.equal(routeType('/seerr/item/:mediatype/:id', 'collection'), 'BoxSet')
assert.equal(routeType('/details/:id'), '')
assert.equal(routeType('/album/:id'), '')
assert.equal(routeType('/artist/:id'), '')

assert.equal(pick('Movie', { kids: true }), 'kids', 'Kids keeps its override for movies')
assert.equal(pick('Series', { kids: true }), 'kids', 'Kids keeps its override for shows')
assert.equal(pick('Person', { kids: true }), 'v4', 'Kids does not override person pages')
assert.equal(pickScreen({ type: 'Movie', has: () => false }), 'v2', 'missing Nouveau falls back to Modern')

console.log('screenPick ok')
