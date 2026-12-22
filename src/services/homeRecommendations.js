import {scopedGetItems, searchLibraries, visibleLibraryIds} from './libraryScope';
import seerrApi from './seerrApi';
import {normalizeMediaItem} from '../utils/seerrHomeRows';
// Fields needed to score candidates without extra detail calls.
const CANDIDATE_FIELDS = 'Genres,Tags,People,UserData,OfficialRating,ProductionYear,CommunityRating,Studios';

const SEQUEL_STOP_WORDS = new Set([
	'the', 'and', 'with', 'from', 'under', 'over', 'about', 'chapter', 'part', 'movie', 'film'
]);

function keyWords(title) {
	return String(title || '')
		.toLowerCase()
		.replace(/[^\w\s]/g, ' ')
		.split(/\s+/)
		.filter((word) => word.length >= 4 && !SEQUEL_STOP_WORDS.has(word));
}

// True when two titles share their meaningful words, so sequels and franchise
// entries score higher without matching something unrelated.
function isSequelOrSimilarTitle(titleA, titleB) {
	const a = keyWords(titleA);
	const b = keyWords(titleB);
	if (a.length === 0 || b.length === 0) return false;

	const setA = new Set(a);
	const setB = new Set(b);
	const containsAll = (big, small) => [...small].every((word) => big.has(word));
	if (containsAll(setA, setB) || containsAll(setB, setA)) return true;

	if (setA.size === 1 && setB.size === 1) {
		const short = a[0].length <= b[0].length ? a[0] : b[0];
		const long = a[0].length <= b[0].length ? b[0] : a[0];
		return long.startsWith(short) && long.length - short.length <= 2;
	}
	return false;
}

function namesOf(people, type) {
	return (people || []).filter((p) => p && p.Type === type).map((p) => p.Name).filter(Boolean);
}

function idsOf(people, type) {
	return (people || []).filter((p) => p && p.Type === type).map((p) => p.Id).filter(Boolean);
}

function studioNames(studios) {
	return (studios || []).map((s) => (s && typeof s === 'object' ? s.Name : s)).filter(Boolean);
}

function genreList(item) {
	return (item.Genres || []).map((g) => String(g)).filter(Boolean);
}

function tagList(item) {
	return (item.Tags || []).map((t) => String(t)).filter(Boolean);
}

function isPlayed(item) {
	return !!(item.UserData && item.UserData.Played === true);
}

// Descending string compare that keeps the later date first.
function byDateDesc(dateA, dateB) {
	if (dateB < dateA) return -1;
	if (dateB > dateA) return 1;
	return 0;
}

function scoreDiminishing(count, first, second, third = 0) {
	if (count <= 0) return 0;
	if (count === 1) return first;
	if (count === 2) return first + second;
	return first + second + third;
}

function scoreCandidate(candidate, ctx) {
	let score = 0;

	let genreMatches = 0;
	const cGenres = new Set(genreList(candidate));
	for (const g of ctx.genres) {
		if (cGenres.has(g)) genreMatches++;
	}
	score += Math.min(genreMatches * 7, 35);

	let tagMatches = 0;
	const cTags = new Set(tagList(candidate));
	for (const t of ctx.tags) {
		if (cTags.has(t)) tagMatches++;
	}
	score += Math.min(tagMatches * 4, 20);

	const cPeople = candidate.People || [];
	const cActors = new Set(namesOf(cPeople, 'Actor'));
	const cDirectors = new Set(namesOf(cPeople, 'Director'));
	const cWriters = new Set(namesOf(cPeople, 'Writer'));

	let dirMatches = 0;
	for (const d of ctx.directorNames) {
		if (cDirectors.has(d)) dirMatches++;
	}
	score += scoreDiminishing(dirMatches, 15, 10, 5);

	let writerMatches = 0;
	for (const w of ctx.writerNames) {
		if (cWriters.has(w)) writerMatches++;
	}
	score += scoreDiminishing(writerMatches, 15, 10, 5);

	let actorMatches = 0;
	for (const a of ctx.actorNames) {
		if (cActors.has(a)) actorMatches++;
	}
	score += scoreDiminishing(actorMatches, 10, 6, 4);

	let studioMatches = 0;
	const cStudios = new Set(studioNames(candidate.Studios));
	for (const s of ctx.baseStudios) {
		if (cStudios.has(s)) studioMatches++;
	}
	score += scoreDiminishing(studioMatches, 12, 8);

	if (isSequelOrSimilarTitle(ctx.baseName, candidate.Name || '')) score += 25;

	const candYear = candidate.ProductionYear;
	if (typeof candYear === 'number' && typeof ctx.baseYear === 'number') {
		const delta = Math.abs(candYear - ctx.baseYear);
		score += 10.0 * Math.max(0, 1.0 - (delta / 15.0));
	}

	const comm = candidate.CommunityRating;
	if (typeof comm === 'number') {
		if (typeof ctx.baseRating === 'number') {
			const delta = Math.abs(comm - ctx.baseRating);
			score += 10.0 * Math.max(0, 1.0 - (delta / 10.0));
		} else {
			score += comm;
		}
	}

	return score;
}

