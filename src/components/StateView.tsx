import { Button } from './Button'
import { Card } from './Card'
import { InlineAlert } from './InlineAlert'
import { useI18n } from '../lib/i18n'

export function LoadingState({ message }: { message?: string }) {
  const { dict } = useI18n()
  return (
    <Card className="state-card">
      <p role="status">{message ?? dict.app.loading}</p>
    </Card>
  )
}

export function EmptyState({ icon = '🌱', message }: { icon?: string; message: string }) {
  return (
    <Card className="state-card">
      <div className="state-icon" aria-hidden="true">
        {icon}
      </div>
      <p>{message}</p>
    </Card>
  )
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const { dict } = useI18n()
  return (
    <Card className="stack">
      <InlineAlert tone="error">{message}</InlineAlert>
      {onRetry && (
        <Button variant="secondary" onClick={onRetry}>
          {dict.app.retry}
        </Button>
      )}
    </Card>
  )
}
