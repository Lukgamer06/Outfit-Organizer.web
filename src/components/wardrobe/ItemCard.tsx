import type { Item } from '@/types'
import { Badge, ItemImage } from '@/components/common'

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
  const colorNames: Partial<Record<Item['primaryColor'], string>> = {
    Black: 'Negro',
    White: 'Blanco',
    Gray: 'Gris',
    Blue: 'Azul',
    Red: 'Rojo',
    Green: 'Verde',
    Brown: 'Marrón',
    Beige: 'Beige',
    Pink: 'Rosa',
    Purple: 'Morado',
    Yellow: 'Amarillo',
    Orange: 'Naranja',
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
          <ItemImage
            alt={displayName}
            className="wardrobe-item-card__image"
            item={item}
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
          <span className="wardrobe-item-card__meta">
            {colorNames[item.primaryColor]} · {item.minTemp}–{item.maxTemp}°
          </span>
        </span>
      </button>
    </article>
  )
}
