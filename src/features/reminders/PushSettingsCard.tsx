import { useEffect, useState } from 'react'
import { Button } from '../../components/Button'
import { Card } from '../../components/Card'
import { InlineAlert } from '../../components/InlineAlert'
import { useToast } from '../../components/Toast'
import { useI18n } from '../../lib/i18n'
import {
  disableDevicePush,
  enableDevicePush,
  inspectDevicePushStatus,
  isIosWithoutStandalone,
  type PushUiStatus,
} from './pushNotifications'

export function PushSettingsCard() {
  const { dict, language } = useI18n()
  const { showToast } = useToast()
  const [status, setStatus] = useState<PushUiStatus>('loading')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const showIosHint = isIosWithoutStandalone()

  useEffect(() => {
    let active = true
    inspectDevicePushStatus()
      .then(result => {
        if (active) setStatus(result)
      })
      .catch(() => {
        if (active) setStatus('disabled')
      })
    return () => {
      active = false
    }
  }, [])

  async function handleToggle() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      if (status === 'enabled') {
        const next = await disableDevicePush()
        setStatus(next)
        showToast(dict.reminders.pushDisabledToast)
      } else {
        const next = await enableDevicePush(language)
        setStatus(next)
        if (next === 'enabled') {
          showToast(dict.reminders.pushEnabledToast)
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : dict.auth.notices.unknown)
    } finally {
      setBusy(false)
    }
  }

  const isEnabled = status === 'enabled'

  return (
    <Card className="stack">
      <div className="push-status-row">
        <div className={`status-icon-box ${isEnabled ? 'is-ok' : ''}`} aria-hidden="true">
          {isEnabled ? '🔔' : '🔕'}
        </div>
        <div className="rule-meta">
          <h2>{dict.reminders.pushSectionTitle}</h2>
          <p>
            {status === 'loading'
              ? dict.app.loading
              : isEnabled
                ? dict.reminders.pushEnabled
                : dict.reminders.pushDisabled}
          </p>
        </div>
      </div>

      {showIosHint && <InlineAlert tone="info">{dict.app.InstallHintIos}</InlineAlert>}
      {status === 'unsupported' && (
        <InlineAlert tone="warning">{dict.reminders.pushUnsupported}</InlineAlert>
      )}
      {status === 'missing_key' && (
        <InlineAlert tone="warning">{dict.reminders.pushMissingKey}</InlineAlert>
      )}
      {status === 'denied' && <InlineAlert tone="warning">{dict.reminders.pushDenied}</InlineAlert>}
      {error && <InlineAlert tone="error">{error}</InlineAlert>}

      {(status === 'enabled' || status === 'disabled') && (
        <Button
          variant={isEnabled ? 'secondary' : 'primary'}
          fullWidth
          busy={busy}
          onClick={handleToggle}
        >
          {isEnabled ? dict.reminders.disablePush : dict.reminders.enablePush}
        </Button>
      )}
    </Card>
  )
}
