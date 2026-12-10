import { db } from '@/db/dexie'
import { supabase } from '@/services/supabase'
import type {
  Item,
  Outfit,
  OutfitAssignment,
  OutfitFeedback,
  PreferenceProfile,
} from '@/types'

const itemImageBucket = 'wardrobe-item-images'

export interface PersistedItemImage {
  imageUrl: string
  imageLocalKey: string
}

export interface SyncService {
  flushPending(): Promise<void>
  startBackgroundSync(): void
  writeItem(item: Item): Promise<void>
  prepareItemImage(
    userId: string,
    itemId: string,
    blob: Blob,
  ): Promise<PersistedItemImage>
  writeOutfit(outfit: Outfit): Promise<void>
  writeAssignment(assignment: OutfitAssignment): Promise<void>
  deleteEntity(
    table: 'items' | 'outfits' | 'assignments',
    id: string,
    imageLocalKey?: string,
  ): Promise<void>
  writePreferences(profile: PreferenceProfile): Promise<void>
  writeFeedback(feedback: OutfitFeedback): Promise<void>
}

interface ItemRow {
  id: string
  user_id: string
  image_url: string
  category: Item['category']
  primary_color: Item['primaryColor']
  name: string | null
  style_tags: Item['styleTags']
  min_temp: number
  max_temp: number
  rain_suitable: boolean
  weather_weight: Item['weatherWeight']
  created_at: string
  updated_at: string
}

interface OutfitRow {
  id: string
  user_id: string
  name: string
  is_favorite: boolean
  created_at: string
  updated_at: string
}

interface OutfitItemRow {
  outfit_id: string
  item_id: string
}

interface AssignmentRow {
  id: string
  user_id: string
  date: string
  outfit_id: string
  created_at: string
}

interface FeedbackRow {
  id: string
  user_id: string
  outfit_id: string
  feedback: boolean
  created_at: string
}

interface PreferenceRow {
  user_id: string
  preferred_colors: PreferenceProfile['preferredColors']
  preferred_tags: PreferenceProfile['preferredStyleTags']
  updated_at: string
}

const delay = (milliseconds: number): Promise<void> =>
  new Promise((resolve) => {
    globalThis.setTimeout(resolve, milliseconds)
  })

const isOnline = (): boolean =>
  typeof navigator !== 'undefined' && navigator.onLine

class ItemImageCacheError extends Error {
  constructor(message: string, cause?: unknown) {
    super(message, { cause })
    this.name = 'ItemImageCacheError'
  }
}

const withRetry = async <T>(operation: () => Promise<T>): Promise<T> => {
  try {
    return await operation()
  } catch (firstError: unknown) {
    await delay(2000)
    try {
      return await operation()
    } catch (secondError: unknown) {
      throw secondError ?? firstError
    }
  }
}

const itemToRow = (item: Item): ItemRow => ({
  id: item.id,
  user_id: item.userId,
  image_url: item.imageUrl,
  category: item.category,
  primary_color: item.primaryColor,
  name: item.name ?? null,
  style_tags: item.styleTags,
  min_temp: item.minTemp,
  max_temp: item.maxTemp,
  rain_suitable: item.rainSuitable,
  weather_weight: item.weatherWeight,
  created_at: item.createdAt,
  updated_at: item.updatedAt,
})

const rowToItem = (row: ItemRow): Item => ({
  id: row.id,
  userId: row.user_id,
  imageUrl: row.image_url,
  category: row.category,
  primaryColor: row.primary_color,
  name: row.name ?? undefined,
  styleTags: row.style_tags,
  minTemp: row.min_temp,
  maxTemp: row.max_temp,
  rainSuitable: row.rain_suitable,
  weatherWeight: row.weather_weight,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  syncStatus: 'synced',
})

const outfitToRow = (outfit: Outfit): OutfitRow => ({
  id: outfit.id,
  user_id: outfit.userId,
  name: outfit.name,
  is_favorite: outfit.isFavorite,
  created_at: outfit.createdAt,
  updated_at: outfit.updatedAt,
})

