import Dexie from 'dexie'
import type { Table } from 'dexie'
import type {
  Item,
  Outfit,
  OutfitItem,
  OutfitAssignment,
  PreferenceProfile,
  OutfitFeedback,
  PendingDelete,
} from '../types'

class WardrobeDB extends Dexie {
  items!: Table<Item>
  outfits!: Table<Outfit>
  outfitItems!: Table<OutfitItem>
  assignments!: Table<OutfitAssignment>
  preferences!: Table<PreferenceProfile>
  imageBlobs!: Table<{ key: string; blob: Blob }>
  outfitFeedback!: Table<OutfitFeedback>
  pendingDeletes!: Table<PendingDelete, [string, string]>

  constructor() {
    super('WardrobeDB')
    this.version(1).stores({
      items: 'id, userId, category, updatedAt, syncStatus',
      outfits: 'id, userId, updatedAt, syncStatus',
      outfitItems: '[outfitId+itemId], outfitId, itemId',
      assignments: 'id, userId, date, outfitId, syncStatus',
      preferences: 'userId',
      imageBlobs: 'key',
      outfitFeedback: 'id, userId, outfitId, syncStatus',
    })
    this.version(2).stores({
      items: 'id, userId, category, updatedAt, syncStatus',
      outfits: 'id, userId, updatedAt, syncStatus',
      outfitItems: '[outfitId+itemId], outfitId, itemId',
      assignments: 'id, userId, date, outfitId, syncStatus',
      preferences: 'userId',
      imageBlobs: 'key',
      outfitFeedback: 'id, userId, outfitId, syncStatus',
      pendingDeletes: '[table+id]',
    })
  }
}

export const db = new WardrobeDB()
