import { useCallback, useEffect, useRef, useState } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { AppShell, type MainTab } from './components/AppShell'
import { LoadingState } from './components/StateView'
import { ToastProvider, useToast } from './components/Toast'
import { AuthPage } from './features/auth/AuthPage'
import { ProgressPage } from './features/progress/ProgressPage'
import { ConfirmReminderView } from './features/reminders/ConfirmReminderView'
import { ReminderForm } from './features/reminders/ReminderForm'
import { RemindersPage } from './features/reminders/RemindersPage'
import { disableDevicePush, syncDevicePushLocale } from './features/reminders/pushNotifications'
import { listReminderRules, type ReminderRule } from './features/reminders/reminders'
import { TaskDetailView } from './features/tasks/TaskDetailView'
import { clearTaskDraft, TaskForm } from './features/tasks/TaskForm'
import { TasksPage } from './features/tasks/TasksPage'
import { listTasks, type TaskItem } from './features/tasks/tasks'
import { LanguageProvider, useI18n } from './lib/i18n'
import { supabase } from './lib/supabase'

type RouteState =
  | { kind: 'tab'; tab: MainTab; taskId?: string }
  | { kind: 'restore-edit'; tab: 'tasks' | 'reminders'; id: string }
  | { kind: 'restore-task-detail'; id: string }
  | { kind: 'reminder-form'; rule: ReminderRule | null }
  | { kind: 'confirm-reminder'; occurrenceId: string }
  | { kind: 'task-form'; task: TaskItem | null }
  | { kind: 'task-detail'; task: TaskItem }

function parseUrlRoute(): RouteState {
  const params = new URLSearchParams(window.location.search)
  const confirmId = params.get('confirm')
  if (confirmId) {
    return { kind: 'confirm-reminder', occurrenceId: confirmId }
  }
  const tabParam = params.get('tab')
  const tab: MainTab =
    tabParam === 'tasks' || tabParam === 'progress' ? tabParam : 'reminders'
  if (params.get('form') === 'new') return tab === 'tasks'
    ? { kind: 'task-form', task: null } : { kind: 'reminder-form', rule: null }
  if (params.get('view') === 'detail' && params.get('id') && tab === 'tasks') {
    return { kind: 'restore-task-detail', id: params.get('id')! }
  }
  if (params.get('form') === 'edit' && params.get('id') && tab !== 'progress') {
    return { kind: 'restore-edit',tab,id:params.get('id')! }
  }
  if (params.has('form')) {
    params.delete('form')
    window.history.replaceState(null, '', '?' + params.toString())
  }
  return { kind: 'tab', tab, taskId: params.get('task') ?? undefined }
}

function buildUrl(route: RouteState) {
  const params = new URLSearchParams()
  if (route.kind === 'restore-task-detail') {
    params.set('tab', 'tasks'); params.set('view', 'detail'); params.set('id', route.id)
  } else if (route.kind === 'task-detail') {
    params.set('tab', 'tasks'); params.set('view', 'detail'); params.set('id', route.task.id)
  } else if (route.kind === 'restore-edit') {
    params.set('tab',route.tab); params.set('form','edit'); params.set('id',route.id)
  } else if (route.kind === 'confirm-reminder') {
    params.set('confirm', route.occurrenceId)
  } else if (route.kind === 'reminder-form') {
    params.set('tab', 'reminders')
    params.set('form', route.rule ? 'edit' : 'new')
    if (route.rule) params.set('id',route.rule.id)
  } else if (route.kind === 'task-form') {
    params.set('tab', 'tasks')
    params.set('form', route.task ? 'edit' : 'new')
    if (route.task) params.set('id',route.task.id)
  } else if (route.tab !== 'reminders') {
    params.set('tab', route.tab)
    if (route.taskId) params.set('task',route.taskId)
  }
  const query = params.toString()
  return query ? `${window.location.pathname}?${query}` : window.location.pathname
}

