import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Button } from '../../components/Button'
import { Card } from '../../components/Card'
import { InlineAlert } from '../../components/InlineAlert'
import { useI18n } from '../../lib/i18n'
import {
  fromVietnamDateTimeLocalValue,
  toVietnamDateTimeLocalValue,
} from '../../lib/i18n/format'
import { enableDevicePush, inspectDevicePushStatus, isIosWithoutStandalone, type PushUiStatus } from '../reminders/pushNotifications'
import { createTask, updateTask, type TaskItem } from './tasks'

interface Draft {
  title: string
  dueLocal: string
  subjectName: string
  note: string
  important: boolean
  remind: boolean
  reminderLocal: string
  automaticReminder?: boolean
}

function defaultReminder(deadline: string) {
  const due = fromVietnamDateTimeLocalValue(deadline)
  return due ? toVietnamDateTimeLocalValue(new Date(Date.parse(due) - 3600000).toISOString()) : ''
}

function taskDraftKey(userId: string, taskId?: string) {
  return 'task-draft:' + userId + ':' + (taskId ?? 'new')
}

export function clearTaskDraft(userId: string, taskId?: string) {
  try {
    sessionStorage.removeItem(taskDraftKey(userId, taskId))
  } catch {
    /* Bộ nhớ phiên có thể bị chặn ở chế độ riêng tư. */
  }
}

function readDraft(key: string, initial: Draft): Draft {
  try {
    const draft = JSON.parse(sessionStorage.getItem(key) ?? 'null')
    if (draft && Object.entries(initial).every(([field, value]) => typeof draft[field] === typeof value)) return draft
  } catch { /* Vẫn cho nhập khi trình duyệt chặn bộ nhớ. */ }
  return initial
}

