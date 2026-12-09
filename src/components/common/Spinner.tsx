export interface SpinnerProps {
  label?: string
  className?: string
}

export const Spinner = ({ label = 'Loading', className }: SpinnerProps) => (
  <span
    aria-label={label}
    className={['ui-spinner', className].filter(Boolean).join(' ')}
    role="status"
  >
    <span aria-hidden="true" className="ui-spinner__indicator" />
  </span>
)
