import { useEffect, useState } from 'react'
import { subscribeTheme } from '../../styles/theme'
import { readChartTheme, type ChartTheme } from './theme'

/** Chart theme that updates when the theme (`data-theme` on <html>) changes. */
export function useChartTheme(): ChartTheme {
  const [theme, setTheme] = useState(readChartTheme)
  useEffect(() => {
    return subscribeTheme(() => setTheme(readChartTheme()))
  }, [])
  return theme
}
