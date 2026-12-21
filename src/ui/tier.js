import { getPerfTier } from '../utils/perfTier.js'

export const legacy = false

// The C5 defaults to high unless Performance Mode overrides it.
export const perfTier = getPerfTier

// A transition's duration on the high tier, else 0 (instant).
export const highMs = (ms) => (perfTier() === 'high' ? ms : 0)

export const tier = { legacy }
