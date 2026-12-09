import type { HTMLAttributes, ReactNode } from 'react'

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  children: ReactNode
}

export const Badge = ({ className, ...props }: BadgeProps) => (
  <span
    {...props}
    className={['ui-badge', className].filter(Boolean).join(' ')}
  />
)
