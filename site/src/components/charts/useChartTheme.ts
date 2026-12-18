import { useEffect, useState } from 'react'
import { readChartTheme, type ChartTheme } from './theme'

/** Chart theme that updates when the OS colour scheme changes. */
export function useChartTheme(): ChartTheme {
  const [theme, setTheme] = useState(readChartTheme)
  useEffect(() => {
    const media = window.matchMedia?.('(prefers-color-scheme: dark)')
    if (!media) return
    const update = () => setTheme(readChartTheme())
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])
  return theme
}
