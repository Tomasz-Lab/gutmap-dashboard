import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { formatCount } from '../../components/layout'
import { useDashboard } from '../../state'
import { useColumnDefs } from '../table/columns'
import { useTableView, visibleColumns, type ColumnDef } from '../table/tableView'
import { exportFileName, saveFile } from './download'
import {
  estimateBytes,
  exportFormatOf,
  exportSort,
  fileColumns,
  formatSize,
  LOCKED_COLUMNS,
  previewLines,
  previewRowCount,
  rememberChoice,
  rememberedChoice,
  resolveColumns,
  rowOrderLabel,
  type ColumnPreset,
  type ExportChoice,
} from './exportConfig'
import styles from './ExportModal.module.css'

export const DOWNLOAD_COMMAND_HINT = 'Available once S3 file locations are added (#35)'

const GROUP_LABELS: Record<string, string> = {
  identity: 'Identity and study',
  geography: 'Geography',
  host: 'Host',
  technical: 'Sequencing',
}

const groupLabel = (group: string) =>
  GROUP_LABELS[group] ?? group.charAt(0).toUpperCase() + group.slice(1)

const locked = new Set(LOCKED_COLUMNS)

export interface ExportModalProps {
  /**
   * Opens the dialog each time it changes (a click counter). A counter, not an `open` flag: the
   * dialog's `close` event can arrive after the next click (e.g. right after a download starts).
   */
  openRequest: number
  /** Called when the dialog closes (Esc, Cancel, ×, or after the save starts). */
  onClose(): void
}

interface RadioProps {
  name: string
  checked: boolean
  disabled?: boolean
  title: string
  hint: string
  onSelect?(): void
}

function Radio({ name, checked, disabled, title, hint, onSelect }: RadioProps) {
  const hintId = useId()
  return (
    <label className={styles.radio} data-disabled={disabled || undefined}>
      <input
        type="radio"
        name={name}
        checked={checked}
        disabled={disabled}
        aria-describedby={hintId}
        onChange={onSelect}
      />
      <span>
        <span className={styles.radioTitle}>{title}</span>
        <span id={hintId} className={styles.radioHint}>
          {hint}
        </span>
      </span>
    </label>
  )
}

interface CustomPickerProps {
  all: ColumnDef[]
  chosen: Set<string>
  onChange(names: string[]): void
}

/** Searchable checkbox list grouped like the table's column picker; locked columns stay ticked. */
function CustomPicker({ all, chosen, onChange }: CustomPickerProps) {
  const [query, setQuery] = useState('')
  const q = query.trim().toLowerCase()
  const shown = q
    ? all.filter((c) => c.label.toLowerCase().includes(q) || c.name.toLowerCase().includes(q))
    : all
  const groups = new Map<string, ColumnDef[]>()
  for (const c of shown) groups.set(c.group, [...(groups.get(c.group) ?? []), c])

  const toggle = (name: string, on: boolean) =>
    onChange(all.filter((c) => (c.name === name ? on : chosen.has(c.name))).map((c) => c.name))

  return (
    <div className={styles.custom}>
      <input
        type="search"
        className={styles.search}
        placeholder="Search columns"
        aria-label="Search columns"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        // Enter in the search box must not download.
        onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
      />
      <div className={styles.customList}>
        {[...groups].map(([group, cols]) => (
          <fieldset key={group} className={styles.customGroup}>
            <legend>{groupLabel(group)}</legend>
            {cols.map((c) => (
              <label key={c.name} className={styles.check}>
                <input
                  type="checkbox"
                  checked={locked.has(c.name) || chosen.has(c.name)}
                  disabled={locked.has(c.name)}
                  onChange={(e) => toggle(c.name, e.target.checked)}
                />
                <span>{c.label}</span>
                {locked.has(c.name) && <span className={styles.lockedTag}>locked</span>}
              </label>
            ))}
          </fieldset>
        ))}
        {shown.length === 0 && <p className={styles.hint}>No column matches “{query}”.</p>}
      </div>
    </div>
  )
}

/**
 * "Download selection" (ADR 0014, section 7): a native modal dialog to pick what to download
 * (sample IDs or metadata, format, columns) next to a manifest of exactly what will be saved.
 * The file is built in the worker (`exportSelection`). The choice is kept for the session.
 */
