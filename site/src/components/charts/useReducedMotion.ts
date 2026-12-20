import { useEffect, useState } from 'react'

const QUERY = '(prefers-reduced-motion: reduce)'

function matches(): boolean {
  return typeof window !== 'undefined' && (window.matchMedia?.(QUERY).matches ?? false)
}

/** `true` while the user asks the OS for reduced motion (charts then skip animations). */
export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(matches)
  useEffect(() => {
    const media = window.matchMedia?.(QUERY)
    if (!media) return
    const update = () => setReduced(media.matches)
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])
  return reduced
}