// The scorer only queries films and shows as candidates, so those are the only seeds it can
// answer for. Moonbase draws the same line, and an episode or a book keeps the server's own row.
export const canScoreSeedLocally = (seed) => seed.Type === 'Movie' || seed.Type === 'Series';

// Local recommender. Pulls candidates that share the seed's genres, tags or
// people, scores them, and returns the best matches sorted by score.
export async function getRecommendations(api, seed, {includeWatched, candidateItemTypes, limit}) {
	const types = candidateItemTypes || (seed.Type === 'Series' ? 'Series' : 'Movie');
	const genres = genreList(seed);
	const tags = tagList(seed);
	const people = seed.People || [];
	const baseStudios = studioNames(seed.Studios);
	const baseYear = typeof seed.ProductionYear === 'number' ? seed.ProductionYear : null;
	const baseRating = typeof seed.CommunityRating === 'number' ? seed.CommunityRating : null;
	const baseId = String(seed.Id || '');

	const ctx = {
		genres,
		tags,
		baseStudios,
		baseYear,
		baseRating,
		baseName: seed.Name || '',
		actorNames: namesOf(people, 'Actor'),
		directorNames: namesOf(people, 'Director'),
		writerNames: namesOf(people, 'Writer')
	};

	const candidatesMap = new Map();
	const addItems = (items) => {
		for (const item of items || []) {
			const id = item && item.Id ? String(item.Id) : '';
			if (id) candidatesMap.set(id, item);
		}
	};

	// Narrowed once for the whole pass rather than per query. A library the user hid shouldn't
	// feed a recommendation any more than it should fill a row.
	const parentIds = await visibleLibraryIds(api, types);
	const askLibraries = (params) => searchLibraries(parentIds, (parentId) =>
		api.getItems(parentId ? {...params, ParentId: parentId} : params));
	const gather = (responses) => responses.forEach((res) => addItems(res && res.Items));

	const queries = [];
	if (genres.length) {
		queries.push(askLibraries({
			IncludeItemTypes: types,
			Genres: genres.join('|'),
			Recursive: true,
			Limit: 40,
			Fields: CANDIDATE_FIELDS,
			EnableTotalRecordCount: false
		}).then(gather).catch(() => {}));
	}
	if (tags.length) {
		queries.push(askLibraries({
			IncludeItemTypes: types,
			Tags: tags.join('|'),
			Recursive: true,
			Limit: 40,
			Fields: CANDIDATE_FIELDS,
			EnableTotalRecordCount: false
		}).then(gather).catch(() => {}));
	}
	const allPersonIds = [...idsOf(people, 'Director'), ...idsOf(people, 'Writer'), ...idsOf(people, 'Actor').slice(0, 10)];
	if (allPersonIds.length) {
		queries.push(askLibraries({
			IncludeItemTypes: types,
			PersonIds: allPersonIds.join(','),
			Recursive: true,
			Limit: 40,
			Fields: CANDIDATE_FIELDS,
			EnableTotalRecordCount: false
		}).then(gather).catch(() => {}));
	}
	await Promise.all(queries);

	const scored = [];
	for (const candidate of candidatesMap.values()) {
		const id = candidate.Id ? String(candidate.Id) : '';
		if (!id || id === baseId) continue;
		if (!includeWatched && isPlayed(candidate)) continue;
		scored.push({item: candidate, score: scoreCandidate(candidate, ctx)});
	}

	// Not enough matches, so pull recent titles in the same genres as filler.
	if (scored.length < (limit || 20)) {
		try {
			const res = await scopedGetItems(api, {
				IncludeItemTypes: types,
				Genres: genres.length ? genres.join('|') : undefined,
				Recursive: true,
				Limit: 30,
				SortBy: 'ProductionYear,SortName',
				SortOrder: 'Descending',
				Fields: CANDIDATE_FIELDS,
				EnableTotalRecordCount: false
			});
			for (const item of (res && res.Items) || []) {
				const id = item && item.Id ? String(item.Id) : '';
				if (!id || candidatesMap.has(id) || id === baseId) continue;
				if (!includeWatched && isPlayed(item)) continue;
				candidatesMap.set(id, item);
				scored.push({item, score: scoreCandidate(item, ctx)});
				if (scored.length >= 30) break;
			}
		} catch (_error) {
			// Filler is best effort.
		}
	}

	scored.sort((a, b) => {
		if (b.score !== a.score) return b.score - a.score;
		return byDateDesc(a.item.PremiereDate || '', b.item.PremiereDate || '');
	});

	return scored.slice(0, limit).map((entry) => entry.item);
}

