import { useEffect, useState } from 'react'
import type { ChartTheme, EChartsOption } from '../charts'
import { formatCount } from '../layout/format'
import { WORLD_MAP_NAME } from './geometry'
import { formatShare, type MapDatum } from './mapData'
import { formatScaleLabel, scaleDomain, type MapScale } from './scale'

/** Colours the map needs beyond the chart theme (outline, labels, borders). */
export interface MapColors {
  accent: string
  text: string
  surface: string
  raised: string
  border: string
}

/** Reads the map's extra colours from the design tokens (light or dark). */
export function readMapColors(root: Element = document.documentElement): MapColors {
  const style = getComputedStyle(root)
  const get = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback
  return {
    accent: get('--color-accent', '#3451d1'),
    text: get('--color-text', '#1a1d21'),
    surface: get('--color-surface', '#ffffff'),
    raised: get('--color-surface-raised', '#ffffff'),
    border: get('--color-border', '#e3e6ea'),
  }
}

/** Map colours that follow the OS colour scheme, like `useChartTheme`. */
export function useMapColors(): MapColors {
  const [colors, setColors] = useState(() => readMapColors())
  useEffect(() => {
    const media = window.matchMedia?.('(prefers-color-scheme: dark)')
    if (!media) return
    const update = () => setColors(readMapColors())
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])
  return colors
}

/** Relative luminance (0–1) of a `#rrggbb` colour; 0.5 when it cannot be parsed. */
export function luminance(hex: string): number {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return 0.5
  const n = parseInt(m[1]!, 16)
  const lin = (c: number) => {
    const s = c / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255)
}

/**
 * Sequential palette ordered low → high so that high counts contrast most with the background:
 * on a light theme viridis runs yellow → purple, on a dark theme purple → yellow.
 */
export function mapPalette(theme: ChartTheme): string[] {
  return luminance(theme.empty) > 0.4 ? [...theme.sequential].reverse() : theme.sequential
}

export interface MapView {
  zoom: number
  center?: number[]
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
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

interface MapParams {
  name: string
  data?: MapDatum | null
}

/** Tooltip HTML for one region: country, count, share of the selection. */
export function tooltipHtml(params: MapParams, nameOf: (iso3: string) => string, total: number) {
  const count = params.data?.count ?? 0
  const samples = count === 1 ? 'sample' : 'samples'
  return (
    `<strong>${escapeHtml(nameOf(params.name))}</strong><br/>` +
    `${formatCount(count)} ${samples} · ${formatShare(count, total)} of selection`
  )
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
}: MapOptionInput): EChartsOption {
  const [min, max] = scaleDomain(
    data.map((d) => d.count),
    scale,
  )
  const textStyle = { color: theme.text, fontFamily: theme.fontFamily }
  // Dark-on-light (or light-on-dark) text with a halo stays readable on every fill.
  const labelText = { color: colors.text, textBorderColor: colors.surface, textBorderWidth: 2 }
  return {
    textStyle,
    tooltip: {
      trigger: 'item',
      confine: true,
      backgroundColor: colors.raised,
      borderColor: colors.border,
      textStyle: { color: colors.text, fontFamily: theme.fontFamily, fontSize: 13 },
      formatter: (p: unknown) => tooltipHtml(p as MapParams, nameOf, total),
    },
    visualMap: {
      type: 'continuous',
      seriesIndex: 0,
      min,
      max,
      calculable: false,
      orient: 'vertical',
      left: 0,
      bottom: 0,
      itemWidth: 12,
      itemHeight: 120,
      text: [formatScaleLabel(max, scale), formatScaleLabel(min, scale)],
      textGap: 6,
      textStyle,
      // The hover indicator marks the country's level on the bar without a text label: next
      // to the end labels it would print the max (or min) a second time, and the tooltip
      // already shows the exact count.
      formatter: () => '',
      inRange: { color: mapPalette(theme) },
    },
    series: [
      {
        type: 'map',
        map: WORLD_MAP_NAME,
        nameProperty: 'iso3',
        roam: true,
        scaleLimit: { min: 1, max: 20 },
        zoom: view.zoom,
        ...(view.center && { center: view.center }),
        top: 8,
        bottom: 8,
        left: 8,
        right: 8,
        selectedMode: false,
        itemStyle: { areaColor: theme.empty, borderColor: colors.surface, borderWidth: 0.6 },
        label: {
          show: false,
          ...labelText,
          fontSize: 11,
          fontWeight: 600,
          formatter: (p: unknown) => {
            const count = (p as MapParams).data?.count ?? 0
            return count > 0 ? formatCount(count) : ''
          },
        },
        labelLayout: { hideOverlap: true },
        // Hover keeps the fill (ECharts: areaColor and color null) and darkens the border.
        emphasis: {
          label: { show: true, ...labelText },
          itemStyle: { areaColor: null, color: null, borderColor: colors.text, borderWidth: 1 },
        },
        data,
      },
    ],
  }
}