export default function ExportModal({ openRequest, onClose }: ExportModalProps) {
  const { results, datasetInfo, columns: columnInfo, getRows, exportSelection } = useDashboard()
  const all = useColumnDefs()
  const view = useTableView()
  const tableColumns = useMemo(() => visibleColumns(all, view.visible), [all, view.visible])
  const [choice, setChoiceState] = useState<ExportChoice>(rememberedChoice)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [preview, setPreview] = useState<{ key: string; lines: string[] } | null>(null)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const firstRadio = useRef<HTMLDivElement>(null)
  const titleId = useId()
  const errorId = useId()

  const setChoice = (patch: Partial<ExportChoice>) =>
    setChoiceState((c) => {
      const next = { ...c, ...patch }
      rememberChoice(next)
      return next
    })

  const count = results?.selectedCount ?? 0
  const studies = results?.studyCount ?? 0
  const format = exportFormatOf(choice)
  const metadata = format === 'metadata-csv'
  const chosen = useMemo(
    () => resolveColumns(choice, all, tableColumns),
    [choice, all, tableColumns],
  )
  const written = fileColumns(format, chosen)
  const sort = exportSort(view.sort, tableColumns)
  const fileName = exportFileName(format, count)
  const size = estimateBytes(format, count, written, (n) => columnInfo[n]?.meanBytes ?? 0)
  const writtenKey = written.join(',')
  // What the preview shows; a preview fetched for another choice is not shown.
  const previewKey = `${format}|${writtenKey}|${sort?.column}|${sort?.dir}|${count}`

  // Open the native dialog on each request; focus the checked Content radio.
  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog || openRequest === 0 || dialog.open) return
    dialog.showModal()
    firstRadio.current?.querySelector<HTMLInputElement>('input:checked')?.focus()
  }, [openRequest])

  // The first lines of the file, from the worker, whenever what will be written changes.
  useEffect(() => {
    if (count === 0) return
    let live = true
    const columns = writtenKey.split(',')
    getRows({ offset: 0, limit: previewRowCount(format), columns, sort })
      .then((page) => {
        if (!live || !page) return
        const isCat = (name: string) => columnInfo[name]?.kind === 'cat'
        setPreview({ key: previewKey, lines: previewLines(format, columns, page.rows, isCat) })
      })
      .catch(() => live && setPreview(null))
    return () => {
      live = false
    }
  }, [count, format, writtenKey, previewKey, sort, getRows, columnInfo])

  async function download() {
    if (busy || count === 0) return
    setBusy(true)
    setError(null)
    try {
      const file = await exportSelection({
        format,
        columns: metadata ? written : undefined,
        sort,
      })
      if (!file) throw new Error('the selection changed meanwhile; please try again')
      saveFile(file.buffer, exportFileName(format, file.rowCount), format)
      dialogRef.current?.close()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  // Enter on a radio or checkbox downloads too (Download → Enter repeats the last download).
  const onKeyDown = (e: KeyboardEvent<HTMLFormElement>) => {
    const t = e.target as HTMLElement
    if (e.key === 'Tab') {
      // Keep Tab inside the dialog: the native modal would let it move on to the browser UI.
      const stops = e.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled)')
      const first = stops[0]
      const last = stops[stops.length - 1]
      if (e.shiftKey && t === first) {
        e.preventDefault()
        last?.focus()
      } else if (!e.shiftKey && t === last) {
        e.preventDefault()
        first?.focus()
      }
      return
    }
    if (e.key !== 'Enter' || !(t instanceof HTMLInputElement)) return
    if (t.type === 'radio' || t.type === 'checkbox') {
      e.preventDefault()
      void download()
    }
  }

  const presets: { value: ColumnPreset; label: string }[] = [
    { value: 'table', label: `Table columns (${tableColumns.length})` },
    { value: 'all', label: `All columns (${all.length})` },
    { value: 'custom', label: 'Custom…' },
  ]
  const customSet = new Set(choice.custom ?? tableColumns.map((c) => c.name))

  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      aria-labelledby={titleId}
      onClose={() => {
        setError(null)
        onClose()
      }}
      data-testid="export-modal"
    >
      <form
        className={styles.form}
        onSubmit={(e) => {
          e.preventDefault()
          void download()
        }}
        onKeyDown={onKeyDown}
      >
        <header className={styles.head}>
          <div>
            <p className={styles.label}>Export</p>
            <h2 id={titleId} className={styles.title}>
              Download selection
            </h2>
          </div>
          <button
            type="button"
            className={styles.close}
            aria-label="Close"
            onClick={() => dialogRef.current?.close()}
          >
            ×
          </button>
        </header>

        <div className={styles.body}>
          <div className={styles.what}>
            <fieldset className={styles.step}>
              <legend className={styles.label}>1 Content</legend>
              <div ref={firstRadio}>
                <Radio
                  name="export-content"
                  checked={choice.content === 'ids'}
                  title="Sample IDs"
                  hint="Run accessions only"
                  onSelect={() => setChoice({ content: 'ids' })}
                />
                <Radio
                  name="export-content"
                  checked={choice.content === 'metadata'}
                  title="Metadata table"
                  hint="One row per run, chosen columns"
                  onSelect={() => setChoice({ content: 'metadata' })}
                />
                <Radio
                  name="export-content"
                  checked={false}
                  disabled
                  title="Data files (download command)"
                  hint={DOWNLOAD_COMMAND_HINT}
                />
              </div>
            </fieldset>

            <fieldset className={styles.step}>
              <legend className={styles.label}>2 Format</legend>
              {metadata ? (
                <Radio
                  name="export-format"
                  checked
                  title="CSV"
                  hint="RFC 4180, UTF-8, header row"
                />
              ) : (
                <>
                  <Radio
                    name="export-format"
                    checked={choice.idsFormat === 'txt'}
                    title="TXT"
                    hint="One run accession per line"
                    onSelect={() => setChoice({ idsFormat: 'txt' })}
                  />
                  <Radio
                    name="export-format"
                    checked={choice.idsFormat === 'csv'}
                    title="CSV"
                    hint="A run_accession column with a header row"
                    onSelect={() => setChoice({ idsFormat: 'csv' })}
                  />
                </>
              )}
            </fieldset>

            {metadata && (
              <fieldset className={styles.step}>
                <legend className={styles.label}>3 Columns</legend>
                <div className={styles.segments}>
                  {presets.map((p) => (
                    <label key={p.value} className={styles.segment}>
                      <input
                        type="radio"
                        name="export-columns"
                        checked={choice.preset === p.value}
                        onChange={() =>
                          setChoice(
                            p.value === 'custom' && !choice.custom
                              ? { preset: p.value, custom: tableColumns.map((c) => c.name) }
                              : { preset: p.value },
                          )
                        }
                      />
                      <span>{p.label}</span>
                    </label>
                  ))}
                </div>
                {choice.preset === 'custom' && (
                  <CustomPicker
                    all={all}
                    chosen={customSet}
                    onChange={(names) => setChoice({ custom: names })}
                  />
                )}
                <ul className={styles.chips} aria-label="Columns in the file">
                  {chosen.map((c) => (
                    <li
                      key={c.name}
                      className={locked.has(c.name) ? styles.locked : undefined}
                      title={locked.has(c.name) ? 'Always included' : undefined}
                    >
                      {c.name}
                    </li>
                  ))}
                </ul>
                <p className={styles.hint}>
                  Run accession, study and PMID are always included, to credit the original studies.
                </p>
              </fieldset>
            )}
          </div>

          <div className={styles.manifest}>
            <p className={styles.label}>Manifest</p>
            <dl className={styles.list}>
              <dt>Samples (rows)</dt>
              <dd>{formatCount(count)}</dd>
              <dt>Studies</dt>
              <dd>{formatCount(studies)}</dd>
              <dt>Countries</dt>
              <dd>{formatCount(results?.countryCount ?? 0)}</dd>
              <dt>Columns</dt>
              <dd>{written.length}</dd>
              <dt>Row order</dt>
              <dd>{rowOrderLabel(sort, all)}</dd>
              <dt>File</dt>
              <dd className={styles.file} data-testid="export-file-name">
                {fileName}
              </dd>
              <dt>Size</dt>
              <dd data-testid="export-size" data-bytes={Math.round(size)}>
                {formatSize(size)}
              </dd>
            </dl>
            <p className={styles.label}>Preview</p>
            <pre className={styles.preview} data-testid="export-preview">
              {preview?.key === previewKey ? preview.lines.join('\n') : ''}
            </pre>
            <p className={styles.credit}>
              These samples come from {formatCount(studies)} {studies === 1 ? 'study' : 'studies'}.
              Please cite the original studies (BioProject and PMID are included in the metadata).
            </p>
          </div>
        </div>

        {error && (
          <p id={errorId} role="alert" className={styles.error}>
            Export failed: {error}
          </p>
        )}
        <footer className={styles.foot}>
          <button
            type="button"
            className={styles.secondary}
            onClick={() => dialogRef.current?.close()}
          >
            Cancel
          </button>
          <button
            type="submit"
            className={styles.primary}
            aria-busy={busy || undefined}
            aria-describedby={error ? errorId : undefined}
            disabled={count === 0 || !datasetInfo}
          >
            {busy ? (
              'Preparing…'
            ) : (
              <>
                Download <span className={styles.primaryFile}>{fileName}</span>
              </>
            )}
          </button>
        </footer>
      </form>
    </dialog>
  )
}
