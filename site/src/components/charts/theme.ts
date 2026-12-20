/** Chart colours and fonts read from the design tokens in src/styles/tokens.css (ADR 0014). */
export interface ChartTheme {
  /** Okabe-Ito, `--chart-cat-1…7`. */
  categorical: string[]
  sequential: string[]
  unknown: string
  empty: string
  axis: string
  grid: string
  /** Tick labels and other chart text (`--chart-text`). */
  text: string
  /** Sans stack of the page (map labels, tooltips, legends). */
  fontFamily: string
  /** Single-series bars, one ink like a printed figure (`--chart-ink`). */
  ink: string
  /** Mono stack for tick labels, counts and axis names (`--font-mono`). */
  fontMono: string
  /** Body text (`--color-text`): value labels and the paper outline. */
  strong: string
  /** Tooltip ground and edge (`--color-surface-raised`, `--color-border`). */
  raised: string
  border: string
  /** Outline of categorical bars: full-strength text on paper, none on dark. */
  outline: string | null
}

// Dark tokens (the default theme), used when a token cannot be read (tests, SSR).
const FALLBACK: Omit<ChartTheme, 'outline'> = {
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
  empty: '#2a2d32',
  axis: '#7e838a',
  grid: '#1f2226',
  text: '#868a91',
  fontFamily: 'system-ui, sans-serif',
  ink: '#bdbcb7',
  fontMono: 'ui-monospace, monospace',
  strong: '#e9e8e4',
  raised: '#1b1d21',
  border: '#2a2d32',
}

/** Read the current theme (dark or paper, `data-theme` on <html>) from CSS custom properties. */
export function readChartTheme(root: Element = document.documentElement): ChartTheme {
  const style = getComputedStyle(root)
  const get = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback
  const strong = get('--color-text', FALLBACK.strong)
  return {
    categorical: FALLBACK.categorical.map((c, i) => get(`--chart-cat-${i + 1}`, c)),
    sequential: FALLBACK.sequential.map((c, i) => get(`--chart-seq-${i + 1}`, c)),
    unknown: get('--chart-unknown', FALLBACK.unknown),
    empty: get('--chart-empty', FALLBACK.empty),
    axis: get('--chart-axis', FALLBACK.axis),
    grid: get('--chart-grid', FALLBACK.grid),
    text: get('--chart-text', FALLBACK.text),
    fontFamily: getComputedStyle(document.body).fontFamily || FALLBACK.fontFamily,
    ink: get('--chart-ink', FALLBACK.ink),
    fontMono: get('--font-mono', FALLBACK.fontMono),
    strong,
    raised: get('--color-surface-raised', FALLBACK.raised),
    border: get('--color-border', FALLBACK.border),
    outline: root.getAttribute('data-theme') === 'paper' ? strong : null,
  }
}

/** Font size of tick labels, axis names and value labels (10.5 px, `--font-size-2xs`). */
export const CHART_FONT_SIZE = 10.5

/**
 * Hatch of "unknown": 1 px lines every 4 px at 45° over the `--chart-unknown` grey (ECharts
 * decal), so unknown stays apart from ink and grey categories without relying on colour.
 */
export const UNKNOWN_DECAL = {
  symbol: 'rect',
  symbolSize: 1,
  dashArrayX: [1, 0],
  dashArrayY: [1, 3],
  rotation: -Math.PI / 4,
  color: 'rgba(0, 0, 0, 0.4)',
} as const

/** Item style of an "unknown" bar or segment: grey plus the hatch. */
export function unknownStyle(theme: ChartTheme) {
  return { color: theme.unknown, decal: UNKNOWN_DECAL }
}

/**
 * Health group (`health.json` id) → index into `categorical`, the same mapping as the
 * landing's atlas (`features/landing/atlas/palette.ts`): healthy sky blue, IBD/GI orange,
 * metabolic reddish purple, infection vermillion, cancer bluish green, the rest yellow.
 */
export const HEALTH_GROUP_CATEGORY: Readonly<Record<string, number>> = {
  healthy: 4,
  gi_ibd: 1,
  metabolic: 3,
  infection: 5,
  cancer: 2,
  population: 6,
  neurological: 6,
  infant_preterm: 6,
  other_disease: 6,
}

/** Fixed colours of known values (sex, antibiotics), so a value keeps its colour across filters. */
export const VALUE_CATEGORY: Readonly<Record<string, number>> = {
  female: 0,
  male: 1,
  yes: 5,
  no: 2,
}

/**
 * The parts of one ECharts theme shared by every plot (ADR 0014 §3): mono tick labels, an x
 * axis hairline with 4 px outward ticks, no y axis line, no value grid unless asked for, and
 * square hairline tooltips. Option builders spread these into their axes.
 */
export function chartChrome(theme: ChartTheme) {
  const label = { color: theme.text, fontFamily: theme.fontMono, fontSize: CHART_FONT_SIZE }
  return {
    textStyle: { fontFamily: theme.fontMono, color: theme.text, fontSize: CHART_FONT_SIZE },
    tooltip: {
      confine: true,
      backgroundColor: theme.raised,
      borderColor: theme.border,
      borderWidth: 1,
      padding: [6, 8],
      textStyle: { color: theme.strong, fontFamily: theme.fontFamily, fontSize: 12 },
      extraCssText: 'border-radius:0;box-shadow:none;',
    },
    /** Tick labels (mono 10.5 px `--chart-text`). */
    label,
    /** Axis names (callers upper-case the text, as the mono labels elsewhere). */
    name: label,
    /** The x axis: a hairline with outward 4 px ticks. */
    xLine: { show: true, lineStyle: { color: theme.axis, width: 1 } },
    xTick: { show: true, length: 4, inside: false, lineStyle: { color: theme.axis } },
    /** The y axis: no line, no ticks. */
    yLine: { show: false },
    yTick: { show: false },
    /** Value grid, only where reading values matters (e.g. depth). */
    grid: (show: boolean) => ({ show, lineStyle: { color: theme.grid, width: 1 } }),
  }
}

/** Numbers in tooltips and HTML legends: mono, tabular. */
export function monoHtml(text: string, theme: ChartTheme): string {
  return `<span style="font-family:${theme.fontMono.replace(/"/g, "'")};font-variant-numeric:tabular-nums">${text}</span>`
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
