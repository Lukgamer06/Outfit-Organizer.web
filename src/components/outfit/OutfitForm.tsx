import { useId, useState } from 'react'
import { OutfitBoard } from '@/components/board/OutfitBoard'
import { Button, Input, ItemImage } from '@/components/common'
import { useOutfitStore } from '@/stores/outfitStore'
import { useWardrobeStore } from '@/stores/wardrobeStore'
import type { Item, Outfit } from '@/types'

export interface OutfitFormProps {
  initialOutfit?: Outfit
  initialItemIds?: string[]
  onSuccess: () => void
  onCancel?: () => void
}

export const OutfitForm = ({
  initialOutfit,
  initialItemIds,
  onSuccess,
  onCancel,
}: OutfitFormProps) => {
  const items: Item[] = useWardrobeStore((s) => s.items)
  const createOutfit = useOutfitStore((s) => s.createOutfit)
  const updateOutfit = useOutfitStore((s) => s.updateOutfit)

  const [name, setName] = useState(initialOutfit?.name ?? '')
  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    new Set(initialItemIds ?? []),
  )
  const [nameError, setNameError] = useState('')
  const [itemsError, setItemsError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const legendId = useId()

  const selectedItems = items.filter((item) => selectedIds.has(item.id))

  const toggleItem = (itemId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(itemId)) {
        next.delete(itemId)
      } else {
        next.add(itemId)
      }
      return next
    })
    setItemsError('')
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    let valid = true

    if (name.trim().length === 0) {
      setNameError('Outfit name must contain at least one character.')
      valid = false
    } else {
      setNameError('')
    }

    if (selectedIds.size === 0) {
      setItemsError('An outfit must contain at least one item.')
      valid = false
    } else {
      setItemsError('')
    }

    if (!valid) return

    setSubmitting(true)
    try {
      if (initialOutfit) {
        await updateOutfit(
          initialOutfit.id,
          { name: name.trim() },
          [...selectedIds],
        )
      } else {
        await createOutfit(
          { name: name.trim(), isFavorite: false },
          [...selectedIds],
        )
      }
      onSuccess()
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form className="outfit-form" onSubmit={(e) => void handleSubmit(e)}>
      <Input
        error={nameError || undefined}
        label="Outfit name"
        minLength={1}
        onChange={(e) => {
          setName(e.target.value)
          if (nameError) setNameError('')
        }}
        required
        value={name}
      />

      <fieldset
        aria-describedby={itemsError ? `${legendId}-error` : undefined}
        className="outfit-form__item-selector"
      >
        <legend id={legendId}>Items</legend>
        {items.map((item) => {
          const label = item.name || `${item.category} item`
          const optionId = `outfit-item-${item.id}`
          return (
            <label className="outfit-form__item-option" key={item.id}>
              <input
                checked={selectedIds.has(item.id)}
                id={optionId}
                onChange={() => toggleItem(item.id)}
                type="checkbox"
              />
              <ItemImage
                alt={label}
                className="outfit-form__item-thumb"
                item={item}
              />
              <span className="outfit-form__item-label">{label}</span>
            </label>
          )
        })}
      </fieldset>

      {itemsError && (
        <p id={`${legendId}-error`} role="alert">
          {itemsError}
        </p>
      )}

      {selectedItems.length > 0 && (
        <div className="outfit-form__preview">
          <OutfitBoard height={280} items={selectedItems} width={280} />
        </div>
      )}

      <div className="outfit-form__actions">
        <Button disabled={submitting} type="submit">
          {submitting
            ? initialOutfit
              ? 'Saving…'
              : 'Creating…'
            : initialOutfit
              ? 'Save outfit'
              : 'Create outfit'}
        </Button>
        {onCancel && (
          <Button disabled={submitting} onClick={onCancel} type="button">
            Cancel
          </Button>
        )}
      </div>
    </form>
  )
}
