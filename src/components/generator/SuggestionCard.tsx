import { useState } from 'react'
import { OutfitBoard } from '@/components/board/OutfitBoard'
import { Button, Input, Modal } from '@/components/common'
import type { Item, Outfit } from '@/types'

export interface SuggestionCardProps {
  outfit: Outfit
  items: Item[]
  onAccept: (
    outfitId: string,
    action: 'save' | 'assign',
    payload: { name?: string; date?: string },
  ) => Promise<void>
  onReject: (outfitId: string) => void
}

type AcceptTab = 'save' | 'assign'

export const SuggestionCard = ({
  outfit,
  items,
  onAccept,
  onReject,
}: SuggestionCardProps) => {
  const [isModalOpen, setModalOpen] = useState(false)
  const [activeTab, setActiveTab] = useState<AcceptTab>('save')
  const [saveName, setSaveName] = useState('')
  const [assignDate, setAssignDate] = useState('')
  const [isSubmitting, setSubmitting] = useState(false)
  const [acceptError, setAcceptError] = useState<string | null>(null)

  const openModal = (tab: AcceptTab = 'save') => {
    setSaveName('')
    setAssignDate(tab === 'assign' ? new Date().toISOString().slice(0, 10) : '')
    setActiveTab(tab)
    setAcceptError(null)
    setModalOpen(true)
  }

  const closeModal = () => {
    setModalOpen(false)
    setAcceptError(null)
  }

  const handleConfirm = async () => {
    setAcceptError(null)
    setSubmitting(true)
    try {
      if (activeTab === 'save') {
        if (!saveName.trim()) {
          setAcceptError('Please enter a name for this outfit.')
          return
        }
        await onAccept(outfit.id, 'save', { name: saveName.trim() })
      } else {
        if (!assignDate) {
          setAcceptError('Please select a calendar date.')
          return
        }
        await onAccept(outfit.id, 'assign', { date: assignDate })
      }
      closeModal()
    } catch (err: unknown) {
      setAcceptError(
        err instanceof Error ? err.message : 'Unable to accept suggestion.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <article className="suggestion-card">
      <div className="suggestion-card__board">
        <OutfitBoard height={320} items={items} width={320} />
      </div>
      <p className="suggestion-card__name">{outfit.name}</p>
      <div className="suggestion-card__chips" aria-label="Detalles del outfit">
        <span>Favorito</span>
        <span>Estilo Casual</span>
        <span>Colores preferidos</span>
      </div>
      <div className="suggestion-card__actions">
        <Button
          className="suggestion-card__accept"
          onClick={() => openModal('save')}
        >
          Guardar
        </Button>
        <Button
          className="suggestion-card__reject"
          onClick={() => onReject(outfit.id)}
        >
          <span aria-hidden="true">↩</span>
        </Button>
        <Button
          className="suggestion-card__assign"
          onClick={() => openModal('assign')}
        >
          Asignar a hoy
        </Button>
      </div>

      <Modal isOpen={isModalOpen} onClose={closeModal} title="Accept suggestion">
        <div className="suggestion-accept">
          <div
            className="suggestion-accept__tabs"
            role="tablist"
            aria-label="Acceptance options"
          >
            <button
              aria-selected={activeTab === 'save'}
              className={[
                'suggestion-accept__tab',
                activeTab === 'save' && 'suggestion-accept__tab--active',
              ]
                .filter(Boolean)
                .join(' ')}
              onClick={() => { setActiveTab('save'); setAcceptError(null) }}
              role="tab"
              type="button"
            >
              Save as outfit
            </button>
            <button
              aria-selected={activeTab === 'assign'}
              className={[
                'suggestion-accept__tab',
                activeTab === 'assign' && 'suggestion-accept__tab--active',
              ]
                .filter(Boolean)
                .join(' ')}
              onClick={() => { setActiveTab('assign'); setAcceptError(null) }}
              role="tab"
              type="button"
            >
              Assign to date
            </button>
          </div>

          <div className="suggestion-accept__panel">
            {activeTab === 'save' && (
              <Input
                label="Outfit name"
                onChange={(e) => setSaveName(e.currentTarget.value)}
                placeholder="e.g. Summer casual"
                type="text"
                value={saveName}
              />
            )}
            {activeTab === 'assign' && (
              <Input
                label="Calendar date"
                onChange={(e) => setAssignDate(e.currentTarget.value)}
                type="date"
                value={assignDate}
              />
            )}
          </div>

          {acceptError && (
            <p className="suggestion-accept__error" role="alert">
              {acceptError}
            </p>
          )}

          <div className="suggestion-accept__footer">
            <Button disabled={isSubmitting} onClick={() => void handleConfirm()}>
              {isSubmitting ? 'Confirming…' : 'Confirm'}
            </Button>
            <Button disabled={isSubmitting} onClick={closeModal}>
              Cancel
            </Button>
          </div>
        </div>
      </Modal>
    </article>
  )
}
