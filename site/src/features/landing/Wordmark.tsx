import styles from './Landing.module.css'

/** The gutMAP wordmark, revealed by a left-to-right wipe (CSS; instant with reduced motion). */
export function Wordmark() {
  return (
    <h1 className={styles.wordmark}>
      <span className={styles.wordGut}>gut</span>
      <span className={styles.wordMap}>MAP</span>
    </h1>
  )
}
