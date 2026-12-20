import type { ReactNode } from 'react'
import { LAT_TICKS, LON_TICKS, MAP_ASPECT } from './frame'
import styles from './MapFrame.module.css'

export interface MapFrameProps {
  /** Show the lat/lon labels; hide them once the view is zoomed or panned (they would lie). */
  ticks?: boolean
  children?: ReactNode
}

/**
 * The map's figure frame (ADR 0014): a hairline box with the map's aspect ratio and lat/lon
 * labels in mono outside it, like the landing atlas. No ECharts here, so the skeleton shown
 * while the map chunk loads has the same size.
 */
export function MapFrame({ ticks = true, children }: MapFrameProps) {
  return (
    <div className={styles.plot}>
      <div className={styles.frame} style={{ aspectRatio: MAP_ASPECT }}>
        {children}
      </div>
      {ticks && (
        <div aria-hidden="true">
          {LON_TICKS.map((t, i) => (
            <span
              key={t.label}
              // Every 60° (incl. 0°) stays on narrow frames; the others would overlap.
              className={i % 2 === 0 ? `${styles.lon} ${styles.minor}` : styles.lon}
              style={{ left: `${t.at}%` }}
            >
              {t.label}
            </span>
          ))}
          {LAT_TICKS.map((t) => (
            <span key={t.label} className={styles.lat} style={{ top: `${t.at}%` }}>
              {t.label}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}
