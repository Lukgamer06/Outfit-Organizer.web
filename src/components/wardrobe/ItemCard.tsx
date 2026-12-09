import { Badge, Button } from '@/components/common'
import type { Item } from '@/types'

export interface ItemCardProps {
  item: Item
  onSelect: (item: Item) => void
  onDelete: (item: Item) => void
}

export const ItemCard = ({ item, onSelect, onDelete }: ItemCardProps) => {
  const displayName = item.name || `${item.category} item`

  return (
    <article className="wardrobe-item-card">
      <button
        aria-label={`Edit ${displayName}`}
        className="wardrobe-item-card__select"
        onClick={() => onSelect(item)}
        type="button"
      >
        <img
          alt={displayName}
          className="wardrobe-item-card__image"
          src={item.imageUrl}
        />
        <span className="wardrobe-item-card__details">
          <Badge>{item.category}</Badge>
          {item.name && (
            <span className="wardrobe-item-card__name">{item.name}</span>
          )}
        </span>
      </button>
      <Button
        aria-label={`Delete ${displayName}`}
        className="wardrobe-item-card__delete"
        onClick={() => onDelete(item)}
      >
        Delete
      </Button>
    </article>
  )
}
