import type { Item } from '@/types'
import { ItemCard } from './ItemCard'

export interface ItemGridProps {
  items: Item[]
  onSelect: (item: Item) => void
  onDelete: (item: Item) => void
}

export const ItemGrid = ({ items, onSelect, onDelete }: ItemGridProps) => (
  <section aria-label="Wardrobe items" className="wardrobe-grid">
    {items.map((item) => (
      <ItemCard
        item={item}
        key={item.id}
        onDelete={onDelete}
        onSelect={onSelect}
      />
    ))}
  </section>
)
