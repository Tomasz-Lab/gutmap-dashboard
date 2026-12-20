// Theme switch (ADR 0014): dark by default, paper on request. The choice lives in
// localStorage['gutmap-theme'] and as `data-theme` on <html>; the inline script in index.html
// applies it before the first paint. Charts and the map subscribe here and re-read the tokens.

export type Theme = 'dark' | 'paper'

export const THEME_STORAGE_KEY = 'gutmap-theme'
export const THEMES: readonly Theme[] = ['dark', 'paper']

const root = () => document.documentElement

/** The theme set on <html>; anything but `paper` is dark. */
export function getTheme(): Theme {
  return root().getAttribute('data-theme') === 'paper' ? 'paper' : 'dark'
}

/** Applies `theme` to <html> and remembers it for this browser. */
export function setTheme(theme: Theme): void {
  root().setAttribute('data-theme', theme)
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme)
  } catch {
    // Storage blocked (private mode, policy): the theme still applies for this page.
  }
}

/** Calls `onChange` whenever `data-theme` on <html> changes; returns the unsubscribe function. */
export function subscribeTheme(onChange: () => void): () => void {
  if (typeof MutationObserver === 'undefined') return () => {}
  const observer = new MutationObserver(onChange)
  observer.observe(root(), { attributes: true, attributeFilter: ['data-theme'] })
  return () => observer.disconnect()
}
