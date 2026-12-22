import {getItemSubtitlePref, getSeriesSubtitlePref} from '../../services/subtitlePrefs';
import {languageMatches} from '../../utils/audioLanguage';
import {fromServerStream, matchSeriesTrackIndex} from '../../utils/seriesTrackPrefs';
import {isForcedTrack, streamTitleText} from '../../utils/streamTitle';
import {
	isAssSubtitleCodec,
	isBurnInSubtitleCodec,
	isPgsSubtitleCodec,
	isTextSubtitleCodec
} from '../../utils/subtitleCodecs';

const SPECIAL = /\b(commentary|commentaries|jump\s*scare)\b/;
const SDH = /\b(sdh|cc|hoh|hearing\s*impaired|closed\s*caption)\b/;

// Server codecs that always burn in on Smart-TV beyond subtitleCodecs's list
// (Silo's dvd_subtitle and Plex's vobsub; kept local so Xbox host-rendering stays scoped).
const EXTRA_BURN_IN_CODECS = ['dvd_subtitle', 'vobsub'];

const getCodec = (s) => String(s?.codec || s?.Codec || '').trim().toLowerCase();
const getLanguage = (s) => s?.language || s?.Language || '';
const getIsDefault = (s) => s?.isDefault === true || s?.IsDefault === true;
const getIsHearingImpaired = (s) => s?.isHearingImpaired === true || s?.IsHearingImpaired === true;
const getIsCommentary = (s) => s?.isCommentary === true || s?.IsCommentary === true;
const isExternal = (s) => {
	if (typeof s?.isExternal === 'boolean') return s.isExternal;
	if (typeof s?.IsExternal === 'boolean') return s.IsExternal;
	return String(s?.deliveryMethod || s?.DeliveryMethod || '').trim().toLowerCase() === 'external';
};
const isText = (s) => s?.IsTextSubtitleStream === true || isTextSubtitleCodec(getCodec(s));
const isBurnInFormat = (s) => {
	const codec = getCodec(s);
	if (isBurnInSubtitleCodec(codec) || EXTRA_BURN_IN_CODECS.includes(codec)) return true;
	if (s?.isBurnIn === true) return true;
	return String(s?.deliveryMethod || s?.DeliveryMethod || '').trim().toLowerCase() === 'encode';
};

const isSdh = (stream) => getIsHearingImpaired(stream) || SDH.test(streamTitleText(stream));

// Commentary and jump scare warnings read as dialogue right up until they're
// playing, so they sit below anything ordinary.
const isSpecial = (stream) => getIsCommentary(stream) || SPECIAL.test(streamTitleText(stream));

// A format the player can put on screen itself beats one it can't, but only
// once language and the flags above have had their say.
const formatPriority = (stream, {pgsDirectPlay, assDirectPlay}) => {
	if (isBurnInFormat(stream)) return -1;
	const codec = getCodec(stream);
	if (isPgsSubtitleCodec(codec)) return pgsDirectPlay ? 2 : -1;
	if (isAssSubtitleCodec(codec)) return assDirectPlay ? 1 : -1;
	return 0;
};

const compare = (left, right) => (left === right ? 0 : (left ? -1 : 1));

/**
 * Orders candidates the way the other clients do, so the same file lands on the
 * same track everywhere. Preferred language beats the fallback language, which
 * beats English, then commentary sinks, then the SDH preference decides whether
 * hearing impaired tracks rise above the rest or below them.
 *
 * @param {Array} streams - the subtitle tracks to choose between
 * @param {string} [preferredLanguage]
 * @param {Object} [options] - fallbackLanguage, preferSdh,
 *   preferTextSubtitles, preferExternalSubtitles, pgsDirectPlay
 *   and assDirectPlay
 * @returns {Object|undefined} the track to start on
 */