function AuthenticatedWorkspace({ user }: { user: User }) {
  const userId = user.id
  const { dict } = useI18n()
  const { showToast } = useToast()
  const [route, setRoute] = useState<RouteState>(parseUrlRoute)
  const [dueCount, setDueCount] = useState(0)
  const [showPeaceBanner, setShowPeaceBanner] = useState(false)
  const savedTaskRef = useRef<TaskItem | null>(null)

  const navigate = useCallback((next: RouteState, replace = false) => {
    const url = buildUrl(next)
    if (replace) {
      window.history.replaceState(null, '', url)
    } else {
      window.history.pushState({ fromApp: true }, '', url)
    }
    setRoute(next)
    window.scrollTo(0, 0)
  }, [])

  useEffect(() => {
    if (route.kind !== 'restore-edit' && route.kind !== 'restore-task-detail') return
    let active = true
    async function restore(kind: 'edit' | 'detail', tab: 'tasks' | 'reminders', id: string) {
      try {
        if (tab === 'tasks') {
          const [task] = await listTasks(userId, id)
          if (active && task) {
            if (kind === 'edit' && task.completed_at) { navigate({ kind: 'task-detail', task }, true); return }
            setRoute(kind === 'detail' ? { kind: 'task-detail', task } : { kind: 'task-form', task })
            return
          }
        } else {
          const rule = (await listReminderRules(userId)).find(item => item.id === id)
          if (active && rule) { setRoute({ kind: 'reminder-form', rule }); return }
        }
      } catch { if (active) showToast(dict.auth.notices.unknown) }
      if (active) navigate({ kind: 'tab', tab }, true)
    }
    if (route.kind === 'restore-task-detail') {
      void restore('detail', 'tasks', route.id)
    } else {
      void restore('edit', route.tab, route.id)
    }
    return () => { active = false }
  }, [route, userId, navigate, dict, showToast])

  // Đồng bộ nút Back vật lý của điện thoại / trình duyệt để không bị thoát PWA khi đang ở màn hình con.
  useEffect(() => {
    function handlePopState() {
      if (route.kind === 'task-form') clearTaskDraft(userId, route.task?.id)
      const next = parseUrlRoute()
      const recentSaved = savedTaskRef.current
      savedTaskRef.current = null
      if (next.kind === 'restore-task-detail' && recentSaved?.id === next.id) {
        setRoute({ kind: 'task-detail', task: recentSaved })
        return
      }
      setRoute(next)
    }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [route, userId])

  const refreshDueCount = useCallback(async () => {
    try {
      const now = Date.now()
      const { count, error } = await supabase
        .from('reminder_occurrences')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId)
        .is('cancelled_at', null)
        .is('confirmed_at', null)
        .lte('scheduled_at', new Date(now).toISOString())
        .gte('scheduled_at', new Date(now - 48 * 3600000).toISOString())
      if (!error) setDueCount(count ?? 0)
    } catch {
      /* Giữ số hiện tại khi mạng tạm thời gián đoạn. */
    }
  }, [userId])

  useEffect(() => {
    void refreshDueCount()
    const timer = window.setInterval(() => {
      void refreshDueCount()
    }, 60000)
    const onFocus = () => {
      void refreshDueCount()
    }
    window.addEventListener('focus', onFocus)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', onFocus)
    }
  }, [refreshDueCount])

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return
    function openNotification(event: MessageEvent) {
      if (event.data?.type !== 'OPEN_NOTIFICATION') return
      const url = new URL(event.data.url,window.location.origin)
      if (url.origin !== location.origin) return
      const occurrenceId = url.searchParams.get('confirm')
      const taskId = url.searchParams.get('task')
      if (occurrenceId) navigate({kind:'confirm-reminder',occurrenceId})
      else if (taskId) navigate({kind:'tab',tab:'tasks',taskId})
      else return
      event.ports[0]?.postMessage('opened')
    }
    navigator.serviceWorker.addEventListener('message',openNotification)
    return () => navigator.serviceWorker.removeEventListener('message',openNotification)
  }, [navigate])

  async function handleSignOut() {
    try {
      await disableDevicePush()
    } catch {
      // Vẫn tiếp tục xóa phiên cục bộ nếu thiết bị đang mất mạng hoặc phiên máy chủ đã hết hạn.
    }
    const result = await supabase.auth.signOut({ scope: 'local' })
    if (result.error) {
      showToast(result.error.message)
    }
  }

  const isSubScreen = route.kind !== 'tab'
  const activeTab: MainTab | undefined = route.kind === 'tab' ? route.tab : undefined

  function handleBackFromSubScreen() {
    if (route.kind === 'task-form') {
      clearTaskDraft(userId, route.task?.id)
    } else if (route.kind === 'task-detail') {
      clearTaskDraft(userId, route.task.id)
    }
    if (window.history.state?.fromApp) { window.history.back(); return }
    if (route.kind === 'task-form' && route.task) { navigate({ kind: 'task-detail', task: route.task }, true); return }
    if (
      route.kind === 'task-form' ||
      route.kind === 'task-detail' ||
      route.kind === 'restore-task-detail' ||
      (route.kind === 'restore-edit' && route.tab === 'tasks')
    ) {
      navigate({ kind: 'tab', tab: 'tasks' }, true)
    } else {
      navigate({ kind: 'tab', tab: 'reminders' }, true)
    }
  }

  return (
    <AppShell
      activeTab={activeTab}
      onSelectTab={tab => {
        setShowPeaceBanner(false)
        navigate({ kind: 'tab', tab })
      }}
      onBack={isSubScreen ? handleBackFromSubScreen : undefined}
      user={user}
      onSignOut={handleSignOut}
      dueCount={dueCount}
    >
      {(route.kind === 'restore-edit' || route.kind === 'restore-task-detail') && <LoadingState />}
      {route.kind === 'task-detail' && (
        <TaskDetailView
          onEdit={() => navigate({ kind: 'task-form', task: route.task })}
          task={route.task}
          onUpdated={updated => setRoute({ kind: 'task-detail', task: updated })}
          onDeleted={handleBackFromSubScreen}
        />
      )}
      {route.kind === 'reminder-form' && (
        <ReminderForm userId={userId}
          initialRule={route.rule}
          onCancel={handleBackFromSubScreen}
          onSaved={() => {
            showToast(dict.reminders.saveSuccess)
            void refreshDueCount()
            handleBackFromSubScreen()
          }}
        />
      )}

      {route.kind === 'confirm-reminder' && (
        <ConfirmReminderView
          userId={userId}
          occurrenceId={route.occurrenceId}
          onDone={justConfirmed => {
            if (justConfirmed) {
              setShowPeaceBanner(true)
              void refreshDueCount()
            }
            handleBackFromSubScreen()
          }}
        />
      )}

      {route.kind === 'task-form' && (
        <TaskForm
          key={userId + (route.task?.id ?? "new")}
          userId={userId}
          initialTask={route.task}
          onCancel={handleBackFromSubScreen}
          onSaved={saved => {
            showToast(dict.tasks.saveSuccess)
            if (route.task) {
              if (window.history.state?.fromApp) {
                savedTaskRef.current = saved
                window.history.back()
              } else {
                navigate({ kind: 'task-detail', task: saved }, true)
              }
              return
            }
            handleBackFromSubScreen()
          }}
        />
      )}

      {route.kind === 'tab' && route.tab === 'reminders' && (
        <RemindersPage
          userId={userId}
          showPeaceBanner={showPeaceBanner}
          onOpenCreate={() => {
            setShowPeaceBanner(false)
            navigate({ kind: 'reminder-form', rule: null })
          }}
          onOpenEdit={rule => {
            setShowPeaceBanner(false)
            navigate({ kind: 'reminder-form', rule })
          }}
          onOpenConfirm={occurrenceId => {
            setShowPeaceBanner(false)
            navigate({ kind: 'confirm-reminder', occurrenceId })
          }}
        />
      )}

      {route.kind === 'tab' && route.tab === 'tasks' && (
        <TasksPage
          selectedId={route.taskId}
          userId={userId}
          onOpenCreate={() => navigate({ kind: 'task-form', task: null })}
          onOpenDetail={task => navigate({ kind: 'task-detail', task })}
          onClearSelected={() => navigate({ kind: 'tab', tab: 'tasks' }, true)}
        />
      )}

      {route.kind === 'tab' && route.tab === 'progress' && <ProgressPage userId={userId} />}
    </AppShell>
  )
}

function AppContent() {
  const [session, setSession] = useState<Session | null | undefined>(undefined)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(current => (current === undefined ? data.session : current))
    })
    const { data } = supabase.auth.onAuthStateChange((_event, current) => {
      setSession(current)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  if (session === undefined) {
    return (
      <AppShell>
        <LoadingState />
      </AppShell>
    )
  }

  if (!session) {
    return (
      <AppShell>
        <AuthPage />
      </AppShell>
    )
  }

  return <AuthenticatedWorkspace key={session.user.id} user={session.user} />
}

export function App() {
  return (
    <LanguageProvider onLanguageChange={lang => void syncDevicePushLocale(lang)}>
      <ToastProvider>
        <AppContent />
      </ToastProvider>
    </LanguageProvider>
  )
}
