// The player's OSD buttons for video as plain models: { id, action, icon, label, disabled,
// active, color }. Icons are public/icons/osd_<Name>.webp.
import $L from '../../services/i18n.js'
import { arrange, OSD_BUTTONS, OSD_ORDER_KEY, OSD_HIDDEN_KEY } from '../../utils/buttonLayout.js'
import { skipBackSeconds, skipForwardSeconds, zoomSettingFromInternal } from '../../utils/playbackTuning.js'
import { getZoomModeOptions } from '../Settings/settingsOptions.js'

const FAVORITE_PINK = '#cf6679ff'

const SEEK_ICONS = { 5: '5', 10: '10', 30: '30' }
const seekBackIcon = (s) => (SEEK_ICONS[s] ? `osd_Replay${s}` : 'osd_Rewind')
const seekForwardIcon = (s) => (SEEK_ICONS[s] ? `osd_Forward${s}` : 'osd_Forward')

const zoomLabel = (zoomMode) => {
  const hit = getZoomModeOptions().find((o) => o.value === zoomSettingFromInternal(zoomMode))
  return hit ? hit.label : ''
}

// f: isPaused, hasNextTrack, nextEpisode, audioCount, subtitleCount, chapterCount,
// canDownload, subtitleOn, hasCast, selectedQuality, zoomMode, sleepOn, canBrowseEpisodes, canQueue, isFavorite,
// canFavorite, inParty.
export const osdButtons = (f, s) => {
  const top = []
  top.push(
    { id: 'previous', icon: 'osd_Previous', label: $L('Previous'), action: 'prevTrack' },
    { id: 'rewind', icon: seekBackIcon(skipBackSeconds(s)), label: $L('Seek back'), action: 'rewind' },
    { id: 'playPause', icon: f.isPaused ? 'osd_Play' : 'osd_Pause', label: f.isPaused ? $L('Play') : $L('Pause'), action: 'playPause' },
    { id: 'forward', icon: seekForwardIcon(skipForwardSeconds(s)), label: $L('Seek forward'), action: 'forward' }
  )
  if (f.hasNextTrack) top.push({ id: 'nextTrack', icon: 'osd_Next', label: $L('Next'), action: 'nextTrack' })
  else if (f.nextEpisode) top.push({ id: 'next', icon: 'osd_Next', label: $L('Next Episode'), action: 'next' })

  const order = s[OSD_ORDER_KEY]
  const hidden = s[OSD_HIDDEN_KEY]
  const subtitles = f.subtitleCount > 0 || f.canDownload
    ? [{ id: 'subtitles', icon: f.subtitleOn ? 'osd_Subtitle' : 'osd_SubtitleOff', label: $L('Subtitles'), action: 'subtitle' }]
    : []
  const audio = f.audioCount > 1 ? [{ id: 'audio', icon: 'osd_Audio', label: $L('Audio'), action: 'audio' }] : []
  const zoom = { id: 'zoom', icon: 'osd_Zoom', label: $L('Zoom').concat(` (${zoomLabel(f.zoomMode)})`), action: 'zoom', active: f.zoomMode !== 'fit' }
  const sleep = { id: 'sleep', icon: 'osd_Sleep', label: $L('Sleep timer'), action: 'sleep', active: !!f.sleepOn }
  const info = { id: 'info', icon: 'osd_Info', label: $L('Playback Information'), action: 'info' }
  const party = f.inParty
    ? [
        { id: 'partyChat', icon: 'osd_Chat', label: $L('Chat'), action: 'partyChat' },
        { id: 'party', icon: 'osd_Cast', label: $L('Your watch party'), action: 'party' },
      ]
    : []
  const bottom = party.concat(arrange(
    [
      ...(f.canFavorite
        ? [{
            id: 'favorite',
            icon: f.isFavorite ? 'osd_FavoriteFilled' : 'osd_Favorite',
            color: f.isFavorite ? FAVORITE_PINK : undefined,
            label: f.isFavorite ? $L('Remove from Favorites') : $L('Add to Favorites'),
            action: 'favorite',
          }]
        : []),
      ...(f.chapterCount > 0 ? [{ id: 'chapters', icon: 'osd_Chapters', label: $L('Chapters'), action: 'chapter' }] : []),
      ...(f.canBrowseEpisodes ? [{ id: 'episodes', icon: 'osd_Episodes', label: $L('Episodes'), action: 'episodes' }] : []),
      ...(f.canQueue ? [{ id: 'queue', icon: 'osd_PlaylistPlay', label: $L('Playback queue'), action: 'queue' }] : []),
      ...subtitles,
      ...audio,
      { id: 'castAndCrew', icon: 'osd_Cast', label: $L('Cast & Crew'), action: 'cast', disabled: !f.hasCast },
      { id: 'quality', icon: 'osd_Quality', label: $L('Playback Quality'), action: 'quality', active: f.selectedQuality != null },
      zoom,
      sleep,
      info,
    ],
    { order, hidden, catalogue: OSD_BUTTONS }
  ))
  return { top, bottom }
}
