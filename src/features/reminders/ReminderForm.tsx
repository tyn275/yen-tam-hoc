import { useState, type FormEvent } from 'react'
import { Button } from '../../components/Button'
import { Card } from '../../components/Card'
import { InlineAlert } from '../../components/InlineAlert'
import { useI18n } from '../../lib/i18n'
import { formatWeekdayShort } from '../../lib/i18n/format'
import {
  listReminderRules,
  createReminderRules,
  updateReminderRule,
  type Channel,
  type ReminderRule,
  type RepeatMode,
} from './reminders'

const ISO_WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const

export function ReminderForm({
  userId,
  initialRule,
  onSaved,
  onCancel,
}: {
  userId: string
  initialRule: ReminderRule | null
  onSaved: (savedRules: ReminderRule[]) => void
  onCancel: () => void
}) {
  const { dict } = useI18n()
  const isEditing = Boolean(initialRule)
  const [channel, setChannel] = useState<Channel>(initialRule?.channel ?? 'Teams')
  const [mode, setMode] = useState<RepeatMode>(initialRule?.repeat_mode ?? 'daily')
  const [weekdays, setWeekdays] = useState<number[]>(initialRule?.weekdays ?? [])
  const [times, setTimes] = useState<string[]>(
    initialRule ? [initialRule.remind_at.slice(0, 5)] : ['20:00'],
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  function toggleWeekday(day: number) {
    setError('')
    setWeekdays(current =>
      current.includes(day) ? current.filter(item => item !== day) : [...current, day],
    )
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (busy) return

    const cleanedTimes = times.map(item => item.trim()).filter(Boolean)
    if (!cleanedTimes.length) {
      setError(dict.reminders.validationPickTime)
      return
    }
    if (new Set(cleanedTimes).size !== cleanedTimes.length) {
      setError(dict.reminders.validationUniqueTimes)
      return
    }
    if (mode === 'weekly' && !weekdays.length) {
      setError(dict.reminders.validationPickDay)
      return
    }

    setBusy(true)
    setError('')
    try {
      const existing = await listReminderRules(userId)
      const selectedDays = [...weekdays].sort().join(',')
      if (existing.some(rule => rule.id !== initialRule?.id && rule.enabled && rule.channel === channel
        && rule.repeat_mode === mode && cleanedTimes.includes(rule.remind_at.slice(0,5))
        && (mode === 'daily' || [...rule.weekdays].sort().join(',') === selectedDays))) {
        setError(dict.reminders.duplicateRule)
        return
      }
      if (initialRule) {
        const updated = await updateReminderRule(
          initialRule.id,
          channel,
          mode,
          weekdays,
          cleanedTimes[0],
        )
        onSaved([updated])
      } else {
        const created = await createReminderRules(channel, mode, weekdays, cleanedTimes)
        onSaved(created)
      }
    } catch (err) {
      setError(err && typeof err === 'object' && 'code' in err && err.code === '23505'
        ? dict.reminders.duplicateRule : dict.reminders.saveFailed)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="stack" onSubmit={handleSubmit}>
      <h1>{isEditing ? dict.reminders.editTitle : dict.reminders.createTitle}</h1>

      <Card className="stack">
        <fieldset className="field-group">
          <legend className="field-legend">{dict.reminders.channelLabel}</legend>
          <div className="row-wrap">
            {(['Teams', 'Slack'] as const).map(item => (
              <Button
                key={item}
                variant="chip"
                active={channel === item}
                onClick={() => {
                  setChannel(item)
                  setError('')
                }}
              >
                {item}
              </Button>
            ))}
          </div>
        </fieldset>

        <fieldset className="field-group">
          <legend className="field-legend">{dict.reminders.timeLabel}</legend>
          <div className="stack-sm">
            {times.map((time, index) => (
              <div className="time-row" key={index}>
                <input
                  required
                  type="time"
                  value={time}
                  aria-label={`${dict.reminders.timeSingleLabel} ${index + 1}`}
                  onChange={event => {
                    setError('')
                    setTimes(current =>
                      current.map((value, idx) => (idx === index ? event.target.value : value)),
                    )
                  }}
                />
                {!isEditing && index > 0 && (
                  <button
                    type="button"
                    className="icon-circle-btn"
                    aria-label={dict.reminders.removeTime}
                    onClick={() => setTimes(current => current.filter((_, idx) => idx !== index))}
                  >
                    ✕
                  </button>
                )}
              </div>
            ))}
          </div>

          {!isEditing && times.length < 3 && (
            <div>
              <Button
                variant="chip"
                onClick={() => {
                  setError('')
                  setTimes(current => [...current, '12:00'])
                }}
              >
                {dict.reminders.addTime}
              </Button>
            </div>
          )}
        </fieldset>

        <fieldset className="field-group">
          <legend className="field-legend">{dict.reminders.repeatLabel}</legend>
          <div className="row-wrap">
            <Button
              variant="chip"
              active={mode === 'daily'}
              onClick={() => {
                setMode('daily')
                setError('')
              }}
            >
              {dict.reminders.daily}
            </Button>
            <Button
              variant="chip"
              active={mode === 'weekly'}
              onClick={() => {
                setMode('weekly')
                setError('')
              }}
            >
              {dict.reminders.weekly}
            </Button>
          </div>
        </fieldset>

        {mode === 'weekly' && (
          <fieldset className="field-group">
            <legend className="field-legend">{dict.reminders.weekdaysLabel}</legend>
            <div className="row-wrap">
              {ISO_WEEKDAYS.map(day => (
                <Button
                  key={day}
                  variant="chip"
                  active={weekdays.includes(day)}
                  onClick={() => toggleWeekday(day)}
                >
                  {formatWeekdayShort(day, dict)}
                </Button>
              ))}
            </div>
          </fieldset>
        )}
      </Card>

      {error && <InlineAlert tone="error">{error}</InlineAlert>}

      <Button type="submit" variant="primary" fullWidth busy={busy}>
        {dict.reminders.saveRule}
      </Button>
      <Button variant="link" fullWidth disabled={busy} onClick={onCancel}>
        {dict.app.cancel}
      </Button>
    </form>
  )
}
