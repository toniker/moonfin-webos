import assert from 'node:assert/strict'
import {videoResults} from './videoResults.js'
const videos = ['Movie','Series','Episode','MusicVideo'].map(Type => ({Type}))
const mixed = [...videos, {Type:'TvChannel'}, {Type:'Program'}, {Type:'Recording'}, {CollectionType:'LiveTV'}, {CollectionType:'music'}, {Type:'Game'}, {Type:'Audio'}, {Type:'Book'}, {Type:'Photo'}]
assert.deepEqual(videoResults(mixed), videos)
assert.deepEqual(videoResults({Items:mixed,TotalRecordCount:10}), {Items:videos,TotalRecordCount:10})
assert.deepEqual(videoResults({SearchHints:mixed}).SearchHints, videos)