const rowToOutfit = (row: OutfitRow): Outfit => ({
  id: row.id,
  userId: row.user_id,
  name: row.name,
  isFavorite: row.is_favorite,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  syncStatus: 'synced',
})

const assignmentToRow = (assignment: OutfitAssignment): AssignmentRow => ({
  id: assignment.id,
  user_id: assignment.userId,
  date: assignment.date,
  outfit_id: assignment.outfitId,
  created_at: assignment.createdAt,
})

const feedbackToRow = (feedback: OutfitFeedback): FeedbackRow => ({
  id: feedback.id,
  user_id: feedback.userId,
  outfit_id: feedback.outfitId,
  feedback: feedback.feedback,
  created_at: feedback.createdAt,
})

const preferencesToRow = (profile: PreferenceProfile): PreferenceRow => ({
  user_id: profile.userId,
  preferred_colors: profile.preferredColors,
  preferred_tags: profile.preferredStyleTags,
  updated_at: profile.updatedAt,
})

const rowToPreferences = (row: PreferenceRow): PreferenceProfile => ({
  userId: row.user_id,
  preferredColors: row.preferred_colors,
  preferredStyleTags: row.preferred_tags,
  updatedAt: row.updated_at,
  syncStatus: 'synced',
})

class SyncServiceImpl implements SyncService {
  private backgroundSyncStarted = false

  async prepareItemImage(
    userId: string,
    itemId: string,
    blob: Blob,
  ): Promise<PersistedItemImage> {
    const imageLocalKey = `${userId}/${itemId}`
    await db.imageBlobs.put({ key: imageLocalKey, blob })

    const { data } = supabase.storage
      .from(itemImageBucket)
      .getPublicUrl(imageLocalKey)
    return {
      imageUrl: data.publicUrl,
      imageLocalKey,
    }
  }

  async writeItem(item: Item): Promise<void> {
    const pendingItem: Item = { ...item, syncStatus: 'pending' }
    await db.items.put(pendingItem)
    if (isOnline()) {
      try {
        await this.syncItem(pendingItem)
      } catch {
        return
      }
    }
  }

  async writeOutfit(outfit: Outfit): Promise<void> {
    const pendingOutfit: Outfit = { ...outfit, syncStatus: 'pending' }
    await db.outfits.put(pendingOutfit)
    if (isOnline()) {
      try {
        await this.syncOutfit(pendingOutfit)
      } catch {
        return
      }
    }
  }

  async writeAssignment(assignment: OutfitAssignment): Promise<void> {
    const pendingAssignment: OutfitAssignment = {
      ...assignment,
      syncStatus: 'pending',
    }
    await db.assignments.put(pendingAssignment)
    if (isOnline()) {
      try {
        await this.syncAssignment(pendingAssignment)
      } catch {
        return
      }
    }
  }

  async writeFeedback(feedback: OutfitFeedback): Promise<void> {
    const pendingFeedback: OutfitFeedback = {
      ...feedback,
      syncStatus: 'pending',
    }
    await db.outfitFeedback.put(pendingFeedback)
    if (isOnline()) {
      try {
        await this.syncFeedback(pendingFeedback)
      } catch {
        return
      }
    }
  }

  async writePreferences(profile: PreferenceProfile): Promise<void> {
    const pendingProfile: PreferenceProfile = {
      ...profile,
      syncStatus: 'pending',
    }
    await db.preferences.put(pendingProfile)
    if (isOnline()) {
      try {
        await this.syncPreferences(pendingProfile)
      } catch {
        return
      }
    }
  }

