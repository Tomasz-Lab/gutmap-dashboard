import { useContext } from 'react'
import { DashboardContext, type DashboardValue } from './context'

/** Dashboard state and actions. Must be used inside `<DashboardProvider>`. */
export function useDashboard(): DashboardValue {
  const value = useContext(DashboardContext)
  if (!value) throw new Error('useDashboard must be used inside <DashboardProvider>')
  return value
}