// Two lists into one, the first getting first claim, and nothing twice.
export function mergeRecommendations(primary, secondary, limit) {
	const merged = [];
	const seen = new Set();
	[primary, secondary].forEach((list) => {
		(list || []).forEach((item) => {
			if (merged.length >= limit || !item) return;
			if (item.Id) {
				if (seen.has(item.Id)) return;
				seen.add(item.Id);
			}
			merged.push(item);
		});
	});
	return merged;
}

// Online recommendations come from TMDB using the plugin's synced key, falling back
// to the Seerr proxy. Results are normalized to the external card shape.
async function fetchTmdbRecommendations(tmdbApiKey, tmdbId, mediaType) {
	if (!tmdbApiKey) return [];
	try {
		let url = `https://api.themoviedb.org/3/${mediaType}/${tmdbId}/recommendations?language=en-US&page=1`;
		const options = {};
		if (tmdbApiKey.startsWith('eyJ')) {
			options.headers = {Authorization: `Bearer ${tmdbApiKey}`};
		} else {
			url += `&api_key=${encodeURIComponent(tmdbApiKey)}`;
		}
		const res = await fetch(url, options);
		if (!res.ok) return [];
		const data = await res.json();
		return Array.isArray(data && data.results) ? data.results : [];
	} catch (_error) {
		return [];
	}
}

async function fetchSeerrRecommendations(tmdbId, mediaType) {
	try {
		const res = mediaType === 'tv'
			? await seerrApi.getTvRecommendations(tmdbId)
			: await seerrApi.getMovieRecommendations(tmdbId);
		return Array.isArray(res && res.results) ? res.results : [];
	} catch (_error) {
		return [];
	}
}

export async function getOnlineRecommendations(settings, seed) {
	const tmdbId = seed.ProviderIds && seed.ProviderIds.Tmdb;
	if (!tmdbId) return [];
	const mediaType = seed.Type === 'Series' ? 'tv' : 'movie';

	let results = await fetchTmdbRecommendations(settings.tmdbApiKey, String(tmdbId), mediaType);
	if (!results.length) results = await fetchSeerrRecommendations(String(tmdbId), mediaType);

	return results.filter((item) => item && item.id).slice(0, 15).map(normalizeMediaItem);
}
