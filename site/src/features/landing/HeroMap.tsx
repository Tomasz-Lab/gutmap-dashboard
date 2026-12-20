import { formatCount } from '../../components/layout/format'
import type { FilterState } from '../../engine'
import styles from './Landing.module.css'
import { countryFilters } from './route'
import type { CountrySummary } from './summary'

/** Countries listed by the placeholder until the interactive map lands. */
const TOP_COUNTRIES = 5

export interface HeroMapProps {
  /** `summary.json` → `per_country` (sorted by samples, desc); `null` while loading. */
  countries: CountrySummary[] | null
  /** Called with the filters for a clicked country; the landing opens the dashboard. */
  onSelect: (filters: FilterState) => void
}

/**
 * Placeholder for the interactive hero map (#102): the top countries as buttons, wired the
 * way map clicks will be (each opens the dashboard filtered to that country).
 */
export function HeroMap({ countries, onSelect }: HeroMapProps) {
  return (
    <section className={styles.map} aria-label="Samples by country" data-testid="hero-map">
      {countries && countries.length > 0 && (
        <ul className={styles.countryList}>
          {countries.slice(0, TOP_COUNTRIES).map((c) => (
            <li key={c.iso3}>
              <button
                type="button"
                className={styles.countryButton}
                onClick={() => onSelect(countryFilters(c.iso3))}
              >
                {c.name} <span className={styles.countryCount}>{formatCount(c.samples)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
