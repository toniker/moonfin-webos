import { pickEpisodePlayTarget } from '../../../utils/episodePlayTarget.js'
import { cleanOverview } from '../../../utils/overviewText.js'

export const seriesOverview = (episodes, nextUp, fallback) => {
  if (!episodes.some((ep) => ep.UserData?.Played)) return fallback
  const target = pickEpisodePlayTarget(episodes, nextUp)
  if (!target || (target.UserData?.Played && !target.UserData.PlaybackPositionTicks)) return fallback
  const summary = target.Overview || episodes.find((ep) => ep.Id === target.Id)?.Overview
  return cleanOverview(summary || '') || fallback
}
