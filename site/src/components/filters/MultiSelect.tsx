import { useId, useMemo, useRef, useState } from 'react'
import type { FocusEvent, KeyboardEvent } from 'react'
import { formatCount } from '../layout/format'
import {
  UNKNOWN,
  groupState,
  matchesQuery,
  normalizeSearch,
  toggleGroup,
  toggleValue,
  unknownLast,
  type GroupState,
} from './options'
import styles from './MultiSelect.module.css'

export interface MultiSelectGroup {
  id: string
  label: string
}

/** A link shown next to an option (e.g. the study's ENA record or its publication). */
export interface MultiSelectLink {
  /** Visible text, e.g. "ENA". */
  label: string
  href: string
  /** Accessible name, e.g. "ENA record for PRJEB1"; defaults to `label`. */
  ariaLabel?: string
}

export interface MultiSelectOption {
  value: string
  /** Display text; defaults to `value`. */
  label?: string
  /** `id` of the group the option belongs to (see `groups`). */
  group?: string
  /** Samples this option would give under the other active filters. */
  count: number
  /** Optional source link shown as "↗" next to the option (kept for single links). */
  href?: string
  /** Links shown next to the option, after `href`. Clicking one does not toggle the option. */
  links?: readonly MultiSelectLink[]
}

export interface MultiSelectProps {
  label: string
  /** Groups in display order. Options without a (known) group are listed after them. */
  groups?: readonly MultiSelectGroup[]
  options: readonly MultiSelectOption[]
  /** Selected option values; `[]` means no filter. */
  selected: readonly string[]
  onChange: (values: string[]) => void
  placeholder?: string
}

interface Section {
  group: MultiSelectGroup | null
  /** Normalised group label for search. */
  key: string
  options: { option: MultiSelectOption; key: string }[]
  values: string[]
}

type Item =
  | { kind: 'group'; section: Section; options: MultiSelectOption[] }
  | { kind: 'option'; option: MultiSelectOption }

const text = (option: MultiSelectOption) => option.label ?? option.value

/** Builds the group sections once per options/groups change (search keys pre-normalised). */
function buildSections(
  groups: readonly MultiSelectGroup[] | undefined,
  options: readonly MultiSelectOption[],
): Section[] {
  const byGroup = new Map<string, Section>()
  const sections: Section[] = []
  for (const group of groups ?? []) {
    const section: Section = { group, key: normalizeSearch(group.label), options: [], values: [] }
    byGroup.set(group.id, section)
    sections.push(section)
  }
  const rest: Section = { group: null, key: '', options: [], values: [] }
  for (const option of options) {
    const section = (option.group !== undefined && byGroup.get(option.group)) || rest
    section.options.push({ option, key: normalizeSearch(`${text(option)} ${option.value}`) })
  }
  sections.push(rest)
  for (const section of sections) {
    section.options = unknownLast(section.options.map((o) => ({ ...o, value: o.option.value })))
    section.values = section.options.map((o) => o.option.value)
  }
  return sections.filter((s) => s.options.length > 0)
}

/**
 * Searchable, grouped multi-select (ARIA combobox + multi-select listbox). Selecting a group
 * header selects all its options (tri-state); selected values are removable chips, and a
 * fully selected group shows as one chip.
 */
