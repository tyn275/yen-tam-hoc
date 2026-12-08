import { RequiredMark } from '../../components/RequiredMark'
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { TaskDatePicker } from './TaskDatePicker'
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
  const nextMinute = () => toVietnamDateTimeLocalValue(Date.now() + 60000)
  const [minimum, setMinimum] = useState(nextMinute)
  useEffect(() => {
    const refresh = () => setMinimum(nextMinute())
    const timer = window.setInterval(refresh, 1000)
    window.addEventListener('focus', refresh)
    return () => { window.clearInterval(timer); window.removeEventListener('focus', refresh) }
  }, [])
  const suggested = useMemo(() => {
    if (!remind) return ''
    const value = defaultReminder(dueLocal)
    const earliest = toVietnamDateTimeLocalValue(Date.now() + 60000)
    return value >= earliest || value === savedReminder ? value : ''
  }, [dueLocal, savedReminder, remind])
  const reminderLocal = automaticReminder ? suggested : draft.reminderLocal
  const [busy, setBusy] = useState(false)
  type FieldError = { field: string; key: 'validationTitle' | 'validationDue' | 'pastDeadline' | 'invalidReminder' | 'afterDue' | 'pastReminder' }
  const [fieldError, setFieldError] = useState<FieldError | null>(null)
  function validationHint(field: string) {
    return fieldError?.field === field && <span id="task-field-error" className="task-field-error" role="alert">{dict.tasks[fieldError.key]}</span>
  }
  function fieldProps(field: string) {
    return { name: field, 'aria-invalid': fieldError?.field === field,
      'aria-describedby': fieldError?.field === field ? 'task-field-error' : undefined }
  }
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
    if ((fieldError?.field === 'title' && 'title' in patch) ||
      (fieldError?.field === 'deadline' && 'dueLocal' in patch) ||
      (fieldError?.field === 'reminder' && ('remind' in patch || 'reminderLocal' in patch || 'dueLocal' in patch))) setFieldError(null)
    setDraft(previous => ({ ...previous, ...patch }))
    setSaveFailed(false)
  }
  function selectTime(field: 'deadline' | 'reminder', value: string) {
    const [day, clock] = value.split('T')
    const prevValue = field === 'deadline' ? dueLocal : reminderLocal
    const [prevDay] = prevValue.split('T')

    // Khi người dùng bấm Xóa trên lịch để bỏ trống Ngày thì xóa luôn cả phần Giờ đi kèm.
    if (prevDay && !day) {
      if (field === 'deadline') change({ dueLocal: '' })
      else change({ reminderLocal: '', automaticReminder: false })
      return
    }

    const minimumNow = nextMinute()
    const allowedPastDay =
      field === 'deadline' ? savedDeadline.slice(0, 10) : savedReminder.slice(0, 10)
    if (day && day < minimumNow.slice(0, 10) && day !== allowedPastDay) {
      setFieldError({ field, key: field === 'deadline' ? 'pastDeadline' : 'pastReminder' })
      return
    }

    const allowedPastFull = field === 'deadline' ? savedDeadline : savedReminder
    if (day && clock && value < minimumNow && value !== allowedPastFull) {
      // Nếu vừa đổi sang Ngày hôm nay mà Giờ chọn trước đó đã qua, nhận Ngày mới và xóa Giờ cũ để người dùng chọn lại Giờ.
      if (day !== prevDay) {
        if (field === 'deadline') change({ dueLocal: `${day}T` })
        else change({ reminderLocal: `${day}T`, automaticReminder: false })
      }
      setFieldError({ field, key: field === 'deadline' ? 'pastDeadline' : 'pastReminder' })
      return
    }

    if (field === 'reminder' && day && clock && fromVietnamDateTimeLocalValue(dueLocal) && value > dueLocal) {
      if (day !== prevDay && day <= dueLocal.slice(0, 10)) {
        change({ reminderLocal: `${day}T`, automaticReminder: false })
      }
      setFieldError({ field, key: 'afterDue' })
      return
    }

    if (field === 'deadline') change({ dueLocal: value })
    else change({ reminderLocal: value, automaticReminder: !value })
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

    function pointToField(name: string, key: FieldError["key"]) {
      const time = form.elements.namedItem(name + '-time')
      const input = time instanceof HTMLInputElement && !time.value ? time : form.elements.namedItem(name)
      if (!(input instanceof HTMLElement)) return
      input.focus()
      setFieldError({ field: name, key })
      input.scrollIntoView({ block: 'center' })
    }
    const form = event.currentTarget as HTMLFormElement
    const trimmedTitle = title.trim()
    if (!trimmedTitle) {
      pointToField('title', 'validationTitle')
      return
    }

    // Khi chỉnh sửa mà không đổi Thời hạn / Giờ nhắc, giữ nguyên chuỗi ISO gốc (kể cả giây lẻ) để không kích hoạt nhầm trigger past_deadline hoặc gửi lại Push.
    const parsedDueIso = fromVietnamDateTimeLocalValue(dueLocal)
    if (dueLocal && !parsedDueIso) {
      pointToField('deadline', 'validationDue')
      return
    }
    const dueAtIso =
      initialTask && dueLocal && dueLocal === savedDeadline ? initialTask.due_at : parsedDueIso

    if (dueAtIso && Date.parse(dueAtIso) <= Date.now() &&
      dueLocal !== savedDeadline) return pointToField('deadline', 'pastDeadline')

    const parsedNotifyIso = remind ? fromVietnamDateTimeLocalValue(reminderLocal) : null
    if (remind && !parsedNotifyIso) return pointToField('reminder', 'invalidReminder')
    const notifyAt =
      !remind
        ? null
        : initialTask && reminderLocal && reminderLocal === savedReminder
          ? initialTask.notify_at
          : parsedNotifyIso

    if (notifyAt && dueAtIso && Date.parse(notifyAt) > Date.parse(dueAtIso)) return pointToField('reminder', 'afterDue')
    if (notifyAt && Date.parse(notifyAt) <= Date.now() &&
      reminderLocal !== savedReminder) return pointToField('reminder', 'pastReminder')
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
    } catch (err) {
      if (err && typeof err === 'object' && 'message' in err && String(err.message).includes('past_deadline')) {
        pointToField('deadline', 'pastDeadline')
      } else {
        setSaveFailed(true)
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="stack" noValidate onSubmit={handleSubmit}>
      <h1>{isEditing ? dict.tasks.editTitle : dict.tasks.createTitle}</h1>

      <Card className="stack">
        <label className="field-label">
          <span>{dict.tasks.titleField}<RequiredMark /></span>
          <input
            {...fieldProps("title")}
            required
            maxLength={180}
            value={title}
            placeholder={dict.tasks.titlePlaceholder}
            onChange={event => {
              change({ title: event.target.value })
            }}
          />
          {validationHint("title")}
        </label>

        <div className="field-label">{dict.tasks.dueField}
          <TaskDatePicker {...fieldProps("deadline")} label={dict.tasks.dueField} value={dueLocal} min={minimum} onChange={v=>selectTime('deadline',v)} />
          {validationHint("deadline")}
        </div>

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
        {remind && <div className="field-label"><span>{dict.tasks.reminderDate}<RequiredMark /></span>
          <TaskDatePicker {...fieldProps("reminder")} label={dict.tasks.reminderDate} value={reminderLocal} min={minimum} max={fromVietnamDateTimeLocalValue(dueLocal) ? dueLocal : undefined} onChange={v=>selectTime('reminder',v)} />
          {validationHint("reminder")}
        </div>}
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
