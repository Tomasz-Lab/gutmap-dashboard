import { useSyncExternalStore } from 'react'
import { getTheme, setTheme, subscribeTheme, THEMES, type Theme } from '../../styles/theme'
import styles from './ThemeSwitch.module.css'

const LABELS: Record<Theme, string> = { dark: 'Dark', paper: 'Paper' }

/** Dark / Paper segmented control (ADR 0014): a labelled group of `aria-pressed` buttons. */
export function ThemeSwitch() {
  const theme = useSyncExternalStore(subscribeTheme, getTheme, () => 'dark' as const)
  return (
    <div className={styles.switch} role="group" aria-label="Theme" data-testid="theme-switch">
      {THEMES.map((t) => (
        <button
          key={t}
          type="button"
          className={styles.option}
          aria-pressed={theme === t}
          onClick={() => setTheme(t)}
        >
          {LABELS[t]}
        </button>
      ))}
    </div>
  )
}