  async deleteEntity(
    table: 'items' | 'outfits' | 'assignments',
    id: string,
    imageLocalKey?: string,
  ): Promise<void> {
    let queuedImageLocalKey: string | undefined
    let deletedAt = new Date().toISOString()
    await db.transaction(
      'rw',
      db.items,
      db.outfits,
      db.assignments,
      db.pendingDeletes,
      async () => {
        if (table === 'items') {
          await db.items.delete(id)
        } else if (table === 'outfits') {
          await db.outfits.delete(id)
        } else {
          await db.assignments.delete(id)
        }

        const existingDelete = await db.pendingDeletes.get([table, id])
        queuedImageLocalKey = imageLocalKey ?? existingDelete?.imageLocalKey
        deletedAt = new Date().toISOString()
        await db.pendingDeletes.put({
          table,
          id,
          imageLocalKey: queuedImageLocalKey,
          deletedAt,
        })
      },
    )

    if (isOnline()) {
      try {
        await this.syncDelete(table, id, queuedImageLocalKey, deletedAt)
        await db.pendingDeletes.delete([table, id])
      } catch {
        return
      }
    }
  }

  async flushPending(): Promise<void> {
    await this.flushPendingDeletes()

    const pendingItems = await db.items
      .where('syncStatus')
      .equals('pending')
      .toArray()
    for (const item of pendingItems) {
      await this.trySync(() => this.syncItem(item))
    }

    const pendingOutfits = await db.outfits
      .where('syncStatus')
      .equals('pending')
      .toArray()
    for (const outfit of pendingOutfits) {
      await this.trySync(() => this.syncOutfit(outfit))
    }

    const pendingAssignments = await db.assignments
      .where('syncStatus')
      .equals('pending')
      .toArray()
    for (const assignment of pendingAssignments) {
      await this.trySync(() => this.syncAssignment(assignment))
    }

    const pendingFeedback = await db.outfitFeedback
      .where('syncStatus')
      .equals('pending')
      .toArray()
    for (const feedback of pendingFeedback) {
      await this.trySync(() => this.syncFeedback(feedback))
    }

    const pendingPreferences = await db.preferences
      .toCollection()
      .filter((profile) => profile.syncStatus === 'pending')
      .toArray()
    for (const profile of pendingPreferences) {
      await this.trySync(() => this.syncPreferences(profile))
    }
  }

  startBackgroundSync(): void {
    if (typeof window === 'undefined' || this.backgroundSyncStarted) {
      return
    }
    this.backgroundSyncStarted = true
    window.addEventListener('online', () => {
      void this.flushPending()
    })
  }

  private async trySync(operation: () => Promise<void>): Promise<void> {
    try {
      await operation()
    } catch {
      return
    }
  }

  private async syncItem(item: Item): Promise<void> {
    await withRetry(async () => {
      const { data, error } = await supabase
        .from('items')
        .select('*')
        .eq('id', item.id)
        .maybeSingle()

      if (error) {
        throw error
      }

      if (data) {
        const remote = data as ItemRow
        if (
          new Date(remote.updated_at).getTime() >
          new Date(item.updatedAt).getTime()
        ) {
          const remoteItem = rowToItem(remote)
          await this.cacheItemImageBestEffort(remoteItem.imageUrl)
          if (item.imageLocalKey) {
            await db.imageBlobs.delete(item.imageLocalKey)
          }
          await db.items.put(remoteItem)
          return
        }
      }

      await this.uploadItemImage(item)

      const { error: upsertError } = await supabase
        .from('items')
        .upsert(itemToRow(item))

      if (upsertError) {
        throw upsertError
      }

      await this.cacheItemImageBestEffort(item.imageUrl)

      const syncedItem: Item = {
        ...item,
        syncStatus: 'synced',
      }
      await db.items.put(syncedItem)
    })
    await this.clearPendingDelete('items', item.id)
  }

  private async cacheItemImageBestEffort(imageUrl: string): Promise<void> {
    try {
      await this.cacheItemImage(imageUrl)
    } catch (error: unknown) {
      console.warn(
        `Unable to cache item image ${imageUrl}; item metadata was saved.`,
        error,
      )
    }
  }

  private async cacheItemImage(imageUrl: string): Promise<void> {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
      return
    }

    const serviceWorker = navigator.serviceWorker
    if (!serviceWorker.controller) {
      await serviceWorker.ready
      if (!serviceWorker.controller) {
        await new Promise<void>((resolve) => {
          serviceWorker.addEventListener('controllerchange', () => resolve(), {
            once: true,
          })
        })
      }
    }

