import { useId } from 'react'
import type { InputHTMLAttributes } from 'react'

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string
  error?: string
}

export const Input = ({
  className,
  error,
  id,
  label,
  'aria-describedby': describedBy,
  'aria-invalid': ariaInvalid,
  ...props
}: InputProps) => {
  const generatedId = useId()
  const inputId = id ?? generatedId
  const errorId = error ? `${inputId}-error` : undefined
  const inputDescription = [describedBy, errorId].filter(Boolean).join(' ')

  return (
    <div className="ui-field">
      {label && <label htmlFor={inputId}>{label}</label>}
      <input
        {...props}
        aria-describedby={inputDescription || undefined}
        aria-invalid={error ? true : ariaInvalid}
        className={['ui-input', className].filter(Boolean).join(' ')}
        id={inputId}
      />
      {error && (
        <span className="ui-field__error" id={errorId} role="alert">
          {error}
        </span>
      )}
    </div>
  )
}
