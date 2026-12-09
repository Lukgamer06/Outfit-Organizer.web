import type { Item } from '@/types'
import { OutfitBoard } from './OutfitBoard'

export interface BoardThumbnailProps {
  items: Item[]
  onRender?: (dataUrl: string) => void
}

export const BoardThumbnail = ({ items, onRender }: BoardThumbnailProps) => (
  <OutfitBoard height={160} items={items} onRender={onRender} width={160} />
)
