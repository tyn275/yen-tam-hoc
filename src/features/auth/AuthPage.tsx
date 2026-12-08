import { RequiredMark } from '../../components/RequiredMark'
import { useState, type FormEvent } from 'react'
import { Button } from '../../components/Button'
import { Card } from '../../components/Card'
import { InlineAlert } from '../../components/InlineAlert'
import { useI18n } from '../../lib/i18n'
import { supabase } from '../../lib/supabase'
import { authErrorNotice, noticeTones, type Notice } from './notices'

type Field = 'full_name' | 'email' | 'password'
type Errors = Partial<Record<Field, Notice>>

export function AuthPage() {
  const { dict } = useI18n()
  const [register, setRegister] = useState(false)
  const [busy, setBusy] = useState(false)
  const [email, setEmail] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [errors, setErrors] = useState<Errors>({})
  const [message, setMessage] = useState<Notice | null>(null)

  function clearFieldError(field: Field) {
    setErrors(current => ({ ...current, [field]: undefined }))
    setMessage(null)
  }

  function renderFieldFeedback(field: Field) {
    const code = errors[field]
    if (!code) return null
    return (
      <small className="field-error" id={`${field}-error`}>
        {dict.auth.notices[code]}
      </small>
    )
  }

  function fieldAttributes(field: Field) {
    return {
      name: field,
      required: true,
      'aria-invalid': Boolean(errors[field]),
      'aria-describedby': errors[field] ? `${field}-error` : undefined,
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const values = new FormData(form)
    const address = email.trim()
    const password = String(values.get('password') ?? '')
    const fullName = String(values.get('full_name') ?? '').trim()
    const invalid: Errors = {}

    if (register && !fullName) invalid.full_name = 'name'
    if (!address || (form.elements.namedItem('email') as HTMLInputElement).validity.typeMismatch) {
      invalid.email = 'email'
    }
    if (!password) invalid.password = 'password'
    else if (register && password.length < 6) invalid.password = 'short'

    setMessage(null)
    setErrors(invalid)
    const first = Object.keys(invalid)[0]
    if (first) {
      ;(form.elements.namedItem(first) as HTMLInputElement).focus()
      return
    }

    setBusy(true)
    try {
      if (register) {
        const { data, error } = await supabase.auth.signUp({
          email: address,
          password,
          options: {
            emailRedirectTo: window.location.origin,
            data: { full_name: fullName },
          },
        })
        if (error) throw error
        if (!data.session) {
          setRegister(false)
          setConfirmation(address)
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: address, password })
        if (error) throw error
      }
    } catch (error) {
      const code = authErrorNotice(error)
      const field = code === 'email' ? 'email' : code === 'weak_password' ? 'password' : null
      if (field) {
        setErrors({ [field]: code })
        ;(form.elements.namedItem(field) as HTMLInputElement).focus()
      } else {
        setMessage(code)
      }
    } finally {
      setBusy(false)
    }
  }

  const title = register ? dict.auth.registerTitle : dict.auth.loginTitle

  return (
    <>
      <div className="hero-header">
        <div className="hero-art" aria-hidden="true">
          🌱
        </div>
        <h1>{dict.app.name}</h1>
        <p>{dict.app.tagline}</p>
      </div>

      {confirmation ? (
        <Card className="stack">
          <h2>{dict.auth.checkEmailTitle}</h2>
          <p role="status">
            {dict.auth.checkEmailSentTo} <strong>{confirmation}</strong>
          </p>
          <p>{dict.auth.checkEmailHint}</p>
          <Button variant="primary" fullWidth onClick={() => setConfirmation('')}>
            {dict.auth.backToLogin}
          </Button>
        </Card>
      ) : (
        <form key={String(register)} noValidate onSubmit={handleSubmit}>
          <Card className="stack">
            <h2>{title}</h2>

            {register && (
              <label className="field-label">
                <span>{dict.auth.fullName}<RequiredMark /></span>
                <input
                  {...fieldAttributes('full_name')}
                  autoComplete="name"
                  maxLength={120}
                  onChange={() => clearFieldError('full_name')}
                />
                {renderFieldFeedback('full_name')}
              </label>
            )}

            <label className="field-label">
              <span>{dict.auth.email}<RequiredMark /></span>
              <input
                {...fieldAttributes('email')}
                type="email"
                autoComplete="email"
                value={email}
                onChange={event => {
                  setEmail(event.target.value)
                  clearFieldError('email')
                }}
              />
              {renderFieldFeedback('email')}
            </label>

            <label className="field-label">
              <span>{dict.auth.password}<RequiredMark /></span>
              <input
                {...fieldAttributes('password')}
                type="password"
                autoComplete={register ? 'new-password' : 'current-password'}
                onChange={() => clearFieldError('password')}
              />
              {renderFieldFeedback('password')}
            </label>

            {message && (
              <div className="auth-feedback">
                <InlineAlert tone={noticeTones[message]}>{dict.auth.notices[message]}</InlineAlert>
              </div>
            )}

            <Button type="submit" variant="primary" fullWidth busy={busy}>
              {title}
            </Button>

            <Button
              variant="link"
              fullWidth
              disabled={busy}
              onClick={() => {
                setRegister(!register)
                setErrors({})
                setMessage(null)
              }}
            >
              {register ? dict.auth.switchToLogin : dict.auth.switchToRegister}
            </Button>
          </Card>
        </form>
      )}
    </>
  )
}
