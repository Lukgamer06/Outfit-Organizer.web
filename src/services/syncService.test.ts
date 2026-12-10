import 'fake-indexeddb/auto'

import fc from 'fast-check'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db/dexie'
import type {
  Item,
  Outfit,
  OutfitAssignment,
  OutfitFeedback,
  PreferenceProfile,
} from '@/types'
import { useWardrobeStore } from '@/stores/wardrobeStore'

const {
  remoteRows,
  remoteOutfitItems,
  uploadedImages,
  cachedImageUrls,
  syncEvents,
} = vi.hoisted(() => ({
  remoteRows: new Map<string, Record<string, unknown>>(),
  remoteOutfitItems: new Map<string, Record<string, unknown>[]>(),
  uploadedImages: new Map<string, Blob>(),
  cachedImageUrls: new Set<string>(),
  syncEvents: [] as string[],
}))

vi.mock('@/stores/authStore', () => ({
  useAuthStore: {
    getState: () => ({
      session: { user: { id: 'user-under-test' } },
    }),
  },
}))

vi.mock('@/services/supabase', () => ({
  supabase: {
    storage: {
      from: (bucket: string) => ({
        getPublicUrl: (path: string) => ({
          data: { publicUrl: `https://storage.example/${bucket}/${path}` },
        }),
        upload: async (path: string, blob: Blob) => {
          uploadedImages.set(`${bucket}/${path}`, blob)
          syncEvents.push('image')
          return { error: null }
        },
        remove: async (paths: string[]) => {
          paths.forEach((path) => uploadedImages.delete(`${bucket}/${path}`))
          return { error: null }
        },
      }),
    },
    from: (table: string) => ({
      select: () => ({
        eq: (_column: string, id: string) => {
          const response = {
            data: remoteOutfitItems.get(id) ?? [],
            error: null,
          }
          return {
            maybeSingle: async () => ({
              data: remoteRows.get(`${table}:${id}`) ?? null,
              error: null,
            }),
            then: (
              onFulfilled: (value: typeof response) => unknown,
              onRejected: (reason: unknown) => unknown,
            ) => Promise.resolve(response).then(onFulfilled, onRejected),
          }
        },
      }),
      delete: () => ({
        eq: async (_column: string, id: string) => {
          if (table === 'outfit_items') {
            remoteOutfitItems.delete(id)
          } else if (table === 'outfits') {
            remoteRows.delete(`outfits:${id}`)
            remoteOutfitItems.delete(id)
            for (const [key, row] of remoteRows) {
              if (
                key.startsWith('outfit_assignments:') &&
                row.outfit_id === id
              ) {
                remoteRows.delete(key)
              }
            }
          } else {
            remoteRows.delete(`${table}:${id}`)
          }
          return { error: null }
        },
      }),
      upsert: async (
        rowOrRows: Record<string, unknown> | Record<string, unknown>[],
      ) => {
        syncEvents.push(`row:${table}`)
        const rows = Array.isArray(rowOrRows) ? rowOrRows : [rowOrRows]
        if (table === 'outfit_items') {
          const outfitId = String(rows[0]?.outfit_id)
          remoteOutfitItems.set(outfitId, structuredClone(rows))
          return { error: null }
        }

        const row = rows[0]
        if (row) {
          const key = String(row.id ?? row.user_id)
          remoteRows.set(`${table}:${key}`, structuredClone(row))
        }
        return { error: null }
      },
    }),
  },
}))

import { syncService } from './syncService'
import { useOutfitStore } from '@/stores/outfitStore'

const updatedAtSequences = fc.uniqueArray(
  fc.integer({ min: 0, max: 1_000_000 }),
  { minLength: 1, maxLength: 20 },
)

