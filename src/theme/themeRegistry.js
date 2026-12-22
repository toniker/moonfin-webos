import {parseThemeSpec} from './themeSpec.js';
import builtInJson from './builtinThemes.js';

// The built-ins are pinned copies of the Themes repo's, in ./builtin.
const builtInThemes = Object.freeze({
	moonfin: parseThemeSpec(builtInJson.moonfin),
	neon_pulse: parseThemeSpec(builtInJson.neon_pulse),
	glass: parseThemeSpec(builtInJson.glass),
	'8bit_hero': parseThemeSpec(builtInJson['8bit_hero'])
});

const builtInThemeIds = new Set(Object.keys(builtInThemes));
export const isBuiltInThemeId = (id) => builtInThemeIds.has(id);

// The Focus Color a built-in pick writes, the picker's and sync's named colors: moonfinCyan,
// neonPulseMagenta, white and eightBitGold.
const BUILT_IN_FOCUS_COLORS = {moonfin: '#00a4dc', neon_pulse: '#ff2e92', glass: '#ffffff', '8bit_hero': '#ffcd75'};
export const builtInFocusColor = (id) => BUILT_IN_FOCUS_COLORS[id];

export const getAvailableThemes = () => builtInThemes;

export const getAvailableThemeList = () => {
	return Object.values(builtInThemes);
};

// The theme Preview draws until it ends. It's held in memory only and isn't listed.
let previewTheme = null;
export const setPreviewTheme = (spec) => {
	previewTheme = spec || null;
};
export const getPreviewTheme = () => previewTheme;

export const resolveThemeById = (id) => (previewTheme && previewTheme.id === id ? previewTheme : getAvailableThemes()[id]) || builtInThemes.moonfin;
