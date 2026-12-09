import type { ButtonHTMLAttributes } from 'react'

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement>

export const Button = ({
  className,
  type = 'button',
  ...props
}: ButtonProps) => (
  <button
    {...props}
    className={['ui-button', className].filter(Boolean).join(' ')}
    type={type}
  />
)
