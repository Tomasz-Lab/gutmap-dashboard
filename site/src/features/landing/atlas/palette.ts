// Colours of the atlas figure. The landing is dark-only (ADR 0011); its colours are the dark
// tokens in styles/tokens.css (ADR 0014): --color-bg, --color-text, --color-text-subtle,
// viridis (--chart-seq-3…9) for samples per country, Okabe-Ito (--chart-cat-*) for health
// status, --chart-unknown for unknown. Canvas needs the raw values, so they are repeated here.
// These hex values must stay equal to the dark tokens: palette.test.ts compares them.

export const BG = '#0f1012'
export const INK = '#e9e8e4'
export const SUBTLE = '#868a91'

type Rgb = [number, number, number]

const hex = (h: string): Rgb => [
  parseInt(h.slice(1, 3), 16),
  parseInt(h.slice(3, 5), 16),
  parseInt(h.slice(5, 7), 16),
]
const toHex = (c: Rgb) =>
  `#${c
    .map((v) =>
      Math.round(Math.max(0, Math.min(255, v)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`

/** Linear mix of two `#rrggbb` colours (`t` = 0 → `a`, 1 → `b`). */
export function mix(a: string, b: string, t: number): string {
  const ca = hex(a)
  const cb = hex(b)
  return toHex([0, 1, 2].map((i) => ca[i]! + (cb[i]! - ca[i]!) * t) as Rgb)
}

export const VIRIDIS = ['#3b528b', '#2c728e', '#21918c', '#28ae80', '#5ec962', '#addc30', '#fde725']

export function viridis(t: number): string {
  const x = Math.max(0, Math.min(1, t)) * (VIRIDIS.length - 1)
  const i = Math.min(VIRIDIS.length - 2, Math.floor(x))
  return mix(VIRIDIS[i]!, VIRIDIS[i + 1]!, x - i)
}

/** Health categories drawn on the map (≤ 7, Okabe-Ito; the last is always unknown). */
export const HEALTH_CATEGORIES: readonly { label: string; color: string }[] = [
  { label: 'Healthy', color: '#56b4e9' },
  { label: 'IBD / GI', color: '#e69f00' },
  { label: 'Metabolic', color: '#cc79a7' },
  { label: 'Infection', color: '#d55e00' },
  { label: 'Cancer', color: '#009e73' },
  { label: 'Other', color: '#f0e442' },
  { label: 'Unknown', color: '#8c939b' },
]
export const UNKNOWN_CATEGORY = HEALTH_CATEGORIES.length - 1

/** `health.json` group id → map category ("Other" groups the remaining disease groups). */
const GROUP_TO_CATEGORY: Record<string, number> = {
  healthy: 0,
  gi_ibd: 1,
  metabolic: 2,
  infection: 3,
  cancer: 4,
  neurological: 5,
  other_disease: 5,
  infant_preterm: 5,
  population: 5,
  unknown: UNKNOWN_CATEGORY,
}

export const categoryOfGroup = (group: string | undefined): number =>
  (group !== undefined ? GROUP_TO_CATEGORY[group] : undefined) ?? UNKNOWN_CATEGORY

/** Number of viridis steps for the land cells of sampled countries. */
export const N_LEVELS = 10

/**
 * Sprite colour table: three greys for unsampled land, N_LEVELS viridis steps, then the
 * health categories. Index `i + COLOR_COUNT` is the highlighted variant of colour `i`.
 */
export const C_LAND = 0
export const C_VIRIDIS = 3
export const C_HEALTH = C_VIRIDIS + N_LEVELS
export const COLORS: readonly string[] = [
  '#4a4e55',
  '#53575e',
  '#5c6068',
  ...Array.from({ length: N_LEVELS }, (_, i) => viridis(0.08 + (0.92 * i) / (N_LEVELS - 1))),
  ...HEALTH_CATEGORIES.map((c) => c.color),
]
export const COLOR_COUNT = COLORS.length
