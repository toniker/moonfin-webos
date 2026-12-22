// The one theme this fork draws with, hardcoded: the Themes repo's Glass copy, pinned into
// ./builtin and written into builtinThemes.js by scripts/builtinThemes.mjs.
import { parseThemeSpec } from './themeSpec.js'
import { default as builtInJson } from './builtinThemes.js'

export const glassTheme = parseThemeSpec(builtInJson.glass)