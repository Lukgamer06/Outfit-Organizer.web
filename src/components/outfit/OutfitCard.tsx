import { BoardThumbnail } from '@/components/board/BoardThumbnail'
import { useOutfitStore } from '@/stores/outfitStore'
import type { Item, Outfit } from '@/types'

export interface OutfitCardProps {
  outfit: Outfit
  items: Item[]
  onSelect: (outfit: Outfit) => void
}

export const OutfitCard = ({ outfit, items, onSelect }: OutfitCardProps) => {
  const toggleFavorite = useOutfitStore((s) => s.toggleFavorite)

  return (
    <article className="outfit-card">
      <button
        aria-label={`Edit outfit ${outfit.name}`}
        className="outfit-card__thumbnail"
        onClick={() => onSelect(outfit)}
        type="button"
      >
        <BoardThumbnail items={items} />
      </button>
      <div className="outfit-card__footer">
        <span className="outfit-card__name">{outfit.name}</span>
        <div className="outfit-card__actions">
          <button
            aria-label={
              outfit.isFavorite
                ? `Remove ${outfit.name} from favorites`
                : `Add ${outfit.name} to favorites`
            }
            aria-pressed={outfit.isFavorite}
            className="outfit-card__favorite"
            onClick={() => void toggleFavorite(outfit.id)}
            type="button"
          >
            {outfit.isFavorite ? '★' : '☆'}
          </button>
        </div>
      </div>
    </article>
  )
}
