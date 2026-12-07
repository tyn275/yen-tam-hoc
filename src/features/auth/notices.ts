import type { AlertTone } from '../../components/InlineAlert'
import type { Dictionary } from '../../lib/i18n'

export type Notice = keyof Dictionary['auth']['notices']

export const noticeTones: Record<Notice, AlertTone> = {
  invalid_credentials: 'error',
  email_not_confirmed: 'warning',
  confirmation: 'info',
  network: 'error',
  name: 'error',
  email: 'error',
  password: 'error',
  short: 'error',
  weak_password: 'error',
  rate: 'warning',
  exists: 'warning',
  unknown: 'error',
}

export function authErrorNotice(error: unknown): Notice {
  if (!error || typeof error !== 'object') return 'unknown'
  const code = 'code' in error ? error.code : undefined
  switch (code) {
    case 'invalid_credentials':
    case 'weak_password':
    case 'email_not_confirmed':
      return code
    case 'email_exists':
    case 'user_already_exists':
      return 'exists'
    case 'email_address_invalid':
      return 'email'
    case 'over_email_send_rate_limit':
    case 'over_request_rate_limit':
      return 'rate'
  }
  if (
    error instanceof TypeError ||
    ('name' in error &&
      error.name === 'AuthRetryableFetchError' &&
      'status' in error &&
      error.status === 0)
  ) {
    return 'network'
  }
  return 'unknown'
}
