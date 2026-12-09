import { create } from 'zustand'
import { db } from '@/db/dexie'
import { syncService } from '@/services/syncService'
import { useAuthStore } from '@/stores/authStore'
import type { Outfit, OutfitFeedback } from '@/types'

type NewOutfit = Omit<
  Outfit,
  'id' | 'userId' | 'createdAt' | 'updatedAt' | 'syncStatus'
>

interface OutfitState {
  outfits: Outfit[]
  rejectedInSession: Set<string>
  loadOutfits(): Promise<void>
  createOutfit(draft: NewOutfit, itemIds: string[]): Promise<Outfit>
  updateOutfit(
    id: string,
    patch: Partial<Outfit>,
    itemIds?: string[],
  ): Promise<void>
  deleteOutfit(id: string): Promise<void>
  toggleFavorite(id: string): Promise<void>
  clearRejectedSession(): void
  submitFeedback(outfitId: string, positive: boolean): Promise<void>
}

const getAuthenticatedUserId = (): string => {
  const userId = useAuthStore.getState().session?.user.id
  if (!userId) {
    throw new Error('An authenticated session is required for outfit access.')
  }
  return userId
}

const validateName = (name: string): void => {
  if (typeof name !== 'string' || name.length === 0) {
    throw new Error('Outfit name must contain at least one character.')
  }
}

const uniqueItemIds = (itemIds: string[]): string[] => [...new Set(itemIds)]

const validateItems = async (
  itemIds: string[],
  userId: string,
): Promise<void> => {
  if (itemIds.length === 0) {
    throw new Error('An outfit must contain at least one item.')
  }

  const items = await db.items.bulkGet(itemIds)
  if (
    items.length !== itemIds.length ||
    items.some((item) => !item || item.userId !== userId)
  ) {
    throw new Error('Outfits can only contain items in the user wardrobe.')
  }
}

const saveOutfit = async (outfit: Outfit): Promise<Outfit> => {
  await syncService.writeOutfit(outfit)
  const persistedOutfit = await db.outfits.get(outfit.id)
  if (!persistedOutfit) {
    throw new Error('Outfit was not persisted to the local wardrobe.')
  }

  const outfits = useOutfitStore
    .getState()
    .outfits.filter((current) => current.id !== outfit.id)
  useOutfitStore.setState({
    outfits: [...outfits, persistedOutfit],
  })
  return persistedOutfit
}

export const useOutfitStore = create<OutfitState>()((set, get) => ({
  outfits: [],
  rejectedInSession: new Set<string>(),

  async loadOutfits() {
    const userId = getAuthenticatedUserId()
    const outfits = await db.outfits.where('userId').equals(userId).toArray()
    if (useAuthStore.getState().session?.user.id !== userId) {
      return
    }
    set({ outfits })
  },

  async createOutfit(draft, itemIds) {
    const userId = getAuthenticatedUserId()
    const selectedItemIds = uniqueItemIds(itemIds)
    validateName(draft.name)
    const now = new Date().toISOString()

    const outfit: Outfit = {
      ...draft,
      id: crypto.randomUUID(),
      userId,
      createdAt: now,
      updatedAt: now,
      syncStatus: 'pending',
    }

    await db.transaction(
      'rw',
      db.items,
      db.outfits,
      db.outfitItems,
      async () => {
        await validateItems(selectedItemIds, userId)
        await db.outfits.add(outfit)
        await db.outfitItems.bulkAdd(
          selectedItemIds.map((itemId) => ({
            outfitId: outfit.id,
            itemId,
          })),
        )
      },
    )

    return saveOutfit(outfit)
  },

  async updateOutfit(id, patch, itemIds) {
    const userId = getAuthenticatedUserId()
    const outfit = await db.transaction(
      'rw',
      db.items,
      db.outfits,
      db.outfitItems,
      async () => {
        const existingOutfit = await db.outfits.get(id)
        if (!existingOutfit || existingOutfit.userId !== userId) {
          throw new Error(`Cannot update missing outfit: ${id}`)
        }

        const selectedItemIds =
          itemIds === undefined
            ? (await db.outfitItems.where('outfitId').equals(id).toArray()).map(
                ({ itemId }) => itemId,
              )
            : uniqueItemIds(itemIds)
        await validateItems(selectedItemIds, userId)

        const updatedOutfit: Outfit = {
          ...existingOutfit,
          ...patch,
          id: existingOutfit.id,
          userId: existingOutfit.userId,
          createdAt: existingOutfit.createdAt,
          updatedAt: new Date().toISOString(),
          syncStatus: 'pending',
        }
        validateName(updatedOutfit.name)

        await db.outfits.put(updatedOutfit)
        await db.outfitItems.where('outfitId').equals(id).delete()
        await db.outfitItems.bulkAdd(
          selectedItemIds.map((itemId) => ({
            outfitId: id,
            itemId,
          })),
        )
        return updatedOutfit
      },
    )

    await saveOutfit(outfit)
  },

  async deleteOutfit(id) {
    const userId = getAuthenticatedUserId()
    await db.transaction(
      'rw',
      db.outfits,
      db.outfitItems,
      db.assignments,
      async () => {
        const outfit = await db.outfits.get(id)
        if (!outfit || outfit.userId !== userId) {
          throw new Error(`Cannot delete missing outfit: ${id}`)
        }

        await db.outfitItems.where('outfitId').equals(id).delete()
        await db.assignments.where('outfitId').equals(id).delete()
        await db.outfits.delete(id)
      },
    )

    set({
      outfits: get().outfits.filter((outfit) => outfit.id !== id),
      rejectedInSession: new Set(
        [...get().rejectedInSession].filter((rejectedId) => rejectedId !== id),
      ),
    })
    await syncService.deleteEntity('outfits', id)
  },

  async toggleFavorite(id) {
    const userId = getAuthenticatedUserId()
    const outfit = await db.outfits.get(id)
    if (!outfit || outfit.userId !== userId) {
      throw new Error(`Cannot update missing outfit: ${id}`)
    }

    await get().updateOutfit(id, { isFavorite: !outfit.isFavorite })
  },

  clearRejectedSession() {
    set({ rejectedInSession: new Set<string>() })
  },

  async submitFeedback(outfitId, positive) {
    const userId = getAuthenticatedUserId()
    const feedback: OutfitFeedback = {
      id: crypto.randomUUID(),
      userId,
      outfitId,
      feedback: positive,
      createdAt: new Date().toISOString(),
      syncStatus: 'pending',
    }
    await syncService.writeFeedback(feedback)
  },
}))
