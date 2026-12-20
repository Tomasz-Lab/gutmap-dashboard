import { useEffect, useState } from 'react'
import { project, unproject } from '../../lib/geo/projection'
import { subscribeTheme } from '../../styles/theme'
import type { ChartTheme, EChartsOption } from '../charts'
import { labelColorOn, LABEL_LIGHT } from '../charts/theme'
import { formatCount } from '../layout/format'
import type { MapView } from './frame'
import { GRATICULE_NAME, OUTLINE_NAME } from './frameGeo'
import { WORLD_MAP_NAME } from './geometry'
import { formatShare, type MapDatum } from './mapData'
import { readMapRamp } from './ramp'
import { scaleDomain, type MapScale } from './scale'

/** Colours and fonts the map needs beyond the chart theme (ADR 0014 section 4, map chrome). */
export interface MapColors {
  accent: string
  text: string
  bg: string
  raised: string
  border: string
  borderSoft: string
  fontMono: string
  /** Colour ramp for counts, low → high (`--chart-map-low` … `--chart-map-high`). */
  ramp: string[]
}

/** Reads the map's extra colours from the design tokens (dark or paper). */
export function readMapColors(root: Element = document.documentElement): MapColors {
  const style = getComputedStyle(root)
  const get = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback
  return {
    accent: get('--color-accent', '#8ea2ff'),
    text: get('--color-text', '#eceae4'),
    bg: get('--color-bg', '#101114'),
    raised: get('--color-surface-raised', '#1d1f23'),
    border: get('--color-border', '#2e3136'),
    borderSoft: get('--color-border-soft', '#1f2226'),
    fontMono: get('--font-mono', 'ui-monospace, monospace'),
    ramp: readMapRamp(root),
  }
}

/** Map colours that follow the theme (`data-theme` on <html>), like `useChartTheme`. */
export function useMapColors(): MapColors {
  const [colors, setColors] = useState(() => readMapColors())
  useEffect(() => {
    return subscribeTheme(() => setColors(readMapColors()))
  }, [])
  return colors
}

const rgb = (hex: string): [number, number, number] => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  const n = m ? parseInt(m[1]!, 16) : 0x808080
  return [n >> 16, (n >> 8) & 255, n & 255]
}

/** Colour at `t` (0–1, clamped) along the ramp, linear in sRGB between stops, as `#rrggbb`. */
export function rampColor(stops: readonly string[], t: number): string {
  if (stops.length === 0) return '#808080'
  if (stops.length === 1) return stops[0]!
  const x = Math.min(1, Math.max(0, Number.isFinite(t) ? t : 0)) * (stops.length - 1)
  const i = Math.min(stops.length - 2, Math.floor(x))
  const f = x - i
  const a = rgb(stops[i]!)
  const b = rgb(stops[i + 1]!)
  return `#${a
    .map((v, k) =>
      Math.round(v + (b[k]! - v) * f)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`
}

/**
 * Natural Earth I for ECharts (`series.projection`). ECharts expects screen coordinates
 * (y down); `project` is y up.
 */
export const MAP_PROJECTION = {
  project: ([lon, lat]: number[]) => {
    const [x, y] = project(lon!, lat!)
    return [x, -y]
  },
  unproject: ([x, y]: number[]) => unproject(x!, -y!),
}

