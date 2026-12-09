import { RequiredMark } from '../../components/RequiredMark'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { User } from '@supabase/supabase-js'
import { useI18n } from '../../lib/i18n'
import { supabase } from '../../lib/supabase'
import { DEVICE_PUSH_CHANGED, disableDevicePush, enableDevicePush, inspectDevicePushStatus, isIosWithoutStandalone, type PushUiStatus } from '../reminders/pushNotifications'

export function AccountMenu({ user, onSignOut }: { user: User; onSignOut: () => void }) {
  const { dict, language } = useI18n()
  const text = dict.account
  const [open, setOpen] = useState(false)
  const [dismissed, setDismissed] = useState(false)
  const [status, setStatus] = useState<PushUiStatus>('loading')
  const [busy, setBusy] = useState(false)
  const [pushError, setPushError] = useState(false)
  const [name, setName] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState(false)
  const [showHelp, setShowHelp] = useState(false)
  const host = useRef<HTMLDivElement>(null)
  const avatar = useRef<HTMLButtonElement>(null)
  const profile = useRef<HTMLDialogElement>(null)
  const fullName = String(user.user_metadata?.full_name ?? '').trim()
  const words = (fullName || user.email?.split('@')[0] || 'U').split(/\s+/u)
  const initials = (words.length > 1 ? words[0][0] + words[words.length-1][0] : Array.from(words[0])[0]).toLocaleUpperCase()
  const enabled = status === 'enabled'
  const guidance = isIosWithoutStandalone() ? dict.app.installHintIos
    : status === 'denied' ? dict.reminders.pushDenied : status === 'missing_key' ? dict.reminders.pushMissingKey
    : status === 'unsupported' ? dict.reminders.pushUnsupported : ''

  useEffect(() => {
    let active = true
    let version = 0
    async function refresh() {
      const id = ++version
      try {
        const next = await inspectDevicePushStatus()
        if (active && id === version) { setStatus(next); setPushError(false) }
      } catch { if (active && id === version) setPushError(true) }
    }
    if (busy) return
    void refresh()
    window.addEventListener('focus', refresh)
    window.addEventListener(DEVICE_PUSH_CHANGED, refresh)
    return () => {
      active = false
      window.removeEventListener('focus', refresh)
      window.removeEventListener(DEVICE_PUSH_CHANGED, refresh)
    }
  }, [busy, open, user.id])

  useEffect(() => {
    if (!open) return
    function outside(event: PointerEvent) {
      if (!host.current?.contains(event.target as Node)) setOpen(false)
    }
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') { setOpen(false); avatar.current?.focus() }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape) }
  }, [open])

  async function togglePush() {
    if (busy) return
    if (guidance && !enabled) { setShowHelp(true); return }
    setBusy(true)
    setPushError(false)
    try {
      const next = enabled ? await disableDevicePush() : await enableDevicePush(language)
      setStatus(next)
      setShowHelp(next === 'denied')
    } catch { setPushError(true) }
    finally { setBusy(false) }
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    if (saving || !name.trim()) return
    setSaving(true)
    setSaveError(false)
    try {
      const { error } = await supabase.auth.updateUser({ data: { full_name: name.trim() } })
      if (error) throw error
      profile.current?.close()
    } catch { setSaveError(true) }
    finally { setSaving(false) }
  }

  return <div className="account-area" ref={host}>
    <button className="account-avatar" ref={avatar} aria-label={text.title} aria-expanded={open} aria-controls="account-menu"
      onClick={() => { setOpen(!open); setDismissed(true); setShowHelp(false) }}><span>{initials}</span></button>
    {!dismissed && !enabled && status !== 'loading' && <div className="account-tip">
      <span>{text.hint}</span><button aria-label={text.dismiss} onClick={() => setDismissed(true)}>×</button>
    </div>}
    {open && <div id="account-menu" className="account-menu">
      <button className="account-item" onClick={() => {
        setName(fullName); setSaveError(false); setOpen(false); profile.current?.showModal()
      }}>{text.title}<span aria-hidden="true">›</span></button>
      <div className="account-push"><div><strong>{text.notifications}</strong>
        <small aria-live="polite">{status === 'loading' ? dict.app.loading : enabled ? text.allowed : text.disabled}</small></div>
        <button className={enabled ? 'turn-off' : 'turn-on'} disabled={busy || status === 'loading'} onClick={togglePush}>
          {enabled ? text.off : text.on}</button></div>
      {(pushError || (showHelp && guidance)) && <p role="status">{pushError ? text.pushError : guidance}</p>}
      <button className="account-item account-signout" disabled={busy} onClick={onSignOut}>{dict.app.signOut}</button>
    </div>}
    <dialog ref={profile} className="account-profile" aria-labelledby="account-title"
      onCancel={event => { if (saving) event.preventDefault() }} onClose={() => avatar.current?.focus()}>
      <form onSubmit={save} className="stack-sm"><h2 id="account-title">{text.title}</h2>
        <label className="field-label"><span>{text.name}<RequiredMark /></span><input required maxLength={120} autoComplete="name" value={name} onChange={e=>setName(e.target.value)} /></label>
        <div><small>{text.email}</small><p>{user.email}</p></div>
        {saveError && <p role="alert">{text.saveError}</p>}
        <div className="profile-actions"><button type="button" className="btn btn-secondary" disabled={saving} onClick={()=>profile.current?.close()}>{dict.app.cancel}</button>
          <button className="btn btn-primary" disabled={saving || !name.trim()}>{dict.app.save}</button></div>
      </form>
    </dialog>
  </div>
}
