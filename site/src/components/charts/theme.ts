/** Chart colours read from the design tokens in src/styles/tokens.css. */
export interface ChartTheme {
  categorical: string[]
  sequential: string[]
  unknown: string
  empty: string
  axis: string
  grid: string
  text: string
  fontFamily: string
}

const FALLBACK: ChartTheme = {
  categorical: ['#0072b2', '#e69f00', '#009e73', '#cc79a7', '#56b4e9', '#d55e00', '#f0e442'],
  sequential: [
    '#440154',
    '#472d7b',
    '#3b528b',
    '#2c728e',
    '#21918c',
    '#28ae80',
    '#5ec962',
    '#addc30',
    '#fde725',
  ],
  unknown: '#8c939b',
  empty: '#e6e8eb',
  axis: '#8a929c',
  grid: '#eceef1',
  text: '#59636e',
  fontFamily: 'system-ui, sans-serif',
}

/** Read the current theme (light or dark) from CSS custom properties. */
export function readChartTheme(root: Element = document.documentElement): ChartTheme {
  const style = getComputedStyle(root)
  const get = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback
  return {
    categorical: FALLBACK.categorical.map((c, i) => get(`--chart-cat-${i + 1}`, c)),
    sequential: FALLBACK.sequential.map((c, i) => get(`--chart-seq-${i + 1}`, c)),
    unknown: get('--chart-unknown', FALLBACK.unknown),
    empty: get('--chart-empty', FALLBACK.empty),
    axis: get('--chart-axis', FALLBACK.axis),
    grid: get('--chart-grid', FALLBACK.grid),
    text: get('--chart-text', FALLBACK.text),
    fontFamily: getComputedStyle(document.body).fontFamily || FALLBACK.fontFamily,
  }
}

/** Text colours used on top of chart fills (bar labels). */
export const LABEL_LIGHT = '#ffffff'
export const LABEL_DARK = '#111111'

function channel(c: number): number {
  const s = c / 255
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
}

/** WCAG contrast ratio of two `#rrggbb` colours (1–21); 1 when either cannot be parsed. */
export function contrastRatio(a: string, b: string): number {
  const lum = (hex: string) => {
    const m = /^#([0-9a-f]{6})$/i.exec(hex.trim())
    if (!m) return null
    const n = parseInt(m[1]!, 16)
    return 0.2126 * channel(n >> 16) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255)
  }
  const la = lum(a)
  const lb = lum(b)
  if (la === null || lb === null) return 1
  const [hi, lo] = la > lb ? [la, lb] : [lb, la]
  return (hi + 0.05) / (lo + 0.05)
}

/** White or near-black, whichever reads better on `fill` (labels inside bars). */
export function labelColorOn(fill: string): string {
  return contrastRatio(LABEL_LIGHT, fill) >= contrastRatio(LABEL_DARK, fill)
    ? LABEL_LIGHT
    : LABEL_DARK
}
