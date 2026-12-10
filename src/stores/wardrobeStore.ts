import { create } from 'zustand'
import { db } from '@/db/dexie'
import { syncService } from '@/services/syncService'
import {
  captureAccountScope,
  isAccountScopeActive,
} from '@/stores/accountScope'
import type {
  ColorTag,
  Item,
  ItemImageSource,
  ItemCategory,
  StyleTag,
  WeatherWeight,
} from '@/types'

export interface FilterState {
  categories: ItemCategory[]
  colors: ColorTag[]
  styleTags: StyleTag[]
  weatherWeights: WeatherWeight[]
}

export type WardrobeSortKey = 'createdAt' | 'updatedAt' | 'category'
export type NewItem = Omit<
  Item,
  'id' | 'userId' | 'createdAt' | 'updatedAt' | 'syncStatus'
>
export type NewItemDraft = Omit<NewItem, 'imageUrl' | 'imageLocalKey'> & {
  image: ItemImageSource
}

interface WardrobeState {
  items: Item[]
  filters: FilterState
  sortKey: WardrobeSortKey
  hydrated: boolean
  filteredSortedItems: Item[]
  loadItems(): Promise<void>
  addItem(draft: NewItem | NewItemDraft): Promise<Item>
  updateItem(
    id: string,
    patch: Partial<Item>,
    image?: ItemImageSource,
  ): Promise<void>
  deleteItem(id: string): Promise<void>
  setFilters(filters: Partial<FilterState>): void
  setSortKey(key: WardrobeSortKey): void
}

const itemCategories: ReadonlySet<string> = new Set([
  'Top',
  'Bottom',
  'Dress',
  'Footwear',
  'Accessory',
  'Outerwear',
])

const supportedStyleTags: ReadonlySet<string> = new Set([
  'Casual',
  'Formal',
  'Sport',
  'Streetwear',
  'Business',
  'Party',
])

export const isSupportedItemCategory = (
  category: string,
): category is ItemCategory => itemCategories.has(category)

const emptyFilters = (): FilterState => ({
  categories: [],
  colors: [],
  styleTags: [],
  weatherWeights: [],
})

const validateItem = (
  item: Pick<Item, 'category' | 'styleTags' | 'minTemp' | 'maxTemp'>,
): void => {
  if (!isSupportedItemCategory(item.category)) {
    throw new Error(`Unsupported item category: ${item.category}`)
  }
  if (
    !Array.isArray(item.styleTags) ||
    item.styleTags.length === 0 ||
    item.styleTags.some((tag) => !supportedStyleTags.has(tag))
  ) {
    throw new Error('Items must have one or more supported style tags.')
  }
  if (item.minTemp > item.maxTemp) {
    throw new Error('Minimum temperature cannot exceed maximum temperature.')
  }
}

const filterAndSortItems = (
  items: Item[],
  filters: FilterState,
  sortKey: WardrobeSortKey,
): Item[] => {
  const filtered = items.filter(
    (item) =>
      (filters.categories.length === 0 ||
        filters.categories.includes(item.category)) &&
      (filters.colors.length === 0 ||
        filters.colors.includes(item.primaryColor)) &&
      (filters.styleTags.length === 0 ||
        filters.styleTags.some((tag) => item.styleTags.includes(tag))) &&
      (filters.weatherWeights.length === 0 ||
        filters.weatherWeights.includes(item.weatherWeight)),
  )

  return filtered.sort((left, right) => {
    if (sortKey === 'category') {
      return left.category.localeCompare(right.category)
    }
    return Date.parse(left[sortKey]) - Date.parse(right[sortKey])
  })
}

