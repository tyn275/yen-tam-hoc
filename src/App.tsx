import { useCallback, useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { AppShell, type MainTab } from './components/AppShell'
import { LoadingState } from './components/StateView'
import { ToastProvider, useToast } from './components/Toast'
import { AuthPage } from './features/auth/AuthPage'
import { ProgressPage } from './features/progress/ProgressPage'
import { ConfirmReminderView } from './features/reminders/ConfirmReminderView'
import { ReminderForm } from './features/reminders/ReminderForm'
import { RemindersPage } from './features/reminders/RemindersPage'
import { syncDevicePushLocale } from './features/reminders/pushNotifications'
import type { ReminderRule } from './features/reminders/reminders'
import { TaskForm } from './features/tasks/TaskForm'
import { TasksPage } from './features/tasks/TasksPage'
import type { TaskItem } from './features/tasks/tasks'
import { LanguageProvider, useI18n } from './lib/i18n'
import { supabase } from './lib/supabase'

type RouteState =
  | { kind: 'tab'; tab: MainTab }
  | { kind: 'reminder-form'; rule: ReminderRule | null }
  | { kind: 'confirm-reminder'; occurrenceId: string }
  | { kind: 'task-form'; task: TaskItem | null }

function parseUrlRoute(): RouteState {
  const params = new URLSearchParams(window.location.search)
  const confirmId = params.get('confirm')
  if (confirmId) {
    return { kind: 'confirm-reminder', occurrenceId: confirmId }
  }
  const tabParam = params.get('tab')
  const tab: MainTab =
    tabParam === 'tasks' || tabParam === 'progress' ? tabParam : 'reminders'
  return { kind: 'tab', tab }
}

function buildUrl(route: RouteState) {
  const params = new URLSearchParams()
  if (route.kind === 'confirm-reminder') {
    params.set('confirm', route.occurrenceId)
  } else if (route.kind === 'reminder-form') {
    params.set('tab', 'reminders')
    params.set('form', route.rule ? 'edit' : 'new')
  } else if (route.kind === 'task-form') {
    params.set('tab', 'tasks')
    params.set('form', route.task ? 'edit' : 'new')
  } else if (route.tab !== 'reminders') {
    params.set('tab', route.tab)
  }
  const query = params.toString()
  return query ? `${window.location.pathname}?${query}` : window.location.pathname
}

function AuthenticatedWorkspace({ userId }: { userId: string }) {
  const { dict } = useI18n()
  const { showToast } = useToast()
  const [route, setRoute] = useState<RouteState>(parseUrlRoute)
  const [dueCount, setDueCount] = useState(0)
  const [showPeaceBanner, setShowPeaceBanner] = useState(false)

  const navigate = useCallback((next: RouteState, replace = false) => {
    const url = buildUrl(next)
    if (replace) {
      window.history.replaceState(null, '', url)
    } else {
      window.history.pushState(null, '', url)
    }
    setRoute(next)
    window.scrollTo(0, 0)
  }, [])

  // Đồng bộ nút Back vật lý của điện thoại / trình duyệt để không bị thoát PWA khi đang ở màn hình con.
  useEffect(() => {
    function handlePopState() {
      setRoute(parseUrlRoute())
    }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  // Nhận thông điệp từ Service Worker khi người dùng chạm thông báo lúc ứng dụng đang mở sẵn.
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return
    function handleServiceWorkerMessage(event: MessageEvent) {
      const data = event.data as { type?: string; occurrenceId?: string } | null
      if (data?.type === 'OPEN_CONFIRM' && data.occurrenceId) {
        navigate({ kind: 'confirm-reminder', occurrenceId: data.occurrenceId })
      }
    }
    navigator.serviceWorker.addEventListener('message', handleServiceWorkerMessage)
    return () => navigator.serviceWorker.removeEventListener('message', handleServiceWorkerMessage)
  }, [navigate])

  async function handleSignOut() {
    const result = await supabase.auth.signOut({ scope: 'local' })
    if (result.error) {
      showToast(result.error.message)
    }
  }

  const isSubScreen = route.kind !== 'tab'
  const activeTab: MainTab | undefined = route.kind === 'tab' ? route.tab : undefined

  function handleBackFromSubScreen() {
    if (route.kind === 'task-form') {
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
      onSignOut={handleSignOut}
      dueCount={dueCount}
    >
      {route.kind === 'reminder-form' && (
        <ReminderForm
          initialRule={route.rule}
          onCancel={handleBackFromSubScreen}
          onSaved={() => {
            showToast(dict.reminders.saveSuccess)
            navigate({ kind: 'tab', tab: 'reminders' }, true)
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
            }
            navigate({ kind: 'tab', tab: 'reminders' }, true)
          }}
        />
      )}

      {route.kind === 'task-form' && (
        <TaskForm
          initialTask={route.task}
          onCancel={handleBackFromSubScreen}
          onSaved={() => {
            showToast(dict.tasks.saveSuccess)
            navigate({ kind: 'tab', tab: 'tasks' }, true)
          }}
        />
      )}

      {route.kind === 'tab' && route.tab === 'reminders' && (
        <RemindersPage
          userId={userId}
          showPeaceBanner={showPeaceBanner}
          onDueCountChange={setDueCount}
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
          userId={userId}
          onOpenCreate={() => navigate({ kind: 'task-form', task: null })}
          onOpenEdit={task => navigate({ kind: 'task-form', task })}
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

  return <AuthenticatedWorkspace key={session.user.id} userId={session.user.id} />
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