const createItem = (timestamp: number, id = 'item-under-test'): Item => {
  const updatedAt = new Date(1_700_000_000_000 + timestamp).toISOString()
  return {
    id,
    userId: 'user-under-test',
    imageUrl: 'https://example.com/item.png',
    category: 'Top',
    primaryColor: 'Blue',
    name: `updated-${timestamp}`,
    styleTags: ['Casual'],
    minTemp: 0,
    maxTemp: 20,
    rainSuitable: true,
    weatherWeight: 'Medium',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt,
    syncStatus: 'pending',
  }
}

const mutationKeys = fc.uniqueArray(fc.integer({ min: 0, max: 10_000 }), {
  minLength: 1,
  maxLength: 8,
})

const offlineMutationSetArbitrary = fc.record({
  itemKeys: mutationKeys,
  outfitKeys: mutationKeys,
  assignmentKeys: fc.uniqueArray(fc.integer({ min: 0, max: 3_650 }), {
    minLength: 1,
    maxLength: 8,
  }),
})

const outfitDeletionScenarioArbitrary = fc.record({
  outfitKey: fc.integer({ min: 0, max: 10_000 }),
  assignmentKeys: fc.uniqueArray(fc.integer({ min: 0, max: 3_650 }), {
    maxLength: 20,
  }),
})

const createOutfit = (key: number): Outfit => ({
  id: `outfit-${key}`,
  userId: 'user-under-test',
  name: `outfit-${key}`,
  isFavorite: key % 2 === 0,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: new Date(1_700_000_000_000 + key).toISOString(),
  syncStatus: 'pending',
})

const createAssignment = (key: number, outfitId: string): OutfitAssignment => ({
  id: `assignment-${key}`,
  userId: 'user-under-test',
  date: new Date(Date.UTC(2026, 0, 1 + key)).toISOString().slice(0, 10),
  outfitId,
  createdAt: '2026-01-01T00:00:00.000Z',
  syncStatus: 'pending',
})

const createPreferenceProfile = (): PreferenceProfile => ({
  userId: 'user-under-test',
  preferredColors: ['Blue', 'Black'],
  preferredStyleTags: ['Casual', 'Business'],
  updatedAt: '2026-01-01T00:00:00.000Z',
  syncStatus: 'pending',
})

const feedbackArbitrary = fc.record({
  id: fc.uuid(),
  userId: fc.uuid(),
  outfitId: fc.uuid(),
  feedback: fc.boolean(),
  createdAt: fc
    .integer({ min: 0, max: 1_000_000 })
    .map((ms) => new Date(1_700_000_000_000 + ms).toISOString()),
})

