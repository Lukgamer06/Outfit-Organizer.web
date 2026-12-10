import { Badge } from '@/components/common'
import type { Item } from '@/types'

export interface ItemCardProps {
  item: Item
  onSelect: (item: Item) => void
  onDelete: (item: Item) => void
}

export const ItemCard = ({ item, onSelect }: ItemCardProps) => {
  const displayName = item.name || item.category
  const categoryNames: Partial<Record<Item['category'], string>> = {
    Top: 'Top',
    Bottom: 'Bottom',
    Dress: 'Vestido',
    Footwear: 'Calzado',
    Accessory: 'Accesorio',
    Outerwear: 'Abrigo',
  }

  return (
    <article className="wardrobe-item-card">
      <button
        aria-label={`Edit ${displayName}`}
        className="wardrobe-item-card__select"
        onClick={() => onSelect(item)}
        type="button"
      >
        {item.imageUrl ? (
          <img
            alt={displayName}
            className="wardrobe-item-card__image"
            src={item.imageUrl}
          />
        ) : (
          <span
            aria-label={`${displayName}, sin imagen`}
            className="wardrobe-item-card__placeholder"
            role="img"
          />
        )}
        <span className="wardrobe-item-card__details">
          <Badge>{categoryNames[item.category]}</Badge>
          {item.name && (
            <span className="wardrobe-item-card__name">{item.name}</span>
          )}
        </span>
      </button>
    </article>
  )
}
