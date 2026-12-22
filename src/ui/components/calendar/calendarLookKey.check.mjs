import assert from 'node:assert/strict'
import { lookKey } from './calendarLookKey.js'

const prefs = { calendarStyle: 'countdown', calendarImageType: 'thumb', calendarScope: 'all' }
assert.equal(
  lookKey(prefs),
  lookKey({ ...prefs, calendarStyle: 'agenda', calendarImageType: 'poster' }),
  'retired presentation preferences do not invalidate the calendar view',
)
assert.notEqual(
  lookKey(prefs),
  lookKey({ ...prefs, calendarScope: 'myShows' }),
  'data-affecting preferences still invalidate the calendar view',
)

console.log('calendarLookKey ok')
