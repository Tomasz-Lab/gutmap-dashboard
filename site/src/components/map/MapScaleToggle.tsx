import type { MapScale } from './scale'
import styles from './MapScaleToggle.module.css'

export interface MapScaleToggleProps {
  scale: MapScale
  onScaleChange: (scale: MapScale) => void
}

const OPTIONS: { value: MapScale; label: string }[] = [
  { value: 'log', label: 'Log' },
  { value: 'linear', label: 'Linear' },
]

/** Small segmented control that switches the map colour scale between log and linear. */
export function MapScaleToggle({ scale, onScaleChange }: MapScaleToggleProps) {
  return (
    <div className={styles.group} role="group" aria-label="Colour scale">
      {OPTIONS.map((option) => (
        <button
          key={option.value}
          type="button"
          className={styles.option}
          aria-pressed={scale === option.value}
          onClick={() => scale !== option.value && onScaleChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}