export function MultiSelect({
  label,
  groups,
  options,
  selected,
  onChange,
  placeholder = 'Search\u2026',
}: MultiSelectProps) {
  const id = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)

  const sections = useMemo(() => buildSections(groups, options), [groups, options])
  const selectedSet = useMemo(() => new Set(selected), [selected])
  const optionByValue = useMemo(() => new Map(options.map((o) => [o.value, o])), [options])

  const items = useMemo(() => {
    const q = normalizeSearch(query)
    const out: Item[] = []
    for (const section of sections) {
      const groupHit = section.group !== null && matchesQuery(section.key, q)
      const visible = section.options
        .filter((o) => groupHit || matchesQuery(o.key, q))
        .map((o) => o.option)
      if (visible.length === 0) continue
      if (section.group) out.push({ kind: 'group', section, options: visible })
      for (const option of visible) out.push({ kind: 'option', option })
    }
    return out
  }, [sections, query])

  const chips = useMemo(() => {
    const out: { key: string; label: string; values: string[] }[] = []
    const covered = new Set<string>()
    for (const section of sections) {
      if (!section.group || section.values.length < 2) continue
      if (groupState(section.values, selectedSet) !== 'all') continue
      out.push({
        key: `g:${section.group.id}`,
        label: `${section.group.label} (all)`,
        values: section.values,
      })
      for (const v of section.values) covered.add(v)
    }
    for (const v of selected) {
      if (covered.has(v)) continue
      const option = optionByValue.get(v)
      out.push({ key: `v:${v}`, label: option ? text(option) : v, values: [v] })
    }
    return out
  }, [sections, selected, selectedSet, optionByValue])

  const activeIndex = Math.min(active, items.length - 1)
  const optionId = (i: number) => `${id}-item-${i}`

  function moveActive(next: number) {
    const i = Math.max(0, Math.min(items.length - 1, next))
    setActive(i)
    const el = document.getElementById(optionId(i))
    el?.scrollIntoView?.({ block: 'nearest' })
  }

  function toggleItem(item: Item) {
    if (item.kind === 'group') onChange(toggleGroup(selected, item.section.values))
    else onChange(toggleValue(selected, item.option.value))
  }

  function removeValues(values: readonly string[]) {
    const drop = new Set(values)
    onChange(selected.filter((v) => !drop.has(v)))
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault()
        if (!open) setOpen(true)
        else moveActive(activeIndex + 1)
        break
      case 'ArrowUp':
        event.preventDefault()
        if (!open) setOpen(true)
        else moveActive(activeIndex - 1)
        break
      case 'Enter': {
        const item = items[activeIndex]
        if (open && item) {
          event.preventDefault()
          toggleItem(item)
        }
        break
      }
      case 'Escape':
        if (open) {
          event.preventDefault()
          setOpen(false)
        } else if (query) setQuery('')
        break
      case 'Backspace':
        if (query === '' && chips.length > 0) removeValues(chips[chips.length - 1]!.values)
        break
      case 'Tab':
        setOpen(false)
        break
    }
  }

  function onBlur(event: FocusEvent<HTMLDivElement>) {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false)
  }

  const listId = `${id}-listbox`
  const labelId = `${id}-label`
  const expanded = open

  return (
    <div className={styles.multi} onBlur={onBlur}>
      <label id={labelId} htmlFor={`${id}-input`} className={styles.title}>
        {label}
      </label>
      <div className={styles.control} onClick={() => inputRef.current?.focus()}>
        {chips.length > 0 && (
          <ul className={styles.chips} aria-label={`Selected ${label}`}>
            {chips.map((chip) => (
              <li key={chip.key} className={styles.chip}>
                <span className={styles.chipText}>{chip.label}</span>
                <button
                  type="button"
                  className={styles.chipRemove}
                  aria-label={`Remove ${chip.label}`}
                  onClick={(event) => {
                    event.stopPropagation()
                    removeValues(chip.values)
                  }}
                >
                  {'\u00d7'}
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className={styles.inputRow}>
          <input
            ref={inputRef}
            id={`${id}-input`}
            type="text"
            role="combobox"
            className={styles.input}
            autoComplete="off"
            spellCheck={false}
            placeholder={placeholder}
            aria-expanded={expanded}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={expanded && activeIndex >= 0 ? optionId(activeIndex) : undefined}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setActive(0)
              setOpen(true)
            }}
            onClick={() => setOpen(true)}
            onKeyDown={onKeyDown}
          />
          {selected.length > 0 && (
            <button
              type="button"
              className={styles.clear}
              aria-label={`Clear ${label}`}
              onClick={(event) => {
                event.stopPropagation()
                onChange([])
              }}
            >
              Clear
            </button>
          )}
        </div>
      </div>
      {expanded && (
        <ul
          ref={listRef}
          id={listId}
          role="listbox"
          aria-multiselectable="true"
          aria-labelledby={labelId}
          className={styles.listbox}
          // Keep focus in the input while clicking options.
          onMouseDown={(event) => event.preventDefault()}
        >
          {items.length === 0 && (
            <li role="presentation" className={styles.empty}>
              No matches
            </li>
          )}
          {items.map((item, i) => {
            const isActive = i === activeIndex
            if (item.kind === 'group') {
              const state: GroupState = groupState(item.section.values, selectedSet)
              const total = item.section.options.reduce((n, o) => n + o.option.count, 0)
              return (
                <li
                  key={`g:${item.section.group!.id}`}
                  id={optionId(i)}
                  role="option"
                  aria-selected={state === 'all'}
                  aria-checked={state === 'all' ? true : state === 'some' ? 'mixed' : false}
                  className={`${styles.item} ${styles.groupItem}`}
                  data-active={isActive || undefined}
                  onClick={() => toggleItem(item)}
                  onMouseMove={() => !isActive && setActive(i)}
                >
                  <Check state={state} />
                  <span className={styles.itemLabel}>{item.section.group!.label}</span>
                  <span className={styles.count}>{formatCount(total)}</span>
                </li>
              )
            }
            const { option } = item
            const isSelected = selectedSet.has(option.value)
            const classes = [
              styles.item,
              option.group !== undefined && groups ? styles.nested : '',
              option.value === UNKNOWN ? styles.unknown : '',
              option.count === 0 ? styles.zero : '',
            ]
              .filter(Boolean)
              .join(' ')
            return (
              <li
                key={`o:${option.value}`}
                id={optionId(i)}
                role="option"
                aria-selected={isSelected}
                className={classes}
                data-active={isActive || undefined}
                onClick={() => toggleItem(item)}
                onMouseMove={() => !isActive && setActive(i)}
              >
                <Check state={isSelected ? 'all' : 'none'} />
                <span className={styles.itemLabel}>{text(option)}</span>
                {option.href && (
                  <a
                    href={option.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    tabIndex={-1}
                    className={styles.link}
                    aria-label={`Open source for ${text(option)}`}
                    title="Open source"
                    onClick={(event) => event.stopPropagation()}
                  >
                    {'\u2197'}
                  </a>
                )}
                {option.links?.map((link) => (
                  <a
                    key={link.href}
                    href={link.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    tabIndex={-1}
                    className={styles.link}
                    aria-label={link.ariaLabel}
                    title={link.ariaLabel ?? link.label}
                    onClick={(event) => event.stopPropagation()}
                  >
                    {link.label}
                  </a>
                ))}
                <span className={styles.count}>{formatCount(option.count)}</span>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

function Check({ state }: { state: GroupState }) {
  return <span className={styles.check} data-state={state} aria-hidden="true" />
}