export function TaskForm({
  userId, initialTask,
  onSaved,
  onCancel,
}: {
  userId: string
  initialTask: TaskItem | null
  onSaved: (task: TaskItem) => void
  onCancel: () => void
}) {
  const { dict, language } = useI18n()
  const isEditing = Boolean(initialTask)
  const key = taskDraftKey(userId, initialTask?.id)
  const [draft, setDraft] = useState(() => readDraft(key, {
    title: initialTask?.title ?? '', dueLocal: initialTask?.due_at ? toVietnamDateTimeLocalValue(initialTask.due_at) : '',
    subjectName: initialTask?.subject_name ?? '', note: initialTask?.note ?? '',
    important: initialTask?.important ?? false, remind: Boolean(initialTask?.notify_at),
    reminderLocal: initialTask?.notify_at ? toVietnamDateTimeLocalValue(initialTask.notify_at) : '',
  }))
  const { title, dueLocal, subjectName, note, important, remind } = draft
  const savedReminder = initialTask?.notify_at ? toVietnamDateTimeLocalValue(initialTask.notify_at) : ''
  const savedDeadline = initialTask?.due_at ? toVietnamDateTimeLocalValue(initialTask.due_at) : ''
  const automaticReminder = draft.automaticReminder ?? (!savedReminder || savedReminder === defaultReminder(savedDeadline))
  const reminderLocal = automaticReminder ? defaultReminder(dueLocal) : draft.reminderLocal
  const [busy, setBusy] = useState(false)
  const [saveFailed, setSaveFailed] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const pendingSaveRef = useRef<{
    trimmedTitle: string
    dueAtIso: string | null
    notifyAt: string | null
  } | null>(null)
  const [status, setStatus] = useState<PushUiStatus | 'error'>('disabled')
  useEffect(() => {
    try { sessionStorage.setItem(key, JSON.stringify(draft)) } catch { /* Giữ bản nháp trong form. */ }
  }, [draft, key])
  function clearDraft() {
    clearTaskDraft(userId, initialTask?.id)
  }
  function change(patch: Partial<Draft>) {
    setDraft(previous => ({ ...previous, ...patch }))
    setSaveFailed(false)
  }
  async function saveValidatedTask(
    trimmedTitle: string,
    dueAtIso: string | null,
    notifyAt: string | null,
  ) {
    const payload = {
      title: trimmedTitle,
      dueAtIso,
      important,
      notifyAt,
      subjectName,
      note,
    }
    const saved = initialTask
      ? await updateTask(initialTask.id, payload)
      : await createTask(payload)
    clearDraft()
    onSaved(saved)
  }
  async function enablePush() {
    setBusy(true)
    try {
      const next = await enableDevicePush(language)
      setStatus(next)
      if (next === 'enabled') {
        const pending = pendingSaveRef.current
        pendingSaveRef.current = null
        dialog.current?.close()
        if (pending) {
          try {
            await saveValidatedTask(pending.trimmedTitle, pending.dueAtIso, pending.notifyAt)
          } catch {
            setSaveFailed(true)
          }
        }
      }
    } catch { setStatus('error') }
    finally { setBusy(false) }
  }
  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (busy) return

    function pointToField(name: string, message: string) {
      const input = form.elements.namedItem(name)
      if (!(input instanceof HTMLInputElement)) return
      input.focus()
      input.setCustomValidity(message)
      input.reportValidity()
      input.setCustomValidity('')
    }
    const form = event.currentTarget as HTMLFormElement
    const trimmedTitle = title.trim()
    if (!trimmedTitle) {
      pointToField('title', dict.tasks.validationTitle)
      return
    }

    const dueAtIso = fromVietnamDateTimeLocalValue(dueLocal)
    if (dueLocal && !dueAtIso) {
      pointToField('deadline', dict.tasks.validationDue)
      return
    }

    const notifyAt = remind ? fromVietnamDateTimeLocalValue(reminderLocal) : null
    if (remind && !notifyAt) return pointToField('reminder', dict.tasks.invalidReminder)
    if (notifyAt && dueAtIso && notifyAt > dueAtIso) return pointToField('reminder', dict.tasks.afterDue)
    if (notifyAt && Date.parse(notifyAt) <= Date.now() &&
      reminderLocal !== (initialTask?.notify_at && toVietnamDateTimeLocalValue(initialTask.notify_at))) return pointToField('reminder', dict.tasks.pastReminder)
    setBusy(true)
    setSaveFailed(false)
    try {
      if (remind) {
        const current = await inspectDevicePushStatus()
        if (current !== 'enabled') {
          pendingSaveRef.current = { trimmedTitle, dueAtIso, notifyAt }
          setStatus(current)
          dialog.current?.showModal()
          return
        }
      }
      pendingSaveRef.current = null
      await saveValidatedTask(trimmedTitle, dueAtIso, notifyAt)
    } catch {
      setSaveFailed(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="stack" noValidate onSubmit={handleSubmit}>
      <h1>{isEditing ? dict.tasks.editTitle : dict.tasks.createTitle}</h1>

      <Card className="stack">
        <label className="field-label">
          <span>{dict.tasks.titleField} <span className="task-required" aria-hidden="true">*</span></span>
          <input
            name="title"
            required
            maxLength={180}
            value={title}
            placeholder={dict.tasks.titlePlaceholder}
            onChange={event => {
              change({ title: event.target.value })
            }}
          />
        </label>

        <label className="field-label">
          {dict.tasks.dueField}
          <input
            type="datetime-local"
            name="deadline"
            value={dueLocal}
            onChange={event => {
              change({ dueLocal: event.target.value })
            }}
          />
        </label>

        <Button variant="chip" className="task-important" active={important} onClick={() => change({ important: !important })}>{important ? '★' : '☆'} {dict.tasks.important}</Button>
        <label className="field-label">
          {dict.tasks.subjectField}
          <input
            maxLength={120}
            value={subjectName}
            placeholder={dict.tasks.subjectPlaceholder}
            onChange={event => change({ subjectName: event.target.value })}
          />
        </label>

        <label className="field-label">
          {dict.tasks.noteField}
          <textarea
            maxLength={600}
            value={note}
            placeholder={dict.tasks.notePlaceholder}
            onChange={event => change({ note: event.target.value })}
          />
        </label>
        <label className="reminder-toggle"><input type="checkbox" checked={remind} onChange={() => change({ remind: !remind })} /> {dict.tasks.reminderToggle}</label>
        {remind && <label className="field-label">{dict.tasks.reminderDate}
          <input name="reminder" type="datetime-local" value={reminderLocal} max={dueLocal || undefined}
            onChange={event => change({ reminderLocal: event.target.value, automaticReminder: !event.target.value })} />
        </label>}
      </Card>

      {saveFailed && <InlineAlert tone="error">{dict.auth.notices.unknown}</InlineAlert>}

      <Button type="submit" variant="primary" fullWidth busy={busy}>
        {dict.app.save}
      </Button>
      <Button variant="link" fullWidth disabled={busy} onClick={() => { clearDraft(); onCancel() }}>
        {dict.app.cancel}
      </Button>
      <dialog
        ref={dialog}
        className="account-profile"
        aria-labelledby="task-push-title"
        onClose={() => {
          pendingSaveRef.current = null
        }}
      >
        <div className="stack">
          <h2 id="task-push-title">{dict.tasks.permissionPrompt}</h2>
          {isIosWithoutStandalone() ? <p>{dict.app.installHintIos}</p> :
            status === 'denied' ? <p>{dict.reminders.pushDenied}</p> :
            status === 'unsupported' ? <p>{dict.reminders.pushUnsupported}</p> :
            status === 'missing_key' ? <p>{dict.reminders.pushMissingKey}</p> :
            <><Button variant="primary" busy={busy} onClick={enablePush}>{dict.reminders.enablePush}</Button>
              {status === 'error' && <InlineAlert tone="error">{dict.account.pushError}</InlineAlert>}</>}
          <Button variant="secondary" disabled={busy} onClick={() => dialog.current?.close()}>{dict.app.cancel}</Button>
        </div>
      </dialog>
    </form>
  )
}