const bestSubtitle = (streams, preferredLanguage, options = {}) => {
	if (!streams?.length) return undefined;

	const {fallbackLanguage} = options;
	const preferSdh = options.preferSdh === true;
	const preferText = options.preferTextSubtitles === true;
	const preferExternal = options.preferExternalSubtitles === true;
	const formats = {
		pgsDirectPlay: options.pgsDirectPlay !== false,
		assDirectPlay: options.assDirectPlay !== false
	};

	const ordered = streams
		.map((stream, position) => ({stream, position, forced: isForcedTrack(stream)}))

	ordered.sort((a, b) => {
		const left = a.stream;
		const right = b.stream;

		const byPreferred = compare(languageMatches(getLanguage(left), preferredLanguage), languageMatches(getLanguage(right), preferredLanguage));
		if (byPreferred) return byPreferred;

		const byFallback = compare(languageMatches(getLanguage(left), fallbackLanguage), languageMatches(getLanguage(right), fallbackLanguage));
		if (byFallback) return byFallback;

		const byEnglish = compare(languageMatches(getLanguage(left), 'eng'), languageMatches(getLanguage(right), 'eng'));
		if (byEnglish) return byEnglish;

		const bySpecial = compare(!isSpecial(left), !isSpecial(right));
		if (bySpecial) return bySpecial;

		// Wanted SDH is matched first. Unwanted SDH only counts once internal and
		// external are settled, so a stray external download can't beat the file's
		// own SDH track unless external files are preferred.
		if (preferSdh) {
			const bySdh = compare(isSdh(left), isSdh(right));
			if (bySdh) return bySdh;
		}

		// A forced track only carries the foreign dialogue, so neither preference
		// below should lift it above a full track.
		if (preferText || preferExternal) {
			const byFull = compare(!a.forced, !b.forced);
			if (byFull) return byFull;
		}

		if (preferText) {
			const byText = compare(isText(left), isText(right));
			if (byText) return byText;
		}

		const byStorage = compare(isExternal(left) === preferExternal, isExternal(right) === preferExternal);
		if (byStorage) return byStorage;

		if (!preferSdh) {
			const bySdh = compare(!isSdh(left), !isSdh(right));
			if (bySdh) return bySdh;
		}

		const byFormat = formatPriority(right, formats) - formatPriority(left, formats);
		if (byFormat) return byFormat;

		// Forced tracks cover only foreign lines, so prefer a full subtitle when available.
		const byForced = compare(!a.forced, !b.forced);
		if (byForced) return byForced;

		const byDefault = compare(getIsDefault(left), getIsDefault(right));
		if (byDefault) return byDefault;

		return a.position - b.position;
	});

	return ordered[0].stream;
};

const pickBy = (streams, settings) => bestSubtitle(streams, settings.subtitleLanguage, {
	fallbackLanguage: settings.fallbackSubtitleLanguage,
	preferSdh: settings.preferSdhSubtitles === true,
	preferTextSubtitles: settings.preferTextSubtitles === true,
	preferExternalSubtitles: settings.preferExternalSubtitles === true,
	pgsDirectPlay: settings.enablePgsRendering !== false,
	assDirectPlay: settings.assDirectPlay !== false,
});

const REWIND_SUBTITLE_SECONDS = 30;

/**
 * The track a short rewind brings up while subtitles are off: the best full track for the viewer's subtitle
 * languages, leaving out the secondary track and anything that would need the stream again or that this player
 * can't draw.
 */
export const rewindSubtitle = (streams, settings, secIndex) => {
	const pgsOn = settings.enablePgsRendering !== false;
	const usable = (streams || []).filter((s) => !isForcedTrack(s) && !s.isBurnIn && s.index !== secIndex &&
		!(s.isImageBased && !pgsOn));
	return pickBy(usable, settings) || null;
};

/**
 * The track Kids Mode's Words on screen switch turns on, or null when none is in a language this home reads.
 * The spoken language comes first when the profile or the app uses it, then the subtitle language, its
 * fallback and the app's language. Forced tracks never count, and the secondary track is left out.
 */
