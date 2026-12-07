import { useState, type FormEvent } from 'react'
import { Button } from '../../components/Button'
import { Card } from '../../components/Card'
import { InlineAlert } from '../../components/InlineAlert'
import { useI18n } from '../../lib/i18n'
import {
  fromVietnamDateTimeLocalValue,
  toVietnamDateTimeLocalValue,
  toVietnamParts,
} from '../../lib/i18n/format'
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

    setBusy(true)
    setError('')
    try {
      const payload = {
        title: trimmedTitle,
        dueAtIso,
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
