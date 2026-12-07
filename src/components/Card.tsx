import type { HTMLAttributes, ReactNode } from 'react'

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  tone?: 'default' | 'success' | 'subtle'
  children: ReactNode
}

export function Card({ tone = 'default', className = '', children, ...rest }: CardProps) {
  const classes = ['card', tone !== 'default' ? `card-${tone}` : '', className]
    .filter(Boolean)
    .join(' ')

  return (
    <div className={classes} {...rest}>
      {children}
    </div>
  )
}
