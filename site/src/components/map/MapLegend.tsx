import { formatCount } from '../layout/format'
import { rampGradient, useMapRamp } from './ramp'
import { scaleDomain, scaleTicks, type MapScale } from './scale'
import styles from './MapLegend.module.css'

export interface MapLegendProps {
  /** Counts the colour scale spans (`scaleCounts`), as given to the map. */
  counts: Iterable<number>
  scale: MapScale
  /** Samples whose country is unknown; always listed, also when 0. */
  unknown: number
}

/**
 * The map's legend in the landing style (ADR 0014): a horizontal ramp with ticks at nice
 * counts, plus swatches for countries with 0 samples and for samples with unknown country.
 * It uses the same ramp stops as the map canvas.
 */
export function MapLegend({ counts, scale, unknown }: MapLegendProps) {
  const ramp = useMapRamp()
  const ticks = scaleTicks(scaleDomain(counts, scale), scale)
  return (
    <div className={styles.legend} data-testid="map-legend">
      <div>
        <span className={styles.title}>Samples per country ({scale})</span>
        <span className={styles.ramp} style={{ background: rampGradient(ramp) }} />
        <span className={styles.ticks}>
          {ticks.map((t) => (
            <span key={t.count} style={{ left: `${t.at}%` }}>
              {t.label}
            </span>
          ))}
        </span>
      </div>
      <span className={styles.swatch}>
        <i className={styles.zero} />0 samples
      </span>
      <span className={styles.swatch}>
        <i className={styles.unknown} />
        Unknown country: <b>{formatCount(unknown)}</b>
      </span>
    </div>
  )
}
