import { useEffect, useId, useRef } from 'react'
import type { MouseEvent, ReactNode } from 'react'
import { Button } from './Button'

export interface ModalProps {
  isOpen: boolean
  onClose: () => void
  title: string
  children: ReactNode
}

export const Modal = ({ isOpen, onClose, title, children }: ModalProps) => {
  const titleId = useId()
  const dialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!isOpen || !dialog) return
    if (!dialog.open) {
      dialog.showModal()
    }

    return () => {
      if (dialog.open) {
        dialog.close()
      }
    }
  }, [isOpen])

  if (!isOpen) return null

  const handleDialogClick = (event: MouseEvent<HTMLDialogElement>) => {
    if (event.target === event.currentTarget) {
      onClose()
    }
  }

  return (
    <dialog
      aria-labelledby={titleId}
      aria-modal="true"
      className="ui-modal"
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={handleDialogClick}
      ref={dialogRef}
      role="dialog"
    >
      <header className="ui-modal__header">
        <h2 className="ui-modal__title" id={titleId}>
          {title}
        </h2>
        <Button
          aria-label="Close dialog"
          className="ui-modal__close"
          onClick={onClose}
        >
          Close
        </Button>
      </header>
      <div className="ui-modal__content">{children}</div>
    </dialog>
  )
}
