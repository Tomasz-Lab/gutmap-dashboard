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
  unknown: '#a3a9b1',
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
