import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '../../components/Button'
import { Card } from '../../components/Card'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { EmptyState, ErrorState, LoadingState } from '../../components/StateView'
import { useToast } from '../../components/Toast'
import { useI18n } from '../../lib/i18n'
import { formatDateTimeSmart } from '../../lib/i18n/format'
import {
  deleteTask,
  listTasks,
  setTaskCompleted,
  type TaskFilter,
  type TaskItem,
} from './tasks'

// Giữ danh sách nhiệm vụ gần nhất trong bộ nhớ theo userId để chuyển tab không bị nháy trạng thái tải.
let lastTasks: { userId: string; items: TaskItem[] } | null = null

export function TasksPage({
  userId,
  onOpenCreate,
  onOpenDetail,
  selectedId,
  onClearSelected,
}: {
  selectedId?: string
  userId: string
  onOpenCreate: () => void
  onOpenDetail: (task: TaskItem) => void
  onClearSelected?: () => void
}) {
  const { dict, language } = useI18n()
  const { showToast } = useToast()
  const cached = !selectedId && lastTasks?.userId === userId ? lastTasks.items : null
  const [tasks, setTasks] = useState<TaskItem[]>(() => cached ?? [])
  const [filter, setFilter] = useState<TaskFilter>('all')
  const [loading, setLoading] = useState(() => !cached)
  const [error, setError] = useState('')
  const [togglingId, setTogglingId] = useState<string | null>(null)
  const [deletingTask, setDeletingTask] = useState<TaskItem | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const unknownErrorRef = useRef(dict.auth.notices.unknown)
  unknownErrorRef.current = dict.auth.notices.unknown

  const loadTasks = useCallback(async () => {
    const hasCache = !selectedId && lastTasks?.userId === userId
    if (!hasCache) setLoading(true)
    setError('')
    try {
      const items = await listTasks(userId, selectedId)
      if (!selectedId) {
        lastTasks = { userId, items }
      }
      setTasks(items)
    } catch (err) {
      if (!hasCache) {
        setError(err instanceof Error ? err.message : unknownErrorRef.current)
      }
    } finally {
      setLoading(false)
    }
  }, [userId, selectedId])

  useEffect(() => {
    void loadTasks()
  }, [loadTasks])

  const filteredTasks = useMemo(() => {
    return tasks.filter(task => {
      if (selectedId) return task.id === selectedId
      if (filter === 'pending') return !task.completed_at
      if (filter === 'completed') return Boolean(task.completed_at)
      return true
    })
  }, [tasks, filter, selectedId])

  async function handleToggleStatus(task: TaskItem) {
    if (togglingId) return
    const nextCompleted = !task.completed_at
    setTogglingId(task.id)
    try {
      const result = await setTaskCompleted(task.id, nextCompleted)
      setTasks(current => {
        const next = current.map(item =>
          item.id === task.id ? { ...item, completed_at: result.completedAt } : item,
        )
        if (!selectedId && lastTasks?.userId === userId) {
          lastTasks = { userId, items: next }
        }
        return next
      })
      if (result.badgeEarned) {
        showToast(dict.tasks.badgeEarnedToast)
      } else if (result.changed) {
        showToast(nextCompleted ? dict.tasks.completedToast : dict.tasks.reopenedToast)
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : dict.auth.notices.unknown)
    } finally {
      setTogglingId(null)
    }
  }

  async function handleConfirmDelete() {
    if (!deletingTask || deleteBusy) return
    setDeleteBusy(true)
    try {
      await deleteTask(deletingTask.id)
      setTasks(current => {
        const next = current.filter(item => item.id !== deletingTask.id)
        if (!selectedId && lastTasks?.userId === userId) {
          lastTasks = { userId, items: next }
        }
        return next
      })
      setDeletingTask(null)
      showToast(dict.tasks.deleteSuccess)
    } catch (err) {
      showToast(err instanceof Error ? err.message : dict.auth.notices.unknown)
    } finally {
      setDeleteBusy(false)
    }
  }

  const nowMs = Date.now()

  return (
    <div className="stack">
      <div className="page-header">
        <h1>{dict.tasks.pageTitle}</h1>
        <Button variant="primary" className="btn-compact" onClick={onOpenCreate}>
          ＋ {dict.tasks.addButton}
        </Button>
      </div>

      {selectedId ? (
        onClearSelected && (
          <div>
            <Button variant="chip" onClick={onClearSelected}>
              {dict.tasks.showAllTasks}
            </Button>
          </div>
        )
      ) : (
        <div className="row-wrap task-filters" role="group" aria-label={dict.tasks.pageTitle}>
          <Button
            variant="chip"
            active={filter === 'all'}
            onClick={() => setFilter('all')}
          >
            {dict.tasks.filterAll}
          </Button>
          <Button
            variant="chip"
            active={filter === 'pending'}
            onClick={() => setFilter('pending')}
          >
            {dict.tasks.filterPending}
          </Button>
          <Button
            variant="chip"
            active={filter === 'completed'}
            onClick={() => setFilter('completed')}
          >
            {dict.tasks.filterCompleted}
          </Button>
        </div>
      )}

      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error} onRetry={loadTasks} />
      ) : filteredTasks.length === 0 ? (
        <EmptyState
          icon="📝"
          message={tasks.length === 0 ? dict.tasks.emptyAll : dict.tasks.emptyFiltered}
        />
      ) : (
        <div className="stack">
          {filteredTasks.map(task => {
            const isCompleted = Boolean(task.completed_at)
            const isOverdue = !isCompleted && task.due_at !== null && new Date(task.due_at).getTime() < nowMs

            return (
              <Card
                key={task.id}
                className={`task-card task-card-interactive ${task.important ? "priority-card" : ""} ${isCompleted ? 'is-completed' : ''}`}
                onClick={() => onOpenDetail(task)}
              >
                <div className="row-wrap">
                  {isCompleted ? (
                    <span className="tag tag-green">✔ {dict.tasks.statusCompleted}</span>
                  ) : (
                    <span className="tag tag-neutral">○ {dict.tasks.statusPending}</span>
                  )}
                  {isOverdue && <span className="tag tag-overdue">⚠ {dict.tasks.overdueTag}</span>}
                  {task.subject_name && (
                    <span className="tag tag-blue">{task.subject_name}</span>
                  )}
                </div>

                <div className="task-title">{task.important && <span className="sr-only">{dict.tasks.important} </span>}{task.title}</div>

                {task.note && <p style={{ fontSize: '0.88rem' }}>{task.note}</p>}

                <div className="task-meta">
                  {task.due_at && <span>
                    ⏳ {dict.tasks.duePrefix} {formatDateTimeSmart(task.due_at, language, dict)}
                  </span>}
                  {task.completed_at && (
                    <span>
                      ✅ {dict.tasks.completedPrefix}{' '}
                      {formatDateTimeSmart(task.completed_at, language, dict)}
                    </span>
                  )}
                </div>

                <div className="row-between" style={{ marginTop: 4 }}>
                  <Button
                    variant={isCompleted ? 'secondary' : 'success'}
                    className="btn-compact"
                    busy={togglingId === task.id}
                    onClick={event => {
                      event.stopPropagation()
                      void handleToggleStatus(task)
                    }}
                  >
                    {isCompleted ? dict.tasks.reopen : dict.tasks.markComplete}
                  </Button>

                  <Button
                    variant="danger"
                    className="btn-compact"
                    onClick={event => {
                      event.stopPropagation()
                      setDeletingTask(task)
                    }}
                  >
                    {dict.app.delete}
                  </Button>
                </div>
              </Card>
            )
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deletingTask)}
        title={dict.tasks.deleteDialogTitle}
        description={deletingTask ? dict.tasks.deleteDialogBody(deletingTask.title) : ''}
        busy={deleteBusy}
        onCancel={() => setDeletingTask(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  )
}
