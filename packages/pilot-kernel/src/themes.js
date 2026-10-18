import { GLOBAL_THEME_IDS } from '@highered/shared-personalization'

/**
 * Themes come from the shared token contract, so every pilot module offers
 * exactly what the other surfaces do. `daylight` is the default and is not a
 * stored choice.
 */
export const THEME_IDS = Object.freeze(['daylight', ...GLOBAL_THEME_IDS])
const THEME_LABELS = Object.freeze({ daylight: 'Daylight', midnight: 'Midnight', busmap: 'BusMap', forest: 'Forest', sunset: 'Sunset', access: 'High contrast' })
export const THEME_OPTIONS = Object.freeze(THEME_IDS.map((id) => ({ id, label: THEME_LABELS[id] || id })))