export const kidsSubtitle = (streams, spoken, appLanguage, settings, secIndex) => {
	const full = (streams || []).filter((s) => !isForcedTrack(s) && s.index !== secIndex);
	const homeSpeaksIt = [settings.subtitleLanguage, settings.fallbackSubtitleLanguage, settings.audioLanguage, appLanguage]
		.some((language) => languageMatches(spoken, language));
	const languages = [homeSpeaksIt ? spoken : '', settings.subtitleLanguage, settings.fallbackSubtitleLanguage, appLanguage];
	for (let i = 0; i < languages.length; i++) {
		const matching = full.filter((s) => languageMatches(getLanguage(s), languages[i]));
		const pick = matching.length ? pickBy(matching, settings) : null;
		if (pick) return pick;
	}
	return null;
};

/**
 * What a seek from `from` to `to` (seconds) does to rewind subtitles that are up until `until`, or null when none
 * are: 'show' for a rewind of 30 s or less, 'end' once a seek goes further back or past the start of the rewind,
 * else null.
 */
export const rewindSeek = (from, to, until) => {
	const back = from - to;
	if (until != null) return back > REWIND_SUBTITLE_SECONDS || to >= until ? 'end' : null;
	return back > 0 && back <= REWIND_SUBTITLE_SECONDS ? 'show' : null;
};

/**
 * The subtitle track a fresh playback starts on, or null when there is no usable track.
 *
 * A remembered pick wins. The per item index restores the exact track on a
 * replay, and the per series pick carries to other episodes by language, since
 * the same track sits at a different index in each episode.
 */
export const resolveInitialSubtitle = async (result, item, initialSubtitleIndex, settings, audioStream) => {
	const streams = result?.subtitleStreams || [];
	const pick = () => pickBy(streams, settings);

	// A track picked for this playback outranks anything remembered, the same way the
	// other clients take an explicit index before they look at the series.
	if (initialSubtitleIndex !== undefined && initialSubtitleIndex !== null) {
		if (initialSubtitleIndex < 0) return null;
		const explicit = streams.find((s) => s.index === initialSubtitleIndex);
		if (explicit) return explicit;
	}

	const savedItemIndex = await getItemSubtitlePref(item.Id);
	if (savedItemIndex !== undefined) {
		if (savedItemIndex < 0) return null;
		const savedStream = streams.find((s) => s.index === savedItemIndex);
		if (savedStream) return savedStream;
	}

	if (item.SeriesId) {
		const seriesPref = await getSeriesSubtitlePref(item.SeriesId);
		const matched = seriesPref ? matchSeriesTrackIndex(streams, seriesPref) : null;
		if (matched === -1) return null;
		if (matched !== null) {
			const savedStream = streams.find((s) => s.index === matched);
			if (savedStream) return savedStream;
		}
	}

	return pick() || null;
};

/**
 * Where the track Details shows as active sits in the version's subtitle list,
 * or -1 for off. It runs the player's own resolution, so the screen shows the
 * track playback is going to start on.
 *
 * @param {Object} item - the item, for its remembered picks
 * @param {Object} mediaSource - the version on screen, holding the server's MediaStreams
 * @param {Object} settings
 */
export const detailsSubtitlePosition = async (item, mediaSource, settings, audioStream) => {
	const subs = (mediaSource?.MediaStreams || []).filter((s) => s.Type === 'Subtitle');
	if (!subs.length) return -1;
	// The player matches on the lower case fields, and the ranking reads either case.
	const streams = subs.map((s) => ({...s, ...fromServerStream(s)}));
	const chosen = await resolveInitialSubtitle(
		{subtitleStreams: streams, defaultSubtitleStreamIndex: mediaSource.DefaultSubtitleStreamIndex},
		item, undefined, settings, audioStream && fromServerStream(audioStream)
	);
	return chosen ? streams.indexOf(chosen) : -1;
};
