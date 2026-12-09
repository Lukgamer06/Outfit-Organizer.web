import 'fake-indexeddb/auto'

import fc from 'fast-check'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db/dexie'
import { syncService } from '@/services/syncService'
import type { Item, Outfit, OutfitAssignment } from '@/types'
import { useOutfitStore } from './outfitStore'

vi.mock('@/stores/authStore', () => ({
  useAuthStore: {
    getState: () => ({
      session: { user: { id: 'user-under-test' } },
    }),
  },
}))

vi.mock('@/services/syncService', async () => {
  const { db: localDb } = await import('@/db/dexie')
  return {
    syncService: {
      writeOutfit: vi.fn(async (outfit: Outfit) => {
        await localDb.outfits.put({ ...outfit, syncStatus: 'pending' })
      }),
      deleteEntity: vi.fn(),
    },
  }
})

const createItem = (id: string, userId = 'user-under-test'): Item => ({
  id,
  userId,
  imageUrl: `https://example.com/${id}.png`,
  category: 'Top',
  primaryColor: 'Black',
  styleTags: ['Casual'],
  minTemp: 0,
  maxTemp: 20,
  rainSuitable: true,
  weatherWeight: 'Medium',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  syncStatus: 'synced',
})

const createOutfit = (id: string, userId = 'user-under-test'): Outfit => ({
  id,
  userId,
  name: `Outfit ${id}`,
  isFavorite: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  syncStatus: 'synced',
})

const createAssignment = (
  id: string,
  outfitId: string,
  userId = 'user-under-test',
): OutfitAssignment => ({
  id,
  userId,
  date: '2026-01-01',
  outfitId,
  createdAt: '2026-01-01T00:00:00.000Z',
  syncStatus: 'synced',
})

const outfitItemIdsArbitrary = fc.uniqueArray(fc.uuid(), { maxLength: 5 })
const outfitNameArbitrary = fc.string()

