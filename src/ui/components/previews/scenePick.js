// Which preview the stage draws, and with what, for the settings live preview.
import { SEASONAL_KEYS, SUBTITLE_HDR_KEYS, sceneOfRow } from '../../../pages/Settings/previewRows.js'

const PLAYER_MOMENTS = {
  introAction: 'intro', nextUpCountdownStyle: 'countdown', outroAction: 'outro', replaceSkipOutroWithNextUp: 'outro', nextUpBehavior: 'end',
  nextUpTimeout: 'end', showNextAirDate: 'airDate', dateFormat: 'airDate', showDescriptionOnPause: 'paused',
}
// The subtitle look is judged with the controls away, the way most of a film is watched.
const STAGE_MOMENTS = { trickplay: 'seek', subtitles: 'watching' }
const RAIL_OPEN_KEYS = ['showClock', 'clockDisplay', 'timeOffsetHours']

// The overrides a picker's focused choice puts over the saved settings. [trying] is {key, value}.
export const triedOverrides = (trying) => ({ [trying.key]: trying.value })

// [s] holds the settings with the tried value over them.
export const settingsPick = (scene, row, s) => {
  const focusKey = row ? row.key : null
  const stage = row && row.stage && sceneOfRow(row) === scene ? row.stage : null
  if (scene === 'details') {
    // Most styles open playlists in Modern, the only page with tabs to expand.
    if (focusKey === 'detailExpandedTabs') return { kind: 'details', variant: 'v2', focusKey }
    return { kind: 'details', variant: s.detailScreenStyle || 'v4', focusKey }
  }
  if (scene === 'search') return { kind: 'search' }
  if (scene === 'calendar') return { kind: 'calendar', month: focusKey === 'calendarWeekStart' }
  if (scene === 'library') return { kind: 'library', focusKey }
  if (scene === 'player') return { kind: 'player', moment: STAGE_MOMENTS[stage] || PLAYER_MOMENTS[focusKey] || 'middle', hdr: SUBTITLE_HDR_KEYS.indexOf(focusKey) >= 0 }
  const seasonal = SEASONAL_KEYS.indexOf(focusKey) >= 0
  return {
    kind: 'home',
    railOpen: RAIL_OPEN_KEYS.indexOf(focusKey) >= 0,
    seasonal,
    homeRows: true,
    focusCard: focusKey === 'focusBorderColor' || seasonal,
    atUiScale: focusKey === 'uiScale' || focusKey === 'homeRowsPosterSize',
  }
}
