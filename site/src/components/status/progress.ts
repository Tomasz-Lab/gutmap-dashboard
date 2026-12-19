import type { LoadProgress } from '../../worker/loader'

const megabytes = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
})

function mb(bytes: number): string {
  return megabytes.format(bytes / 1_000_000)
}

/** Human-readable text for one load progress report. */
export function describeProgress(progress: LoadProgress | null): string {
  switch (progress?.stage) {
    case undefined:
    case 'manifest':
      return 'Reading the data manifest…'
    case 'samples':
      return progress.total
        ? `Downloading samples: ${mb(progress.loaded)} of ${mb(progress.total)} MB`
        : `Downloading samples: ${mb(progress.loaded)} MB`
    case 'lookups':
      return 'Loading lookups…'
    case 'parse':
      return 'Preparing the data…'
  }
}