    let response: Response
    try {
      response = await fetch(imageUrl)
    } catch (cause: unknown) {
      throw new ItemImageCacheError(
        `Unable to cache item image ${imageUrl}.`,
        cause,
      )
    }
    if (!response.ok) {
      throw new ItemImageCacheError(
        `Unable to cache item image ${imageUrl}: HTTP ${response.status}`,
      )
    }
  }

  private async uploadItemImage(item: Item): Promise<void> {
    if (!item.imageLocalKey) return

    const storedImage = await db.imageBlobs.get(item.imageLocalKey)
    if (!storedImage) {
      throw new Error(
        `Local image blob is missing for item ${item.id}: ${item.imageLocalKey}`,
      )
    }

    const { error } = await supabase.storage
      .from(itemImageBucket)
      .upload(item.imageLocalKey, storedImage.blob, {
        contentType: storedImage.blob.type || 'application/octet-stream',
        upsert: true,
      })
    if (error) {
      throw error
    }
  }

  private async syncOutfit(outfit: Outfit): Promise<void> {
    await withRetry(async () => {
      const { data, error } = await supabase
        .from('outfits')
        .select('*')
        .eq('id', outfit.id)
        .maybeSingle()

      if (error) {
        throw error
      }

      if (data) {
        const remote = data as OutfitRow
        if (
          new Date(remote.updated_at).getTime() >
          new Date(outfit.updatedAt).getTime()
        ) {
          const remoteOutfitItems = await supabase
            .from('outfit_items')
            .select('outfit_id, item_id')
            .eq('outfit_id', outfit.id)
          if (remoteOutfitItems.error) {
            throw remoteOutfitItems.error
          }

          await db.transaction('rw', db.outfits, db.outfitItems, async () => {
            await db.outfits.put(rowToOutfit(remote))
            await db.outfitItems.where('outfitId').equals(outfit.id).delete()
            await db.outfitItems.bulkPut(
              (remoteOutfitItems.data as OutfitItemRow[]).map((row) => ({
                outfitId: row.outfit_id,
                itemId: row.item_id,
              })),
            )
          })
          return
        }
      }

      const { error: upsertError } = await supabase
        .from('outfits')
        .upsert(outfitToRow(outfit))

      if (upsertError) {
        throw upsertError
      }

      const localOutfitItems = await db.outfitItems
        .where('outfitId')
        .equals(outfit.id)
        .toArray()
      if (localOutfitItems.length > 0) {
        const { error: deleteOutfitItemsError } = await supabase
          .from('outfit_items')
          .delete()
          .eq('outfit_id', outfit.id)
        if (deleteOutfitItemsError) {
          throw deleteOutfitItemsError
        }

        const { error: upsertOutfitItemsError } = await supabase
          .from('outfit_items')
          .upsert(
            localOutfitItems.map(
              (row): OutfitItemRow => ({
                outfit_id: row.outfitId,
                item_id: row.itemId,
              }),
            ),
          )
        if (upsertOutfitItemsError) {
          throw upsertOutfitItemsError
        }
      }

      const syncedOutfit: Outfit = {
        ...outfit,
        syncStatus: 'synced',
      }
      await db.outfits.put(syncedOutfit)
    })
    await this.clearPendingDelete('outfits', outfit.id)
  }

  private async syncAssignment(assignment: OutfitAssignment): Promise<void> {
    await withRetry(async () => {
      const { error } = await supabase
        .from('outfit_assignments')
        .upsert(assignmentToRow(assignment))

      if (error) {
        throw error
      }

      const syncedAssignment: OutfitAssignment = {
        ...assignment,
        syncStatus: 'synced',
      }
      await db.assignments.put(syncedAssignment)
    })
    await this.clearPendingDelete('assignments', assignment.id)
  }

  private async syncFeedback(feedback: OutfitFeedback): Promise<void> {
    await withRetry(async () => {
      const { error } = await supabase
        .from('outfit_feedback')
        .upsert(feedbackToRow(feedback))

      if (error) {
        throw error
      }

      const syncedFeedback: OutfitFeedback = {
        ...feedback,
        syncStatus: 'synced',
      }
      await db.outfitFeedback.put(syncedFeedback)
    })
  }

  private async syncPreferences(profile: PreferenceProfile): Promise<void> {
    await withRetry(async () => {
      const { data, error } = await supabase
        .from('preference_profiles')
        .select('*')
        .eq('user_id', profile.userId)
        .maybeSingle()

      if (error) {
        throw error
      }

      if (data) {
        const remote = data as PreferenceRow
        if (
          new Date(remote.updated_at).getTime() >
          new Date(profile.updatedAt).getTime()
        ) {
          await db.preferences.put(rowToPreferences(remote))
          return
        }
      }

      const { error: upsertError } = await supabase
        .from('preference_profiles')
        .upsert(preferencesToRow(profile))

      if (upsertError) {
        throw upsertError
      }

      await db.preferences.put({
        ...profile,
        syncStatus: 'synced',
      })
    })
  }

  private async syncDelete(
    table: 'items' | 'outfits' | 'assignments',
    id: string,
    imageLocalKey?: string,
    deletedAt?: string,
  ): Promise<void> {
    await withRetry(async () => {
      const tableName = table === 'assignments' ? 'outfit_assignments' : table
      if (deletedAt && (table === 'items' || table === 'outfits')) {
        const { data, error } = await supabase
          .from(tableName)
          .select('*')
          .eq('id', id)
          .maybeSingle()
        if (error) {
          throw error
        }
        if (data) {
          const remoteUpdatedAt = (data as { updated_at?: string }).updated_at
          if (
            remoteUpdatedAt &&
            new Date(remoteUpdatedAt).getTime() > new Date(deletedAt).getTime()
          ) {
            if (table === 'items') {
              const remoteItem = rowToItem(data as ItemRow)
              await this.cacheItemImageBestEffort(remoteItem.imageUrl)
              await db.items.put(remoteItem)
            } else if (table === 'outfits') {
              const remoteOutfitItems = await supabase
                .from('outfit_items')
                .select('outfit_id, item_id')
                .eq('outfit_id', id)
              if (remoteOutfitItems.error) {
                throw remoteOutfitItems.error
              }
              await db.transaction(
                'rw',
                db.outfits,
                db.outfitItems,
                async () => {
                  await db.outfits.put(rowToOutfit(data as OutfitRow))
                  await db.outfitItems.where('outfitId').equals(id).delete()
                  await db.outfitItems.bulkPut(
                    (remoteOutfitItems.data as OutfitItemRow[]).map((row) => ({
                      outfitId: row.outfit_id,
                      itemId: row.item_id,
                    })),
                  )
                },
              )
            }
            return
          }
        }
      }

      const { error } = await supabase.from(tableName).delete().eq('id', id)

      if (error) {
        throw error
      }

      if (table === 'items' && imageLocalKey) {
        const { error: imageError } = await supabase.storage
          .from(itemImageBucket)
          .remove([imageLocalKey])
        if (imageError) {
          throw imageError
        }
      }
    })
  }

  private async flushPendingDeletes(): Promise<void> {
    const pendingDeletes = await db.pendingDeletes.toArray()
    for (const pendingDelete of pendingDeletes) {
      await this.tryDelete(
        pendingDelete.table,
        pendingDelete.id,
        pendingDelete.imageLocalKey,
        pendingDelete.deletedAt,
      )
    }
  }

  private async clearPendingDelete(
    table: 'items' | 'outfits' | 'assignments',
    id: string,
  ): Promise<void> {
    await db.pendingDeletes.delete([table, id])
  }

  private async tryDelete(
    table: 'items' | 'outfits' | 'assignments',
    id: string,
    imageLocalKey?: string,
    deletedAt?: string,
  ): Promise<void> {
    if (!isOnline()) {
      return
    }
    try {
      await this.syncDelete(table, id, imageLocalKey, deletedAt)
      await db.pendingDeletes.delete([table, id])
    } catch {
      return
    }
  }
}

export const syncService: SyncService = new SyncServiceImpl()
syncService.startBackgroundSync()
