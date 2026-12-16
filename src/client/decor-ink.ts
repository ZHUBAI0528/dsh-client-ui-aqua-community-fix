/**
 * Decor ink presets.
 *
 * Each decoration (the particle whale, the ambient marine life, the interactive
 * mesh) draws itself in ONE colour, and the shipped colour is scheme-dependent:
 * the grid was authored as a dark navy that is invisible on the dark fluid
 * board, so "follow the scheme" is the default entry rather than a colour.
 * Every other entry supplies its own light/dark pair — the same shape the text
 * colour presets use, so the panel can offer them with one control.
 */
export interface DecorInkPreset {
  /** Preset id ('' = follow the resolved scheme). */
  id: string
  /** Chinese copy for the picker. */
  zh: string
  /** English copy for the picker. */
  en: string
  /** Ink for the light appearance ('' for the follow entry). */
  light: string
  /** Ink for the dark appearance ('' for the follow entry). */
  dark: string
}

/** The pickable decor inks, "follow the scheme" first. */
export const DECOR_INKS: readonly DecorInkPreset[] = [
  { id: '', zh: '跟随方案', en: 'Follow scheme', light: '', dark: '' },
  { id: 'cyan', zh: '深海青', en: 'Deep cyan', light: '#2F6F8F', dark: '#8FD6F0' },
  { id: 'violet', zh: '星云紫', en: 'Nebula violet', light: '#5B4B9E', dark: '#BFA8FF' },
  { id: 'rose', zh: '珊瑚粉', en: 'Coral rose', light: '#A85A6B', dark: '#FFB3C1' },
  { id: 'mint', zh: '薄荷绿', en: 'Mint', light: '#3F7F6B', dark: '#9FE8CF' },
  { id: 'sand', zh: '暖砂', en: 'Warm sand', light: '#9A7B43', dark: '#F0D8A8' },
  { id: 'steel', zh: '钢灰', en: 'Steel grey', light: '#5A6472', dark: '#C6D2E0' },
]

/**
 * Resolve one preset id to the ink for the given scheme.
 *
 * @param id - preset id from {@link DECOR_INKS}.
 * @param dark - resolved scheme.
 * @returns the colour, or '' when the decoration should follow the scheme.
 */
export function decorInkValue(id: string, dark: boolean): string {
  const preset = DECOR_INKS.find(item => item.id === id)
  if (preset === undefined || preset.id === '') return ''
  return dark ? preset.dark : preset.light
}

/**
 * Split a `#rgb` / `#rrggbb` colour into channels.
 *
 * @param hex - the colour.
 * @returns the channels, or null when the string is not a colour.
 */
export function inkChannels(hex: string): { r: number; g: number; b: number } | null {
  const raw = hex.trim().replace('#', '')
  const full = raw.length === 3 ? raw.split('').map(char => char + char).join('') : raw
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return null
  return {
    r: Number.parseInt(full.slice(0, 2), 16),
    g: Number.parseInt(full.slice(2, 4), 16),
    b: Number.parseInt(full.slice(4, 6), 16),
  }
}

/**
 * Build the `rgba(r, g, b, ` prefix the canvas modules append an alpha to.
 *
 * @param hex - the colour.
 * @returns the prefix, or null when the string is not a colour.
 */
export function inkPrefix(hex: string): string | null {
  const channels = inkChannels(hex)
  return channels === null ? null : `rgba(${channels.r}, ${channels.g}, ${channels.b}, `
}