describe('outfitStore', () => {
  afterEach(async () => {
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
    vi.mocked(syncService.writeOutfit).mockClear()
    vi.mocked(syncService.deleteEntity).mockClear()
  })

  it('creates and updates an outfit with its item relationships', async () => {
    await db.items.bulkPut([createItem('item-1'), createItem('item-2')])

    const outfit = await useOutfitStore
      .getState()
      .createOutfit({ name: 'Casual look', isFavorite: false }, ['item-1'])

    expect(await db.outfits.get(outfit.id)).toMatchObject({
      name: 'Casual look',
      userId: 'user-under-test',
    })
    expect(
      await db.outfitItems.where('outfitId').equals(outfit.id).toArray(),
    ).toEqual([{ outfitId: outfit.id, itemId: 'item-1' }])

    await useOutfitStore
      .getState()
      .updateOutfit(outfit.id, { name: 'Updated look' }, ['item-1', 'item-2'])

    expect((await db.outfits.get(outfit.id))?.name).toBe('Updated look')
    expect(
      (await db.outfitItems.where('outfitId').equals(outfit.id).toArray()).map(
        ({ itemId }) => itemId,
      ),
    ).toEqual(['item-1', 'item-2'])
    expect(syncService.writeOutfit).toHaveBeenCalledTimes(2)
    expect(useOutfitStore.getState().outfits).toHaveLength(1)
  })

  it('rejects empty outfits and invalid names before syncing', async () => {
    await db.items.put(createItem('item-1'))

    await expect(
      useOutfitStore
        .getState()
        .createOutfit({ name: 'No items', isFavorite: false }, []),
    ).rejects.toThrow('An outfit must contain at least one item.')
    await expect(
      useOutfitStore
        .getState()
        .createOutfit({ name: '', isFavorite: false }, ['item-1']),
    ).rejects.toThrow('Outfit name must contain at least one character.')
    expect(await db.outfits.count()).toBe(0)
    expect(syncService.writeOutfit).not.toHaveBeenCalled()

    const outfit = await useOutfitStore
      .getState()
      .createOutfit({ name: 'Valid outfit', isFavorite: false }, ['item-1'])
    await expect(
      useOutfitStore
        .getState()
        .updateOutfit(outfit.id, { name: 'Updated outfit' }, []),
    ).rejects.toThrow('An outfit must contain at least one item.')

    expect(await db.outfits.count()).toBe(1)
    expect((await db.outfits.get(outfit.id))?.name).toBe('Valid outfit')
    expect(syncService.writeOutfit).toHaveBeenCalledTimes(1)
  })

  it('Property 32: Outfit Non-Emptiness — Validates: Requirements 5.1', async () => {
    await fc.assert(
      fc.asyncProperty(outfitItemIdsArbitrary, async (itemIds) => {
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
        vi.mocked(syncService.writeOutfit).mockClear()

        await db.items.bulkPut([
          createItem('existing-item'),
          ...itemIds.map((id) => createItem(id)),
        ])

        if (itemIds.length === 0) {
          await expect(
            useOutfitStore
              .getState()
              .createOutfit({ name: 'Empty creation', isFavorite: false }, []),
          ).rejects.toThrow('An outfit must contain at least one item.')
          expect(await db.outfits.count()).toBe(0)
          expect(syncService.writeOutfit).not.toHaveBeenCalled()
        } else {
          const createdOutfit = await useOutfitStore
            .getState()
            .createOutfit(
              { name: 'Valid creation', isFavorite: false },
              itemIds,
            )
          expect(
            await db.outfitItems
              .where('outfitId')
              .equals(createdOutfit.id)
              .count(),
          ).toBeGreaterThan(0)
        }

        const existingOutfit = createOutfit('outfit-for-property-32')
        await db.outfits.put(existingOutfit)
        await db.outfitItems.put({
          outfitId: existingOutfit.id,
          itemId: 'existing-item',
        })
        await useOutfitStore.getState().loadOutfits()

        if (itemIds.length === 0) {
          await expect(
            useOutfitStore.getState().updateOutfit(existingOutfit.id, {}, []),
          ).rejects.toThrow('An outfit must contain at least one item.')
          expect(await db.outfits.get(existingOutfit.id)).toBeDefined()
          expect(
            await db.outfitItems
              .where('outfitId')
              .equals(existingOutfit.id)
              .toArray(),
          ).toEqual([{ outfitId: existingOutfit.id, itemId: 'existing-item' }])
        } else {
          await useOutfitStore
            .getState()
            .updateOutfit(existingOutfit.id, {}, itemIds)
          expect(
            await db.outfitItems
              .where('outfitId')
              .equals(existingOutfit.id)
              .count(),
          ).toBeGreaterThan(0)
        }

        expect(vi.mocked(syncService.writeOutfit).mock.calls.length).toBe(
          itemIds.length > 0 ? 2 : 0,
        )
        for (const persistedOutfit of await db.outfits.toArray()) {
          expect(
            await db.outfitItems
              .where('outfitId')
              .equals(persistedOutfit.id)
              .count(),
          ).toBeGreaterThan(0)
        }
      }),
      { numRuns: 100 },
    )
  })

  it('Property 12: Outfit Name Validation — Validates: Requirements 5.2', async () => {
    await fc.assert(
      fc.asyncProperty(outfitNameArbitrary, async (name) => {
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
        vi.mocked(syncService.writeOutfit).mockClear()
        await db.items.put(createItem('item-for-name-property'))

        if (name.length === 0) {
          await expect(
            useOutfitStore
              .getState()
              .createOutfit({ name, isFavorite: false }, [
                'item-for-name-property',
              ]),
          ).rejects.toThrow('Outfit name must contain at least one character.')
          expect(await db.outfits.count()).toBe(0)
          expect(syncService.writeOutfit).not.toHaveBeenCalled()
        } else {
          const createdOutfit = await useOutfitStore
            .getState()
            .createOutfit({ name, isFavorite: false }, [
              'item-for-name-property',
            ])
          expect((await db.outfits.get(createdOutfit.id))?.name).toBe(name)
        }

        const existingOutfit = await useOutfitStore
          .getState()
          .createOutfit({ name: 'Existing outfit', isFavorite: false }, [
            'item-for-name-property',
          ])
        vi.mocked(syncService.writeOutfit).mockClear()

        if (name.length === 0) {
          await expect(
            useOutfitStore.getState().updateOutfit(existingOutfit.id, { name }),
          ).rejects.toThrow('Outfit name must contain at least one character.')
          expect((await db.outfits.get(existingOutfit.id))?.name).toBe(
            'Existing outfit',
          )
          expect(syncService.writeOutfit).not.toHaveBeenCalled()
        } else {
          await useOutfitStore
            .getState()
            .updateOutfit(existingOutfit.id, { name })
          expect((await db.outfits.get(existingOutfit.id))?.name).toBe(name)
          expect(syncService.writeOutfit).toHaveBeenCalledTimes(1)
        }
      }),
      { numRuns: 100 },
    )
  })

  it('deletes an outfit with its item relationships and assignments', async () => {
    const outfit = createOutfit('outfit-to-delete')
    const unrelatedOutfit = createOutfit('unrelated-outfit')
    await db.outfits.bulkPut([outfit, unrelatedOutfit])
    await db.outfitItems.bulkPut([
      { outfitId: outfit.id, itemId: 'item-1' },
      { outfitId: unrelatedOutfit.id, itemId: 'item-2' },
    ])
    await db.assignments.bulkPut([
      createAssignment('assignment-to-delete', outfit.id),
      createAssignment('unrelated-assignment', unrelatedOutfit.id),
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
    expect(await db.outfits.get(unrelatedOutfit.id)).toBeDefined()
    expect(await db.assignments.get('unrelated-assignment')).toBeDefined()
    expect(syncService.deleteEntity).toHaveBeenCalledWith('outfits', outfit.id)
    expect(useOutfitStore.getState().outfits).toEqual([unrelatedOutfit])
  })

  it('toggles favorites and clears session rejections', async () => {
    const outfit = createOutfit('outfit-1')
    await db.outfits.put(outfit)
    await db.outfitItems.put({ outfitId: outfit.id, itemId: 'item-1' })
    await db.items.put(createItem('item-1'))
    await useOutfitStore.getState().loadOutfits()

    await useOutfitStore.getState().toggleFavorite(outfit.id)

    expect((await db.outfits.get(outfit.id))?.isFavorite).toBe(true)
    expect(syncService.writeOutfit).toHaveBeenCalledTimes(1)

    useOutfitStore.setState({ rejectedInSession: new Set([outfit.id]) })
    useOutfitStore.getState().clearRejectedSession()
    expect(useOutfitStore.getState().rejectedInSession.size).toBe(0)
  })
})
