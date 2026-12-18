import type { ComponentPropsWithRef } from 'react'
import styles from './Button.module.css'

export interface ButtonProps extends ComponentPropsWithRef<'button'> {
  /** Visual style. `primary` for the main action in a group, `secondary` otherwise. */
  variant?: 'primary' | 'secondary' | 'ghost'
  size?: 'sm' | 'md'
}

/** Shared button with the dashboard's look. Defaults to `type="button"`. */
export function Button({
  variant = 'secondary',
  size = 'md',
  className,
  type = 'button',
  ...rest
}: ButtonProps) {
  const classes = [styles.button, styles[variant], styles[size], className]
    .filter(Boolean)
    .join(' ')
  return <button type={type} className={classes} {...rest} />
}
