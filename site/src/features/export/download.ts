// File names and browser download for the export bar (#32).
import type { ExportFormat } from '../../worker/rows'

const EXTENSION: Record<ExportFormat, string> = {
  'ids-txt': 'txt',
  'ids-csv': 'csv',
  'metadata-csv': 'csv',
}

const MIME: Record<ExportFormat, string> = {
  'ids-txt': 'text/plain;charset=utf-8',
  'ids-csv': 'text/csv;charset=utf-8',
  'metadata-csv': 'text/csv;charset=utf-8',
}

/** Local calendar date as `YYYY-MM-DD`. */
export function isoDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/**
 * `gutmap_samples_<count>_<YYYY-MM-DD>.txt|csv` for sample IDs,
 * `gutmap_metadata_<count>_<YYYY-MM-DD>.csv` for metadata.
 */
export function exportFileName(format: ExportFormat, count: number, date = new Date()): string {
  const kind = format === 'metadata-csv' ? 'metadata' : 'samples'
  return `gutmap_${kind}_${count}_${isoDate(date)}.${EXTENSION[format]}`
}

/** Save `buffer` as a file through a temporary object URL. */
export function saveFile(buffer: ArrayBuffer, fileName: string, format: ExportFormat) {
  const url = URL.createObjectURL(new Blob([buffer], { type: MIME[format] }))
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  a.style.display = 'none'
  document.body.append(a)
  a.click()
  a.remove()
  // Some browsers start the download asynchronously; revoke once it had time to begin.
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
