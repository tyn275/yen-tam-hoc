import type { ButtonHTMLAttributes, ReactNode } from 'react'

export type ButtonVariant = 'primary' | 'success' | 'secondary' | 'danger' | 'link' | 'chip'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  active?: boolean
  busy?: boolean
  fullWidth?: boolean
  children: ReactNode
}

export function Button({
  variant = 'secondary',
  active,
  busy = false,
  fullWidth = false,
  className = '',
  disabled,
  type = 'button',
  children,
  ...rest
}: ButtonProps) {
  const classes = [
    'btn',
    `btn-${variant}`,
    active ? 'is-active' : '',
    fullWidth ? 'btn-full' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <button
      type={type}
      className={classes}
      aria-pressed={active}
      disabled={disabled || busy}
      {...rest}
    >
      {busy ? '…' : children}
    </button>
  )
}
