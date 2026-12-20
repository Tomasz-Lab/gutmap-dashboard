import { Button } from '../layout'
import type { LoadProgress } from '../../worker/loader'
import { describeProgress } from './progress'
import styles from './DataStatus.module.css'

export interface DataStatusProps {
  status: 'loading' | 'ready' | 'error'
  progress: LoadProgress | null
  error: string | null
  onRetry: () => void
}

/** Loading bar while the data load, an alert with Retry when loading failed; nothing when ready. */
export function DataStatus({ status, progress, error, onRetry }: DataStatusProps) {
  if (status === 'ready') return null
  if (status === 'error') {
    return (
      <div className={`${styles.status} ${styles.error}`} role="alert" data-testid="data-error">
        <div className={styles.text}>
          <p className={styles.title}>The data could not be loaded</p>
          <p className={styles.detail}>{error ?? 'Unknown error'}</p>
        </div>
        <Button variant="primary" size="sm" onClick={onRetry}>
          Retry
        </Button>
      </div>
    )
  }
  const downloading = progress?.stage === 'samples' && progress.total != null
  return (
    <div className={`${styles.status} ${styles.loading}`} role="status" data-testid="data-loading">
      <div className={styles.text}>
        <p className={styles.title}>Loading sample metadata</p>
        <p className={styles.detail}>{describeProgress(progress)}</p>
      </div>
      <progress
        className={styles.bar}
        aria-label="Data loading progress"
        {...(downloading ? { value: progress.loaded, max: progress.total ?? undefined } : {})}
      />
    </div>
  )
}
