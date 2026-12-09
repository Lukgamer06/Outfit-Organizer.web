import type { Item, Outfit } from '@/types'
import { OutfitCard } from './OutfitCard'

export interface OutfitGridProps {
  outfits: Outfit[]
  /** Maps outfitId → array of itemIds belonging to that outfit */
  outfitItemsMap: Map<string, string[]>
  allItems: Item[]
  onSelect: (outfit: Outfit) => void
}

export const OutfitGrid = ({
  outfits,
  outfitItemsMap,
  allItems,
  onSelect,
}: OutfitGridProps) => {
  const itemById = new Map(allItems.map((item) => [item.id, item]))

  return (
    <div className="outfit-grid">
      {outfits.length === 0 ? (
        <p className="outfit-grid__empty">No outfits yet.</p>
      ) : (
        outfits.map((outfit) => {
          const itemIds = outfitItemsMap.get(outfit.id) ?? []
          const items = itemIds.flatMap((id) => {
            const item = itemById.get(id)
            return item ? [item] : []
          })

          return (
            <OutfitCard
              key={outfit.id}
              items={items}
              onSelect={onSelect}
              outfit={outfit}
            />
          )
        })
      )}
    </div>
  )
}
