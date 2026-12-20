import styles from './Landing.module.css'

export interface StartExploringButtonProps {
  onClick: () => void
  /** Hover or keyboard focus (the same effect for both): the atlas highlights the samples. */
  onEmphasis?: (on: boolean) => void
}

/** The main call to action (#104): the fill wipes in and the arrow slides on hover and focus. */
export function StartExploringButton({ onClick, onEmphasis }: StartExploringButtonProps) {
  return (
    <button
      type="button"
      className={styles.cta}
      onClick={onClick}
      onPointerEnter={() => onEmphasis?.(true)}
      onPointerLeave={() => onEmphasis?.(false)}
      onFocus={() => onEmphasis?.(true)}
      onBlur={() => onEmphasis?.(false)}
    >
      <span className={styles.ctaFill} aria-hidden="true" />
      <span className={styles.ctaText}>Start exploring</span>
      <svg
        className={styles.ctaArrow}
        viewBox="0 0 24 24"
        width="20"
        height="20"
        aria-hidden="true"
      >
        <path
          d="M4 12h15m-6-6 6 6-6 6"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="square"
        />
      </svg>
    </button>
  )
}
