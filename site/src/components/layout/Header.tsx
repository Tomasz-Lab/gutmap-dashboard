import { ThemeSwitch } from './ThemeSwitch'
import styles from './Header.module.css'

export const REPO_URL = 'https://github.com/Tomasz-Lab/gutmap-dashboard'
export const DOCS_URL = `${REPO_URL}/tree/main/docs`

export interface HeaderProps {
  /** App version, e.g. `__APP_VERSION__`. */
  version: string
  /** Where the data come from (`manifest.source`); not shown until known. */
  source?: 'synthetic' | 'real'
  repoUrl?: string
  docsUrl?: string
}

const SOURCE_LABELS = { synthetic: 'Synthetic data', real: 'gutMAP data' } as const

/**
 * Page banner as on the landing (ADR 0014): the gutMAP wordmark with a mono "dashboard" label
 * (accessible name "gutMAP dashboard"), then the data source and version, the theme switch and
 * the project links.
 */
export function Header({ version, source, repoUrl = REPO_URL, docsUrl = DOCS_URL }: HeaderProps) {
  return (
    <header className={styles.header} data-testid="app-header">
      <h1 className={styles.title}>
        <span className={styles.wordmark}>
          <span className={styles.gut}>gut</span>
          <span className={styles.map}>MAP</span>
        </span>{' '}
        <span className={styles.label}>dashboard</span>
      </h1>
      <div className={styles.end}>
        <p className={styles.meta}>
          {source && <span className={styles.label}>{SOURCE_LABELS[source]} · </span>}
          <span className={styles.version} data-testid="app-version">
            v{version}
          </span>
        </p>
        <ThemeSwitch />
        <nav className={styles.nav} aria-label="Project links">
          <a className={styles.link} href={docsUrl}>
            Docs
          </a>
          <a className={styles.link} href={repoUrl}>
            GitHub
          </a>
        </nav>
      </div>
    </header>
  )
}
