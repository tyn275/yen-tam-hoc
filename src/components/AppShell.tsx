import type { ReactNode } from 'react'
import type { User } from '@supabase/supabase-js'
import { AccountMenu } from '../features/auth/AccountMenu'
import { LanguageSwitcher } from './LanguageSwitcher'
import { useI18n } from '../lib/i18n'

export type MainTab = 'reminders' | 'tasks' | 'progress'

export function AppShell({
  user,
  activeTab,
  onSelectTab,
  onBack,
  onSignOut,
  dueCount = 0,
  children,
}: {
  user?: User
  activeTab?: MainTab
  onSelectTab?: (tab: MainTab) => void
  onBack?: () => void
  onSignOut?: () => void
  dueCount?: number
  children: ReactNode
}) {
  const { dict } = useI18n()
  const showBottomNav = Boolean(activeTab && onSelectTab)

  return (
    <div className={`app-shell ${showBottomNav ? 'has-bottom-nav' : ''}`}>
      <header className="top-bar">
        <div className="top-bar-left">
          {onBack ? (
            <button type="button" className="back-btn" onClick={onBack}>
              <span aria-hidden="true">←</span> {dict.app.back}
            </button>
          ) : showBottomNav ? (
            <div className="brand-mini">
              <span aria-hidden="true">🌱</span>
              <strong>{dict.app.name}</strong>
            </div>
          ) : null}
        </div>
        <div className="top-bar-right">
          <LanguageSwitcher />
          {user && onSignOut && <div hidden={Boolean(onBack)}><AccountMenu user={user} onSignOut={onSignOut} /></div>}
        </div>
      </header>

      <main className="app-content">{children}</main>

      {showBottomNav && activeTab && onSelectTab && (
        <nav className="bottom-nav" aria-label={dict.nav.mainLabel}>
          <button
            type="button"
            className={`bottom-nav-item ${activeTab === 'reminders' ? 'is-active' : ''}`}
            aria-current={activeTab === 'reminders' ? 'page' : undefined}
            onClick={() => onSelectTab('reminders')}
          >
            <span className="bottom-nav-icon" aria-hidden="true">
              ⏰
              {dueCount > 0 && <span className="nav-badge">{dueCount}</span>}
            </span>
            <span>{dict.nav.reminders}</span>
          </button>

          <button
            type="button"
            className={`bottom-nav-item ${activeTab === 'tasks' ? 'is-active' : ''}`}
            aria-current={activeTab === 'tasks' ? 'page' : undefined}
            onClick={() => onSelectTab('tasks')}
          >
            <span className="bottom-nav-icon" aria-hidden="true">
              📝
            </span>
            <span>{dict.nav.tasks}</span>
          </button>

          <button
            type="button"
            className={`bottom-nav-item ${activeTab === 'progress' ? 'is-active' : ''}`}
            aria-current={activeTab === 'progress' ? 'page' : undefined}
            onClick={() => onSelectTab('progress')}
          >
            <span className="bottom-nav-icon" aria-hidden="true">
              📈
            </span>
            <span>{dict.nav.progress}</span>
          </button>
        </nav>
      )}
    </div>
  )
}
