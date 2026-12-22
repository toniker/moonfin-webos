// Preferences that change the Calendar's data or appearance.
const LOOK_KEYS = [
  'calendarScope', 'calendarShowEpisodes', 'calendarShowMovies', 'calendarLibraryIds', 'calendarShowSpecials',
  'calendarShowBadges', 'calendarColorBy', 'calendarSpoilerSafe', 'calendarSelectAction',
  'calendarRequestButton', 'calendarIncludeUnmonitored', 'radarrCalendarShowCinema', 'radarrCalendarShowDigital',
  'radarrCalendarShowPhysical', 'oledMode', 'focusBorderColor',
  'clockDisplay', 'dateFormat', 'timeOffsetHours', 'calendarWeekStart',
]
export const lookKey = (s) => LOOK_KEYS.map((k) => JSON.stringify(s[k])).join('|')
