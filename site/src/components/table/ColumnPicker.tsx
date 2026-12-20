import { useEffect, useId, useRef, useState } from 'react'
import { Button } from '../layout'
import styles from './ColumnPicker.module.css'

export interface PickerColumn {
  name: string
  label: string
  group: string
}

export interface ColumnPickerProps {
  columns: PickerColumn[]
  /** Names of the visible columns. */
  visible: Set<string>
  onChange(visible: string[]): void
  onReset(): void
}

const GROUP_LABELS: Record<string, string> = {
  identity: 'Identity and study',
  geography: 'Geography',
  host: 'Host',
  technical: 'Sequencing',
}

function groupLabel(group: string): string {
  return GROUP_LABELS[group] ?? group.charAt(0).toUpperCase() + group.slice(1)
}

/** "Columns" button with a popover of checkboxes, grouped like `columns.json`. */
export function ColumnPicker({ columns, visible, onChange, onReset }: ColumnPickerProps) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const panelId = useId()

  useEffect(() => {
    if (!open) return
    const onPointer = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      // Focus was in the popover, which unmounts: return it to the button.
      if (rootRef.current?.contains(document.activeElement)) buttonRef.current?.focus()
    }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const groups = new Map<string, PickerColumn[]>()
  for (const c of columns) {
    const list = groups.get(c.group)
    if (list) list.push(c)
    else groups.set(c.group, [c])
  }

  const toggle = (name: string, checked: boolean) => {
    const next = columns
      .filter((c) => (c.name === name ? checked : visible.has(c.name)))
      .map((c) => c.name)
    if (next.length > 0) onChange(next)
  }

  return (
    <div className={styles.root} ref={rootRef}>
      <Button
        ref={buttonRef}
        size="sm"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((o) => !o)}
      >
        Columns ({visible.size}/{columns.length})
      </Button>
      {open && (
        <div id={panelId} className={styles.panel} role="group" aria-label="Table columns">
          <div className={styles.toolbar}>
            <button
              type="button"
              className={styles.link}
              onClick={() => onChange(columns.map((c) => c.name))}
            >
              Show all
            </button>
            <button type="button" className={styles.link} onClick={onReset}>
              Reset to default
            </button>
          </div>
          <div className={styles.groups}>
            {[...groups].map(([group, cols]) => (
              <fieldset key={group} className={styles.group}>
                <legend className={styles.legend}>{groupLabel(group)}</legend>
                {cols.map((c) => {
                  const checked = visible.has(c.name)
                  return (
                    <label key={c.name} className={styles.option}>
                      <input
                        type="checkbox"
                        className={styles.checkbox}
                        checked={checked}
                        disabled={checked && visible.size === 1}
                        onChange={(e) => toggle(c.name, e.target.checked)}
                      />
                      <span className={styles.label}>{c.label}</span>
                    </label>
                  )
                })}
              </fieldset>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
