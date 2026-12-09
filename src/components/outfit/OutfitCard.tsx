import { BoardThumbnail } from '@/components/board/BoardThumbnail'
import { Button } from '@/components/common'
import { useOutfitStore } from '@/stores/outfitStore'
import type { Item, Outfit } from '@/types'

export interface OutfitCardProps {
  outfit: Outfit
  items: Item[]
  onSelect: (outfit: Outfit) => void
}

export const OutfitCard = ({ outfit, items, onSelect }: OutfitCardProps) => {
  const toggleFavorite = useOutfitStore((s) => s.toggleFavorite)
  const deleteOutfit = useOutfitStore((s) => s.deleteOutfit)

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
          <Button
            aria-label={`Delete outfit ${outfit.name}`}
            onClick={() => void deleteOutfit(outfit.id)}
          >
            Delete
          </Button>
        </div>
      </div>
    </article>
  )
}
