import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { PLOT_HISTOGRAMS } from './components/plots/adapters'
import type { EvaluateOptions } from './engine'
import { DashboardProvider } from './state'

/** Histogram bins for the plots; a module constant, so the provider sees a stable object. */
const EVALUATE_OPTIONS: EvaluateOptions = { histograms: PLOT_HISTOGRAMS }

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <DashboardProvider evaluateOptions={EVALUATE_OPTIONS}>
      <App />
    </DashboardProvider>
  </StrictMode>,
)
