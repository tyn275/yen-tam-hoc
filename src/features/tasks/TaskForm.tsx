import { useEffect, useState, type FormEvent } from 'react'
import { Button } from '../../components/Button'
import { Card } from '../../components/Card'
import { InlineAlert } from '../../components/InlineAlert'
import { useI18n } from '../../lib/i18n'
import {
  fromVietnamDateTimeLocalValue,
  toVietnamDateTimeLocalValue,
  toVietnamParts,
} from '../../lib/i18n/format'
import { inspectDevicePushStatus } from '../reminders/pushNotifications'
import { createTask, updateTask, type TaskItem } from './tasks'

function defaultTonightVietnamLocal() {
  const p = toVietnamParts(new Date())
  const month = String(p.month).padStart(2, '0')
  const day = String(p.day).padStart(2, '0')
  return `${p.year}-${month}-${day}T23:59`
}

export function TaskForm({
  initialTask,
  onSaved,
  onCancel,
}: {
  initialTask: TaskItem | null
  onSaved: (task: TaskItem) => void
  onCancel: () => void
}) {
  const { dict } = useI18n()
  const isEditing = Boolean(initialTask)
  const [title, setTitle] = useState(initialTask?.title ?? '')
  const [dueLocal, setDueLocal] = useState(
    initialTask ? toVietnamDateTimeLocalValue(initialTask.due_at) : defaultTonightVietnamLocal(),
  )
  const [subjectName, setSubjectName] = useState(initialTask?.subject_name ?? '')
  const [note, setNote] = useState(initialTask?.note ?? '')
  const [pushEnabled,setPushEnabled] = useState<boolean | null>(null)
  useEffect(() => {
    let active=true
    inspectDevicePushStatus().then(status => {if (active) setPushEnabled(status === 'enabled')})
      .catch(() => {if (active) setPushEnabled(false)})
    return () => {active=false}
  }, [])
  const [important, setImportant] = useState(initialTask?.important ?? false)
  const [minutes, setMinutes] = useState<number | null>(() => initialTask ? initialTask.remind_minutes :
    Date.parse(fromVietnamDateTimeLocalValue(dueLocal) ?? '') > Date.now() + 3600000 ? 60 : null)
  const notifyAt = minutes === null ? null : Date.parse(fromVietnamDateTimeLocalValue(dueLocal) ?? '') - minutes * 60000
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (busy) return

    const trimmedTitle = title.trim()
    if (!trimmedTitle) {
      setError(dict.tasks.validationTitle)
      return
    }

    const dueAtIso = fromVietnamDateTimeLocalValue(dueLocal)
    if (!dueAtIso) {
      setError(dict.tasks.validationDue)
      return
    }

    if (notifyAt !== null && notifyAt <= Date.now() &&
        !(initialTask?.due_at && Date.parse(initialTask.due_at) === Date.parse(dueAtIso) && initialTask.remind_minutes === minutes)) {
      setError(dict.tasks.pastReminder)
      return
    }
    setBusy(true)
    setError('')
    try {
      const payload = {
        title: trimmedTitle,
        dueAtIso, important, remindMinutes: minutes,
        subjectName,
        note,
      }
      const saved = initialTask
        ? await updateTask(initialTask.id, payload)
        : await createTask(payload)
      onSaved(saved)
    } catch (err) {
      setError(err instanceof Error ? err.message : dict.auth.notices.unknown)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="stack" noValidate onSubmit={handleSubmit}>
      <h1>{isEditing ? dict.tasks.editTitle : dict.tasks.createTitle}</h1>

      <Card className="stack">
        <label className="field-label">
          {dict.tasks.titleField} *
          <input
            required
            maxLength={180}
            value={title}
            placeholder={dict.tasks.titlePlaceholder}
            onChange={event => {
              setTitle(event.target.value)
              setError('')
            }}
          />
        </label>

        <label className="field-label">
          {dict.tasks.dueField} *
          <input
            required
            type="datetime-local"
            value={dueLocal}
            onChange={event => {
              setDueLocal(event.target.value)
              setError('')
            }}
          />
        </label>

        <label className="field-label">{dict.tasks.remindBefore}
          <select value={minutes ?? ''} onChange={e => setMinutes(e.target.value ? Number(e.target.value) : null)}>
            {['', '15', '60', '1440'].map((v,i) => <option value={v} key={v}>{dict.tasks.remindOptions[i]}</option>)}
          </select>
        </label>
        {notifyAt !== null && Number.isFinite(notifyAt) && <small>{dict.tasks.reminderTime} {toVietnamDateTimeLocalValue(new Date(notifyAt).toISOString()).replace('T',' ')}</small>}
        {minutes !== null && pushEnabled === false && <small>{dict.tasks.enablePush}</small>}
        <Button variant="chip" active={important} onClick={() => setImportant(!important)}>{important ? '★' : '☆'} {dict.tasks.important}</Button>
        <label className="field-label">
          {dict.tasks.subjectField}
          <input
            maxLength={120}
            value={subjectName}
            placeholder={dict.tasks.subjectPlaceholder}
            onChange={event => setSubjectName(event.target.value)}
          />
        </label>

        <label className="field-label">
          {dict.tasks.noteField}
          <textarea
            maxLength={600}
            value={note}
            placeholder={dict.tasks.notePlaceholder}
            onChange={event => setNote(event.target.value)}
          />
        </label>
      </Card>

      {error && <InlineAlert tone="error">{error}</InlineAlert>}

      <Button type="submit" variant="primary" fullWidth busy={busy}>
        {dict.app.save}
      </Button>
      <Button variant="link" fullWidth disabled={busy} onClick={onCancel}>
        {dict.app.cancel}
      </Button>
    </form>
  )
}