export const useWardrobeStore = create<WardrobeState>()((set, get) => ({
  items: [],
  filters: emptyFilters(),
  sortKey: 'createdAt',
  hydrated: false,
  filteredSortedItems: [],

  async loadItems() {
    const scope = captureAccountScope()
    const userId = scope.userId
    const items = await db.items.where('userId').equals(userId).toArray()
    if (!isAccountScopeActive(scope)) {
      return
    }
    const { filters, sortKey } = get()
    set({
      items,
      filteredSortedItems: filterAndSortItems(items, filters, sortKey),
      hydrated: true,
    })
  },

  async addItem(draft) {
    validateItem(draft)
    const scope = captureAccountScope()
    const userId = scope.userId
    const id = crypto.randomUUID()
    const draftWithImage =
      'image' in draft
        ? draft
        : { ...draft, image: { kind: 'url' as const, url: draft.imageUrl } }
    const { image, ...metadata } = draftWithImage
    const imageData =
      image.kind === 'file'
        ? await syncService.prepareItemImage(userId, id, image.file)
        : { imageUrl: image.url }
    const now = new Date().toISOString()
    const item: Item = {
      ...metadata,
      ...imageData,
      id,
      userId,
      createdAt: now,
      updatedAt: now,
      syncStatus: 'pending',
    }

    await syncService.writeItem(item)
    const persistedItem = await db.items.get(item.id)
    if (!persistedItem) {
      throw new Error('Item was not persisted to the local wardrobe.')
    }

    if (!isAccountScopeActive(scope)) {
      return persistedItem
    }
    const items = [...get().items, persistedItem]
    const { filters, sortKey } = get()
    set({
      items,
      filteredSortedItems: filterAndSortItems(items, filters, sortKey),
    })
    return persistedItem
  },

  async updateItem(id, patch, image) {
    const scope = captureAccountScope()
    const userId = scope.userId
    const existingItem = await db.items.get(id)
    if (!existingItem || existingItem.userId !== userId) {
      throw new Error(`Cannot update missing wardrobe item: ${id}`)
    }

    const itemWithMetadata: Item = {
      ...existingItem,
      ...patch,
      id: existingItem.id,
      userId: existingItem.userId,
      createdAt: existingItem.createdAt,
      updatedAt: new Date().toISOString(),
      syncStatus: 'pending',
    }
    validateItem(itemWithMetadata)
    const imageData = image
      ? image.kind === 'file'
        ? await syncService.prepareItemImage(userId, id, image.file)
        : { imageUrl: image.url, imageLocalKey: undefined }
      : {}
    const updatedItem: Item = { ...itemWithMetadata, ...imageData }

    await syncService.writeItem(updatedItem)
    const persistedItem = await db.items.get(id)
    if (!persistedItem) {
      throw new Error(`Updated wardrobe item could not be read: ${id}`)
    }

    const items = get().items.map((item) =>
      item.id === id ? persistedItem : item,
    )
    if (
      existingItem.imageLocalKey &&
      existingItem.imageLocalKey !== persistedItem.imageLocalKey
    ) {
      await db.imageBlobs.delete(existingItem.imageLocalKey)
    }
    if (!isAccountScopeActive(scope)) return
    const { filters, sortKey } = get()
    set({
      items,
      filteredSortedItems: filterAndSortItems(items, filters, sortKey),
    })
  },

  async deleteItem(id) {
    const scope = captureAccountScope()
    const userId = scope.userId
    let imageLocalKey: string | undefined
    await db.transaction(
      'rw',
      db.items,
      db.outfitItems,
      db.imageBlobs,
      db.pendingDeletes,
      async () => {
        const existingItem = await db.items.get(id)
        if (!existingItem || existingItem.userId !== userId) {
          throw new Error(`Cannot delete missing wardrobe item: ${id}`)
        }
        imageLocalKey = existingItem.imageLocalKey
        await db.outfitItems.where('itemId').equals(id).delete()
        if (existingItem.imageLocalKey) {
          await db.imageBlobs.delete(existingItem.imageLocalKey)
        }
        await db.items.delete(id)
        await db.pendingDeletes.put({
          table: 'items',
          id,
          imageLocalKey,
          deletedAt: new Date().toISOString(),
        })
      },
    )
    await syncService.deleteEntity('items', id, imageLocalKey)

    if (!isAccountScopeActive(scope)) return
    const items = get().items.filter((item) => item.id !== id)
    const { filters, sortKey } = get()
    set({
      items,
      filteredSortedItems: filterAndSortItems(items, filters, sortKey),
    })
  },

  setFilters(filters) {
    const currentState = get()
    const nextFilters = { ...currentState.filters, ...filters }
    set({
      filters: nextFilters,
      filteredSortedItems: filterAndSortItems(
        currentState.items,
        nextFilters,
        currentState.sortKey,
      ),
    })
  },

  setSortKey(sortKey) {
    const currentState = get()
    set({
      sortKey,
      filteredSortedItems: filterAndSortItems(
        currentState.items,
        currentState.filters,
        sortKey,
      ),
    })
  },
}))
