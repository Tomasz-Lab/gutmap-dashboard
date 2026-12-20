import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { Root } from './Root.tsx'
import { preloadInitialView } from './viewChunks'
import { normaliseInitialUrl } from './features/landing/route'

normaliseInitialUrl()

// The first render waits for the current view's chunk (see `viewChunks.ts`), so the view paints as
// soon as it has loaded instead of after an empty Suspense fallback.
void preloadInitialView().then(() =>
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <Root />
    </StrictMode>,
  ),
)
