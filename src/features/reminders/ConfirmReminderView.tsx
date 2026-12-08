import { useCallback, useEffect, useRef, useState } from 'react'
import { Button } from '../../components/Button'
import { Card } from '../../components/Card'
import { InlineAlert } from '../../components/InlineAlert'
import { ErrorState, LoadingState } from '../../components/StateView'
import { useToast } from '../../components/Toast'
import { useI18n } from '../../lib/i18n'
import { formatDateTimeSmart, formatTimeHm } from '../../lib/i18n/format'
import {
  confirmReminderOccurrence,
  getOccurrenceById,
  type ConfirmReminderResult,
  type ReminderOccurrence,
} from './reminders'

export function ConfirmReminderView({
  userId,
  occurrenceId,
  onDone,
}: {
  userId: string
  occurrenceId: string
  onDone: (justConfirmed: boolean) => void
}) {
  const { dict, language } = useI18n()
  const { showToast } = useToast()
  const [occurrence, setOccurrence] = useState<ReminderOccurrence | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [confirmBusy, setConfirmBusy] = useState(false)
  const [confirmError, setConfirmError] = useState('')
  const [result, setResult] = useState<ConfirmReminderResult | null>(null)
  const messagesRef = useRef({
    notFound: dict.confirm.notFound,
    unknown: dict.auth.notices.unknown,
  })
  messagesRef.current = {
    notFound: dict.confirm.notFound,
    unknown: dict.auth.notices.unknown,
  }

  const loadOccurrence = useCallback(async () => {
    setLoading(true)
    setLoadError('')
    try {
      const found = await getOccurrenceById(userId, occurrenceId)
      if (!found || found.cancelled_at) {
        setLoadError(messagesRef.current.notFound)
        setOccurrence(null)
      } else {
        setOccurrence(found)
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : messagesRef.current.unknown)
    } finally {
      setLoading(false)
    }
  }, [userId, occurrenceId])

  useEffect(() => {
    void loadOccurrence()
  }, [loadOccurrence])

  async function handleConfirm() {
    if (!occurrence || confirmBusy) return
    setConfirmBusy(true)
    setConfirmError('')
    try {
      const response = await confirmReminderOccurrence(occurrence.id)
      setResult(response)
      setOccurrence(current =>
        current ? { ...current, confirmed_at: response.confirmedAt } : current,
      )
      if (response.badgeEarned) {
        showToast(dict.tasks.badgeEarnedToast)
      }
    } catch {
      setConfirmError(dict.confirm.confirmFailed)
    } finally {
      setConfirmBusy(false)
    }
  }

  if (loading) return <LoadingState />
  if (loadError || !occurrence) {
    return (
      <div className="stack">
        <h1>{dict.confirm.pageTitle}</h1>
        <ErrorState message={loadError || dict.confirm.notFound} onRetry={loadOccurrence} />
        <Button variant="secondary" fullWidth onClick={() => onDone(false)}>
          {dict.confirm.backToReminders}
        </Button>
      </div>
    )
  }

  const isConfirmed = Boolean(occurrence.confirmed_at)
  const isFuture = new Date(occurrence.scheduled_at).getTime() > Date.now()
  const newlyAwarded = Boolean(result && !result.alreadyConfirmed && result.pointsDelta > 0)

  return (
    <div className="stack">
      <h1>{dict.confirm.pageTitle}</h1>

      {newlyAwarded && (
        <Card tone="success" className="confirm-hero stack-sm">
          <div className="confirm-check-circle" aria-hidden="true">
            ✓
          </div>
          <div className="xp-burst">+{result?.pointsDelta} EXP</div>
          <p style={{ color: 'var(--green-ink)', fontWeight: 600 }}>
            {dict.confirm.newlyConfirmedBanner}
          </p>
        </Card>
      )}

      {result?.alreadyConfirmed && (
        <InlineAlert tone="info">{dict.confirm.alreadyConfirmedNotice}</InlineAlert>
      )}

      <Card className="stack-sm">
        <div className="detail-row confirm-channels">
          <span>{dict.confirm.channelField}</span>
          <div className="row-wrap">{(occurrence.channels ?? [occurrence.channel]).map(name => <span key={name} className="tag tag-blue">{name}</span>)}</div>
        </div>
        {occurrence.content && <div className="detail-row confirm-content">
          <span>{dict.reminders.contentLabel}</span>
          <strong>{occurrence.content}</strong>
        </div>}
        <div className="detail-row">
          <span>{dict.confirm.scheduledField}</span>
          <strong>{formatDateTimeSmart(occurrence.scheduled_at, language, dict)}</strong>
        </div>
        <div className="detail-row">
          <span>{dict.confirm.statusField}</span>
          {isConfirmed && occurrence.confirmed_at ? (
            <span className="tag tag-green">
              ✔ {dict.confirm.confirmedAtLabel(formatTimeHm(occurrence.confirmed_at))}
            </span>
          ) : (
            <span className="tag tag-neutral">{dict.confirm.statusPending}</span>
          )}
        </div>
      </Card>


      {isFuture && !isConfirmed && (
        <InlineAlert tone="warning">{dict.confirm.notDueYet}</InlineAlert>
      )}

      {confirmError && (
        <div className="stack-sm">
          <InlineAlert tone="error">{confirmError}</InlineAlert>
          <Button variant="secondary" fullWidth busy={confirmBusy} onClick={handleConfirm}>
            {dict.app.retry}
          </Button>
        </div>
      )}

      {!isConfirmed ? (
        <Button
          variant="success"
          fullWidth
          busy={confirmBusy}
          disabled={isFuture}
          onClick={handleConfirm}
        >
          {dict.confirm.confirmButton}
        </Button>
      ) : (
        <Button variant="primary" fullWidth onClick={() => onDone(newlyAwarded)}>
          {dict.confirm.backToReminders}
        </Button>
      )}
    </div>
  )
}
