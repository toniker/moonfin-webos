const SEASONAL_EFFECTS = ['none', 'snow'];
export const SEASONAL_DENSITIES = ['light'];

const LEGACY_EFFECTS = { winter: 'snow' };

// Undefined for a value this app doesn't know, so a sync leaves the local choice alone.
export const normalizeSeasonalTheme = (value) => {
	if (typeof value !== 'string') return undefined;
	const key = value.trim().toLowerCase();
	if (SEASONAL_EFFECTS.includes(key)) return key;
	return LEGACY_EFFECTS[key];
};

export const normalizeSeasonalDensity = (value) =>
	(SEASONAL_DENSITIES.includes(value) ? value : 'light');