describe('Feature: digital-wardrobe-pwa', () => {
  afterEach(async () => {
    await Promise.all([
      db.items.clear(),
      db.imageBlobs.clear(),
      db.outfits.clear(),
      db.outfitItems.clear(),
      db.assignments.clear(),
      db.preferences.clear(),
      db.pendingDeletes.clear(),
    ])
    useOutfitStore.setState({
      outfits: [],
      rejectedInSession: new Set<string>(),
    })
    remoteRows.clear()
    remoteOutfitItems.clear()
    uploadedImages.clear()
    cachedImageUrls.clear()
    syncEvents.length = 0
    vi.unstubAllGlobals()
  })

  it('Property 4: Last-Write-Wins Conflict Resolution — Validates: Requirements 2.5', async () => {
    vi.stubGlobal('navigator', { onLine: true })

    await fc.assert(
      fc.asyncProperty(updatedAtSequences, async (timestamps: number[]) => {
        await db.items.clear()
        remoteRows.clear()

        for (const timestamp of timestamps) {
          await syncService.writeItem(createItem(timestamp))
        }

        const latestTimestamp = Math.max(...timestamps)
        const latestUpdatedAt = createItem(latestTimestamp).updatedAt
        const localItem = await db.items.get('item-under-test')
        const remoteItem = remoteRows.get('items:item-under-test')

        expect(localItem?.updatedAt).toBe(latestUpdatedAt)
        expect(localItem?.name).toBe(`updated-${latestTimestamp}`)
        expect(localItem?.syncStatus).toBe('synced')
        expect(remoteItem?.updated_at).toBe(latestUpdatedAt)
        expect(remoteItem?.name).toBe(`updated-${latestTimestamp}`)
      }),
      { numRuns: 100 },
    )
  })

  it('flushes pending image writes once connectivity returns', () => {
    const listeners = new Map<string, EventListenerOrEventListenerObject>()
    const fakeWindow = {
      addEventListener: vi.fn(
        (type: string, listener: EventListenerOrEventListenerObject) => {
          listeners.set(type, listener)
        },
      ),
      removeEventListener: vi.fn(),
    }
    vi.stubGlobal('window', fakeWindow)
    const flushPending = vi
      .spyOn(syncService, 'flushPending')
      .mockResolvedValue(undefined)

    try {
      syncService.startBackgroundSync()
      syncService.startBackgroundSync()
      const onlineListener = listeners.get('online')
      if (typeof onlineListener !== 'function') {
        throw new Error('Expected the reconnect handler to be registered.')
      }
      onlineListener(new Event('online'))

      expect(fakeWindow.addEventListener).toHaveBeenCalledOnce()
      expect(flushPending).toHaveBeenCalledOnce()
    } finally {
      flushPending.mockRestore()
    }
  })

  it('Property 3: Offline Mutations Survive Reconnect Without Loss — Validates: Requirements 2.4', async () => {
    await fc.assert(
      fc.asyncProperty(
        offlineMutationSetArbitrary,
        async ({ itemKeys, outfitKeys, assignmentKeys }) => {
          await Promise.all([
            db.items.clear(),
            db.outfits.clear(),
            db.outfitItems.clear(),
            db.assignments.clear(),
          ])
          remoteRows.clear()
          vi.stubGlobal('navigator', { onLine: false })

          const items = itemKeys.map((key) => createItem(key, `item-${key}`))
          const outfits = outfitKeys.map(createOutfit)
          const assignments = assignmentKeys.map((key) =>
            createAssignment(key, outfits[0].id),
          )

          await Promise.all([
            ...items.map((item) => syncService.writeItem(item)),
            ...outfits.map((outfit) => syncService.writeOutfit(outfit)),
            ...assignments.map((assignment) =>
              syncService.writeAssignment(assignment),
            ),
          ])

          const [offlineItems, offlineOutfits, offlineAssignments] =
            await Promise.all([
              db.items.toArray(),
              db.outfits.toArray(),
              db.assignments.toArray(),
            ])

          expect(offlineItems).toHaveLength(items.length)
          expect(
            offlineItems.every((item) => item.syncStatus === 'pending'),
          ).toBe(true)
          expect(
            offlineOutfits.every((outfit) => outfit.syncStatus === 'pending'),
          ).toBe(true)
          expect(
            offlineAssignments.every(
              (assignment) => assignment.syncStatus === 'pending',
            ),
          ).toBe(true)

          vi.stubGlobal('navigator', { onLine: true })
          await syncService.flushPending()

          expect(remoteRows.size).toBe(
            items.length + outfits.length + assignments.length,
          )

          for (const item of items) {
            expect(remoteRows.get(`items:${item.id}`)).toEqual({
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
            expect((await db.items.get(item.id))?.syncStatus).toBe('synced')
          }

          for (const outfit of outfits) {
            expect(remoteRows.get(`outfits:${outfit.id}`)).toEqual({
              id: outfit.id,
              user_id: outfit.userId,
              name: outfit.name,
              is_favorite: outfit.isFavorite,
              created_at: outfit.createdAt,
              updated_at: outfit.updatedAt,
            })
            expect((await db.outfits.get(outfit.id))?.syncStatus).toBe('synced')
          }

          for (const assignment of assignments) {
            expect(
              remoteRows.get(`outfit_assignments:${assignment.id}`),
            ).toEqual({
              id: assignment.id,
              user_id: assignment.userId,
              date: assignment.date,
              outfit_id: assignment.outfitId,
              created_at: assignment.createdAt,
            })
            expect((await db.assignments.get(assignment.id))?.syncStatus).toBe(
              'synced',
            )
          }
        },
      ),
      { numRuns: 100 },
    )
  })

  it('synchronizes the outfit item junction when outfit membership changes', async () => {
    vi.stubGlobal('navigator', { onLine: false })
    const outfit = createOutfit(52)
    await db.outfits.put(outfit)
    await db.outfitItems.bulkPut([
      { outfitId: outfit.id, itemId: 'item-1' },
      { outfitId: outfit.id, itemId: 'item-2' },
    ])

    await syncService.writeOutfit(outfit)
    expect(remoteOutfitItems.has(outfit.id)).toBe(false)
    expect((await db.outfits.get(outfit.id))?.syncStatus).toBe('pending')

    vi.stubGlobal('navigator', { onLine: true })
    await syncService.flushPending()
    expect(remoteOutfitItems.get(outfit.id)).toEqual([
      { outfit_id: outfit.id, item_id: 'item-1' },
      { outfit_id: outfit.id, item_id: 'item-2' },
    ])

    await db.outfitItems.where('outfitId').equals(outfit.id).delete()
    await db.outfitItems.put({ outfitId: outfit.id, itemId: 'item-3' })
    const updatedOutfit = {
      ...outfit,
      updatedAt: new Date(Date.parse(outfit.updatedAt) + 1).toISOString(),
    }

    await syncService.writeOutfit(updatedOutfit)

    expect(remoteOutfitItems.get(outfit.id)).toEqual([
      { outfit_id: outfit.id, item_id: 'item-3' },
    ])
    expect((await db.outfits.get(outfit.id))?.syncStatus).toBe('synced')
  })

  it('stores image blobs locally and uploads them before item metadata', async () => {
    vi.stubGlobal('navigator', { onLine: true })
    await Promise.all([db.items.clear(), db.imageBlobs.clear()])
    remoteRows.clear()
    uploadedImages.clear()
    syncEvents.length = 0

    const blob = new Blob(['wardrobe photo'], { type: 'image/png' })
    const itemId = 'item-with-image'
    const image = await syncService.prepareItemImage(
      'user-under-test',
      itemId,
      blob,
    )
    expect(await db.imageBlobs.get(image.imageLocalKey)).toEqual({
      key: image.imageLocalKey,
      blob,
    })

    const item = {
      ...createItem(100, itemId),
      ...image,
    }
    await syncService.writeItem(item)

    expect(image.imageUrl).toBe(
      `https://storage.example/wardrobe-item-images/${image.imageLocalKey}`,
    )
    expect(
      await uploadedImages
        .get(`wardrobe-item-images/${image.imageLocalKey}`)
        ?.text(),
    ).toBe(await blob.text())
    expect(remoteRows.get(`items:${itemId}`)?.image_url).toBe(image.imageUrl)
    expect(syncEvents).toEqual(['image', 'row:items'])
    expect((await db.items.get(itemId))?.syncStatus).toBe('synced')
  })

  it('Property 28: Item Images Are Cached at Save Time — Validates: Requirements 10.3', async () => {
    vi.stubGlobal('navigator', {
      onLine: true,
      serviceWorker: {
        controller: {},
        ready: Promise.resolve({ active: {} }),
        addEventListener: vi.fn(),
      },
    })
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const imageUrl = String(input)
        if (imageUrl.match(/^https:\/\/.*\.supabase\.co\/storage\/.*/)) {
          cachedImageUrls.add(imageUrl)
        }
        return new Response('image', { status: 200 })
      }),
    )

    await fc.assert(
      fc.asyncProperty(fc.uuid(), async (itemId) => {
        const imageUrl = `https://project.supabase.co/storage/v1/object/public/wardrobe-item-images/${itemId}.png`
        const item = { ...createItem(100, itemId), imageUrl }

        await syncService.writeItem(item)

        expect(cachedImageUrls.has(imageUrl)).toBe(true)
        expect((await db.items.get(itemId))?.syncStatus).toBe('synced')
      }),
    )
  })

  it('commits item metadata and warns when image caching fails', async () => {
    vi.stubGlobal('navigator', {
      onLine: true,
      serviceWorker: {
        controller: {},
        ready: Promise.resolve({ active: {} }),
        addEventListener: vi.fn(),
      },
    })
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('unavailable', { status: 503 })),
    )
    const item = createItem(101, 'image-cache-failure')
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {})

    try {
      await expect(syncService.writeItem(item)).resolves.toBeUndefined()

      expect(remoteRows.get(`items:${item.id}`)?.id).toBe(item.id)
      expect((await db.items.get(item.id))?.syncStatus).toBe('synced')
      expect(warning).toHaveBeenCalledWith(
        expect.stringContaining('Unable to cache item image'),
        expect.any(Error),
      )
    } finally {
      warning.mockRestore()
    }
  })

  it('keeps new image blobs pending offline and uploads them after reconnect', async () => {
    vi.stubGlobal('navigator', { onLine: false })
    await Promise.all([db.items.clear(), db.imageBlobs.clear()])
    remoteRows.clear()
    uploadedImages.clear()

    const blob = new Blob(['offline wardrobe photo'], { type: 'image/jpeg' })
    const itemId = 'offline-item-with-image'
    const image = await syncService.prepareItemImage(
      'user-under-test',
      itemId,
      blob,
    )
    await syncService.writeItem({
      ...createItem(200, itemId),
      ...image,
    })

    expect(await db.imageBlobs.get(image.imageLocalKey)).toBeDefined()
    expect((await db.items.get(itemId))?.syncStatus).toBe('pending')
    expect(
      uploadedImages.has(`wardrobe-item-images/${image.imageLocalKey}`),
    ).toBe(false)

    vi.stubGlobal('navigator', { onLine: true })
    await syncService.flushPending()

    expect(
      await uploadedImages
        .get(`wardrobe-item-images/${image.imageLocalKey}`)
        ?.text(),
    ).toBe(await blob.text())
    expect(remoteRows.get(`items:${itemId}`)?.image_url).toBe(image.imageUrl)
    expect((await db.items.get(itemId))?.syncStatus).toBe('synced')
  })

  it('removes a deleted item image from remote storage', async () => {
    vi.stubGlobal('navigator', { onLine: true })
    const itemId = 'item-image-delete'
    const imageLocalKey = `user-under-test/${itemId}`
    uploadedImages.set(
      `wardrobe-item-images/${imageLocalKey}`,
      new Blob(['image to delete']),
    )
    remoteRows.set(`items:${itemId}`, { id: itemId })

    await syncService.deleteEntity('items', itemId, imageLocalKey)

    expect(uploadedImages.has(`wardrobe-item-images/${imageLocalKey}`)).toBe(
      false,
    )
    expect(remoteRows.has(`items:${itemId}`)).toBe(false)
  })

  it('replays an offline deletion after the service is reloaded', async () => {
    vi.stubGlobal('navigator', { onLine: false })
    const itemId = 'offline-item-delete'
    const imageLocalKey = `user-under-test/${itemId}`
    await db.items.put(createItem(300, itemId))
    remoteRows.set(`items:${itemId}`, { id: itemId })

    await syncService.deleteEntity('items', itemId, imageLocalKey)

    expect(await db.items.get(itemId)).toBeUndefined()
    expect(await db.pendingDeletes.get(['items', itemId])).toEqual({
      table: 'items',
      id: itemId,
      imageLocalKey,
      deletedAt: expect.any(String),
    })
    expect(remoteRows.has(`items:${itemId}`)).toBe(true)

    vi.resetModules()
    const { syncService: reloadedSyncService } = await import('./syncService')
    vi.stubGlobal('navigator', { onLine: true })
    await reloadedSyncService.flushPending()

    expect(remoteRows.has(`items:${itemId}`)).toBe(false)
    expect(await db.pendingDeletes.get(['items', itemId])).toBeUndefined()
  })

  it('persists the tombstone atomically before reloading and reconnecting', async () => {
    vi.stubGlobal('navigator', { onLine: false })
    const itemId = 'atomic-offline-item-delete'
    const imageLocalKey = `user-under-test/${itemId}`
    await db.items.put({
      ...createItem(300, itemId),
      imageLocalKey,
    })
    remoteRows.set(`items:${itemId}`, { id: itemId })

    await useWardrobeStore.getState().deleteItem(itemId)

    expect(await db.items.get(itemId)).toBeUndefined()
    expect(await db.pendingDeletes.get(['items', itemId])).toEqual({
      table: 'items',
      id: itemId,
      imageLocalKey,
      deletedAt: expect.any(String),
    })

    vi.resetModules()
    const { syncService: reloadedSyncService } = await import('./syncService')
    vi.stubGlobal('navigator', { onLine: true })
    await reloadedSyncService.flushPending()

    expect(remoteRows.has(`items:${itemId}`)).toBe(false)
    expect(await db.pendingDeletes.get(['items', itemId])).toBeUndefined()
  })

  it('keeps a newer remote update when an offline delete reconnects', async () => {
    vi.stubGlobal('navigator', { onLine: false })
    const itemId = 'lww-offline-delete'
    await db.items.put(createItem(100, itemId))

    await syncService.deleteEntity('items', itemId)
    const tombstone = await db.pendingDeletes.get(['items', itemId])
    expect(tombstone?.deletedAt).toEqual(expect.any(String))

    remoteRows.set(`items:${itemId}`, {
      id: itemId,
      user_id: 'user-under-test',
      image_url: 'https://example.com/newer.png',
      category: 'Top',
      primary_color: 'Blue',
      name: 'Newer remote item',
      style_tags: ['Casual'],
      min_temp: 0,
      max_temp: 20,
      rain_suitable: true,
      weather_weight: 'Medium',
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2100-01-01T00:00:00.000Z',
    })

    vi.resetModules()
    const { syncService: reloadedSyncService } = await import('./syncService')
    vi.stubGlobal('navigator', { onLine: true })
    await reloadedSyncService.flushPending()

    expect(remoteRows.has(`items:${itemId}`)).toBe(true)
    expect((await db.items.get(itemId))?.name).toBe('Newer remote item')
    expect(await db.pendingDeletes.get(['items', itemId])).toBeUndefined()
  })

  it('Property 23: Outfit Deletion Atomically Removes Calendar Assignments — Validates: Requirements 5.5', async () => {
    await fc.assert(
      fc.asyncProperty(
        outfitDeletionScenarioArbitrary,
        async ({ outfitKey, assignmentKeys }) => {
          await Promise.all([
            db.items.clear(),
            db.outfits.clear(),
            db.outfitItems.clear(),
            db.assignments.clear(),
          ])
          useOutfitStore.setState({
            outfits: [],
            rejectedInSession: new Set<string>(),
          })
          remoteRows.clear()
          remoteOutfitItems.clear()
          vi.stubGlobal('navigator', { onLine: false })

          const outfit = createOutfit(outfitKey)
          const assignments = assignmentKeys.map((key) =>
            createAssignment(key, outfit.id),
          )
          await Promise.all([
            db.items.put(createItem(0)),
            db.outfits.put(outfit),
            db.outfitItems.put({
              outfitId: outfit.id,
              itemId: 'item-under-test',
            }),
            ...(assignments.length > 0
              ? [db.assignments.bulkPut(assignments)]
              : []),
          ])

          remoteRows.set(`outfits:${outfit.id}`, {
            id: outfit.id,
            user_id: outfit.userId,
            name: outfit.name,
            is_favorite: outfit.isFavorite,
            created_at: outfit.createdAt,
            updated_at: outfit.updatedAt,
          })
          for (const assignment of assignments) {
            remoteRows.set(`outfit_assignments:${assignment.id}`, {
              id: assignment.id,
              user_id: assignment.userId,
              date: assignment.date,
              outfit_id: assignment.outfitId,
              created_at: assignment.createdAt,
            })
          }
          remoteOutfitItems.set(outfit.id, [
            { outfit_id: outfit.id, item_id: 'item-under-test' },
          ])
          await useOutfitStore.getState().loadOutfits()

          await useOutfitStore.getState().deleteOutfit(outfit.id)

          expect(await db.outfits.get(outfit.id)).toBeUndefined()
          expect(
            await db.outfitItems.where('outfitId').equals(outfit.id).count(),
          ).toBe(0)
          expect(
            await db.assignments.where('outfitId').equals(outfit.id).count(),
          ).toBe(0)
          expect(remoteRows.has(`outfits:${outfit.id}`)).toBe(true)
          expect(
            [...remoteRows.values()].filter(
              (row) => row.outfit_id === outfit.id,
            ),
          ).toHaveLength(assignments.length)
          expect(useOutfitStore.getState().outfits).toHaveLength(0)

          vi.stubGlobal('navigator', { onLine: true })
          await syncService.flushPending()

          expect(remoteRows.has(`outfits:${outfit.id}`)).toBe(false)
          expect(
            [...remoteRows.values()].some((row) => row.outfit_id === outfit.id),
          ).toBe(false)
          expect(remoteOutfitItems.has(outfit.id)).toBe(false)
        },
      ),
      { numRuns: 100 },
    )
  })

  it('Property 34: Outfit Feedback Sync Round-Trip — Validates: Requirements 12.1', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.uniqueArray(feedbackArbitrary, {
          minLength: 1,
          maxLength: 8,
          selector: (r) => r.id,
        }),
        async (feedbackRecords) => {
          await db.outfitFeedback.clear()
          remoteRows.clear()
          vi.stubGlobal('navigator', { onLine: false })

          const records: OutfitFeedback[] = feedbackRecords.map((record) => ({
            ...record,
            syncStatus: 'pending',
          }))

          // Write all feedback records while offline — each should land in Dexie as 'pending'
          await Promise.all(records.map((r) => syncService.writeFeedback(r)))

          const offlineRecords = await db.outfitFeedback.toArray()
          expect(offlineRecords).toHaveLength(records.length)
          expect(offlineRecords.every((r) => r.syncStatus === 'pending')).toBe(
            true,
          )
          // Nothing should have reached the remote store
          expect(remoteRows.size).toBe(0)

          // Reconnect and flush
          vi.stubGlobal('navigator', { onLine: true })
          await syncService.flushPending()

          // Every record must appear in the remote store with no data loss
          for (const record of records) {
            const remoteRow = remoteRows.get(`outfit_feedback:${record.id}`)
            expect(remoteRow).toEqual({
              id: record.id,
              user_id: record.userId,
              outfit_id: record.outfitId,
              feedback: record.feedback,
              created_at: record.createdAt,
            })
            // Local syncStatus must have been updated to 'synced'
            const localRecord = await db.outfitFeedback.get(record.id)
            expect(localRecord?.syncStatus).toBe('synced')
          }
        },
      ),
      { numRuns: 100 },
    )
  })

  it('writes preferences locally before syncing them when connectivity returns', async () => {
    const profile = createPreferenceProfile()
    vi.stubGlobal('navigator', { onLine: false })

    await syncService.writePreferences(profile)

    expect(await db.preferences.get(profile.userId)).toEqual({
      ...profile,
      syncStatus: 'pending',
    })
    expect(remoteRows.size).toBe(0)

    vi.stubGlobal('navigator', { onLine: true })
    await syncService.flushPending()

    expect(remoteRows.get(`preference_profiles:${profile.userId}`)).toEqual({
      user_id: profile.userId,
      preferred_colors: profile.preferredColors,
      preferred_tags: profile.preferredStyleTags,
      updated_at: profile.updatedAt,
    })
    expect((await db.preferences.get(profile.userId))?.syncStatus).toBe(
      'synced',
    )
  })
})