export interface MapOptionInput {
  data: MapDatum[]
  scale: MapScale
  theme: ChartTheme
  colors: MapColors
  /** ISO3 → display name. */
  nameOf: (iso3: string) => string
  /** Selection size the tooltip share is relative to. */
  total: number
  view: MapView
  /** Counts the colour scale spans (default: the coloured countries); see `scaleCounts`. */
  domainCounts?: number[]
  /** A country filter is active: unselected countries offer to be added (see `tooltipHtml`). */
  countryFilter?: boolean
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

interface MapParams {
  name: string
  data?: MapDatum | null
}

/**
 * Tooltip HTML for one region: country, count, share of the selection, and "Selected" when the
 * country is in the filter. A country outside an active country filter (`countryFilter`) shows
 * what clicking it would add instead ("Click to add · N samples"), also when that is 0 under the
 * other filters (it has no map datum then). Numbers are set in the mono font.
 */
export function tooltipHtml(
  params: MapParams,
  nameOf: (iso3: string) => string,
  total: number,
  mono = 'monospace',
  countryFilter = false,
) {
  const count = params.data?.count ?? 0
  const samples = count === 1 ? 'sample' : 'samples'
  const num = (text: string) => `<span style="font-family:${escapeHtml(mono)}">${text}</span>`
  if (params.data?.addable || (countryFilter && !params.data?.selected)) {
    return (
      `<strong>${escapeHtml(nameOf(params.name))}</strong><br/>` +
      `Click to add · ${num(formatCount(count))} ${samples}`
    )
  }
  return (
    `<strong>${escapeHtml(nameOf(params.name))}</strong><br/>` +
    `${num(formatCount(count))} ${samples} · ${num(formatShare(count, total))} of selection` +
    (params.data?.selected ? '<br/>Selected' : '')
  )
}

/** Count labels: ink that reads on the fill, with a 2 px halo in the opposite tone. */
function labelStyle(fill: string) {
  const light = labelColorOn(fill) === LABEL_LIGHT
  return {
    color: light ? '#ffffff' : '#111111',
    textBorderColor: light ? 'rgb(0 0 0 / 0.55)' : 'rgb(255 255 255 / 0.6)',
  }
}

/** The outline of the globe and the graticule: drawn, but inert (no hover, tooltip, click). */
function frameItems(colors: MapColors) {
  const inert = {
    silent: true,
    label: { show: false },
    emphasis: { disabled: true },
    tooltip: { show: false },
  }
  return [
    { name: OUTLINE_NAME, ...inert, itemStyle: { borderColor: colors.border, borderWidth: 1 } },
    {
      name: GRATICULE_NAME,
      ...inert,
      itemStyle: { borderColor: colors.borderSoft, borderWidth: 1 },
    },
  ]
}

/** Full ECharts option for the world map. */
export function buildMapOption({
  data,
  scale,
  theme,
  colors,
  nameOf,
  total,
  view,
  domainCounts,
  countryFilter = false,
}: MapOptionInput): EChartsOption {
  const [min, max] = scaleDomain(
    domainCounts ?? data.filter((d) => !d.addable).map((d) => d.count),
    scale,
  )
  const textStyle = { color: theme.text, fontFamily: theme.fontFamily }
  // Each country's fill is computed here (no visualMap), so its label can pick a readable ink.
  const items = data.map((d) => {
    // Outside an active country filter: plain "no samples" land, whatever it would add.
    if (d.addable) return { ...d, itemStyle: { ...d.itemStyle, areaColor: theme.empty } }
    if (d.count <= 0) return d
    const fill = rampColor(colors.ramp, (d.value - min) / (max - min))
    return {
      ...d,
      itemStyle: { ...d.itemStyle, areaColor: fill },
      label: { ...d.label, ...labelStyle(fill) },
    }
  })
  return {
    textStyle,
    tooltip: {
      trigger: 'item',
      confine: true,
      backgroundColor: colors.raised,
      borderColor: colors.border,
      borderWidth: 1,
      padding: [6, 8],
      extraCssText: 'box-shadow:none;border-radius:0;',
      textStyle: { color: colors.text, fontFamily: theme.fontFamily, fontSize: 12 },
      formatter: (p: unknown) =>
        tooltipHtml(p as MapParams, nameOf, total, colors.fontMono, countryFilter),
    },
    series: [
      {
        type: 'map',
        map: WORLD_MAP_NAME,
        nameProperty: 'iso3',
        projection: MAP_PROJECTION,
        roam: true,
        scaleLimit: { min: 1, max: 20 },
        zoom: view.zoom,
        ...(view.center && { center: view.center }),
        // The frame (a CSS hairline) has the map's aspect ratio, so the map fills it exactly.
        top: 0,
        bottom: 0,
        left: 0,
        right: 0,
        selectedMode: false,
        itemStyle: { areaColor: theme.empty, borderColor: colors.bg, borderWidth: 0.5 },
        label: {
          show: false,
          fontFamily: colors.fontMono,
          fontSize: 10,
          textBorderWidth: 2,
          formatter: (p: unknown) => {
            const d = (p as MapParams).data
            return d && d.count > 0 && !d.addable ? formatCount(d.count) : ''
          },
        },
        labelLayout: { hideOverlap: true },
        // Hover keeps the fill (ECharts: areaColor and color null) and draws a 1 px ink outline.
        emphasis: {
          label: { show: true },
          itemStyle: { areaColor: null, color: null, borderColor: colors.text, borderWidth: 1 },
        },
        data: [...frameItems(colors), ...items],
      },
    ],
  }
}
