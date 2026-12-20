import styles from './Landing.module.css'

/** The gutMAP wordmark (plain text for now; the animated version comes with #100). */
export function Wordmark() {
  return (
    <h1 className={styles.wordmark}>
      gut<span className={styles.wordmarkAccent}>MAP</span>
    </h1>
  )
}
