import type { ReactNode } from 'react'

export type AlertTone = 'info' | 'success' | 'warning' | 'error'

export function InlineAlert({
  tone = 'warning',
  children,
}: {
  tone?: AlertTone
  children: ReactNode
}) {
  const role = tone === 'error' || tone === 'warning' ? 'alert' : 'status'
  return (
    <div role={role} className={`inline-alert inline-alert-${tone}`}>
      {children}
    </div>
  )
}
