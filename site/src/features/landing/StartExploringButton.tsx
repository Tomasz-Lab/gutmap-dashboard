import { Button } from '../../components/layout/Button'

/** The main call to action: opens the unfiltered dashboard (hover effect comes with #104). */
export function StartExploringButton({ onClick }: { onClick: () => void }) {
  return (
    <Button variant="primary" onClick={onClick}>
      Start exploring
    </Button>
  )
}
