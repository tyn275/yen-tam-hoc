import { useState } from 'react'
import { Button } from '../../components/Button'
import { Card } from '../../components/Card'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { useToast } from '../../components/Toast'
import { useI18n } from '../../lib/i18n'
import { formatDateTimeSmart } from '../../lib/i18n/format'
import { TaskForm } from './TaskForm'
import { deleteTask, setTaskCompleted, type TaskItem } from './tasks'

export function TaskDetailView({
  userId,
  task,
  onUpdated,
  onDeleted,
}: {
  userId: string
  task: TaskItem
  onUpdated: (next: TaskItem) => void
  onDeleted: (taskId: string) => void
}) {
  const { dict, language } = useI18n()
  const { showToast } = useToast()
  const [editing, setEditing] = useState(false)
  const [statusBusy, setStatusBusy] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [deleteBusy, setDeleteBusy] = useState(false)

  if (editing && !task.completed_at) {
    return (
      <TaskForm
        key={userId + task.id + '-edit'}
        userId={userId}
        initialTask={task}
        onSaved={saved => {
          showToast(dict.tasks.saveSuccess)
          onUpdated(saved)
          setEditing(false)
        }}
        onCancel={() => setEditing(false)}
      />
    )
  }

  const isCompleted = Boolean(task.completed_at)
  const isOverdue =
    !isCompleted && task.due_at !== null && new Date(task.due_at).getTime() < Date.now()

  async function handleToggleStatus() {
    if (statusBusy) return
    const nextCompleted = !isCompleted
    setStatusBusy(true)
    try {
      const result = await setTaskCompleted(task.id, nextCompleted)
      onUpdated({ ...task, completed_at: result.completedAt })
      if (result.badgeEarned) {
        showToast(dict.tasks.badgeEarnedToast)
      } else if (result.changed) {
        showToast(nextCompleted ? dict.tasks.completedToast : dict.tasks.reopenedToast)
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : dict.auth.notices.unknown)
    } finally {
      setStatusBusy(false)
    }
  }

  async function handleConfirmDelete() {
    if (deleteBusy) return
    setDeleteBusy(true)
    try {
      await deleteTask(task.id)
      setConfirmOpen(false)
      showToast(dict.tasks.deleteSuccess)
      onDeleted(task.id)
    } catch (err) {
      showToast(err instanceof Error ? err.message : dict.auth.notices.unknown)
    } finally {
      setDeleteBusy(false)
    }
  }

  return (
    <div className="stack">
      <h1>{dict.tasks.detailTitle}</h1>

      <Card className={task.important ? "stack priority-card" : "stack"}>
        <div className="row-wrap">
          {isCompleted ? (
            <span className="tag tag-green">✔ {dict.tasks.statusCompleted}</span>
          ) : (
            <span className="tag tag-neutral">○ {dict.tasks.statusPending}</span>
          )}
          {isOverdue && <span className="tag tag-overdue">⚠ {dict.tasks.overdueTag}</span>}
          {task.important && <span className="tag tag-blue">{dict.tasks.important}</span>}
          {task.subject_name && <span className="tag tag-blue">{task.subject_name}</span>}
        </div>

        <h2 style={{ fontSize: '1.15rem' }}>{task.title}</h2>

        <div className="stack-sm">
          <div className="detail-row">
            <span>{dict.tasks.dueField}</span>
            <strong>
              {task.due_at
                ? formatDateTimeSmart(task.due_at, language, dict)
                : dict.tasks.noDeadline}
            </strong>
          </div>
          <div className="detail-row">
            <span>{dict.tasks.reminderToggle}</span>
            <strong>
              {task.notify_at
                ? formatDateTimeSmart(task.notify_at, language, dict)
                : dict.tasks.noReminder}
            </strong>
          </div>
          {task.completed_at && (
            <div className="detail-row">
              <span>{dict.tasks.statusCompleted}</span>
              <strong>{formatDateTimeSmart(task.completed_at, language, dict)}</strong>
            </div>
          )}
        </div>

        <div className="stack-sm">
          <strong style={{ fontSize: '0.88rem' }}>{dict.tasks.noteField}</strong>
          <p style={{ fontSize: '0.92rem', whiteSpace: 'pre-wrap' }}>
            {task.note?.trim() || dict.tasks.noNote}
          </p>
        </div>
      </Card>

      {!isCompleted && <Button variant="primary" fullWidth onClick={() => setEditing(true)}>
        {dict.app.edit}
      </Button>}

      <Button
        variant={isCompleted ? 'secondary' : 'success'}
        fullWidth
        busy={statusBusy}
        onClick={handleToggleStatus}
      >
        {isCompleted ? dict.tasks.reopen : dict.tasks.markComplete}
      </Button>

      <Button variant="danger" fullWidth onClick={() => setConfirmOpen(true)}>
        {dict.app.delete}
      </Button>

      <ConfirmDialog
        open={confirmOpen}
        title={dict.tasks.deleteDialogTitle}
        description={dict.tasks.deleteDialogBody(task.title)}
        busy={deleteBusy}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  )
}
