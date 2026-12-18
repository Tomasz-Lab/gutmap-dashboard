import styles from './Header.module.css'

export const REPO_URL = 'https://github.com/Tomasz-Lab/gutmap-dashboard'
export const DOCS_URL = `${REPO_URL}/tree/main/docs`

export interface HeaderProps {
  /** App version shown as a badge, e.g. `__APP_VERSION__`. */
  version: string
  repoUrl?: string
  docsUrl?: string
}

/** Page banner: title, tagline, version and project links. */
export function Header({ version, repoUrl = REPO_URL, docsUrl = DOCS_URL }: HeaderProps) {
  return (
    <header className={styles.header} data-testid="app-header">
      <div className={styles.brand}>
        <span className={styles.logo} aria-hidden="true" />
        <div className={styles.titles}>
          <h1 className={styles.title}>gutMAP dashboard</h1>
          <p className={styles.tagline}>Browse, filter and export human gut metagenome samples.</p>
        </div>
      </div>
      <nav className={styles.nav} aria-label="Project links">
        <span className={styles.version} data-testid="app-version">
          v{version}
        </span>
        <a className={styles.link} href={docsUrl}>
          Docs
        </a>
        <a className={styles.link} href={repoUrl}>
          GitHub
        </a>
      </nav>
    </header>
  )
}
