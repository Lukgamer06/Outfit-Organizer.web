import 'fake-indexeddb/auto'

import fc from 'fast-check'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db/dexie'
import { syncService } from '@/services/syncService'
import type {
  ColorTag,
  Item,
  ItemCategory,
  Outfit,
  OutfitItem,
  StyleTag,
  WeatherWeight,
} from '@/types'
import { isSupportedItemCategory, useWardrobeStore } from './wardrobeStore'
import type { NewItem, NewItemDraft, WardrobeSortKey } from './wardrobeStore'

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
      writeItem: vi.fn(async (item: Item) => {
        await localDb.items.put({ ...item, syncStatus: 'pending' })
      }),
      prepareItemImage: vi.fn(
        async (userId: string, itemId: string, blob: Blob) => {
        const key = `${userId}/${itemId}`
        await localDb.imageBlobs.put({ key, blob })
        return {
          imageUrl: `https://storage.example/${key}`,
          imageLocalKey: key,
        }
        },
      ),
      deleteEntity: vi.fn(),
    },
  }
})

const categories: ItemCategory[] = [
  'Top',
  'Bottom',
  'Dress',
  'Footwear',
  'Accessory',
  'Outerwear',
]

const colors: ColorTag[] = [
  'Black',
  'White',
  'Gray',
  'Blue',
  'Red',
  'Green',
  'Brown',
  'Beige',
  'Pink',
  'Purple',
  'Yellow',
  'Orange',
]

const styleTags: StyleTag[] = [
  'Casual',
  'Formal',
  'Sport',
  'Streetwear',
  'Business',
  'Party',
]

const weatherWeights: WeatherWeight[] = ['Light', 'Medium', 'Heavy']

const filterStateArbitrary = fc.record({
  categories: fc.uniqueArray(fc.constantFrom(...categories), {
    maxLength: categories.length,
  }),
  colors: fc.uniqueArray(fc.constantFrom(...colors), {
    maxLength: colors.length,
  }),
  styleTags: fc.uniqueArray(fc.constantFrom(...styleTags), {
    maxLength: styleTags.length,
  }),
  weatherWeights: fc.uniqueArray(fc.constantFrom(...weatherWeights), {
    maxLength: weatherWeights.length,
  }),
})

const wardrobeScenarioArbitrary = fc.record({
  itemIds: fc.uniqueArray(fc.uuid(), { maxLength: 20 }),
  itemCategories: fc.array(fc.constantFrom(...categories), { maxLength: 20 }),
  itemColors: fc.array(fc.constantFrom(...colors), { maxLength: 20 }),
  itemStyleTags: fc.array(
    fc.uniqueArray(fc.constantFrom(...styleTags), {
      minLength: 1,
      maxLength: styleTags.length,
    }),
    { maxLength: 20 },
  ),
  itemWeatherWeights: fc.array(fc.constantFrom(...weatherWeights), {
    maxLength: 20,
  }),
  filters: filterStateArbitrary,
})

const sortingScenarioArbitrary = fc.record({
  itemIds: fc.uniqueArray(fc.uuid(), { maxLength: 20 }),
  itemCategories: fc.array(fc.constantFrom(...categories), { maxLength: 20 }),
  createdAtOffsets: fc.array(fc.integer({ min: 0, max: 1_000_000 }), {
    maxLength: 20,
  }),
  updatedAtOffsets: fc.array(fc.integer({ min: 0, max: 1_000_000 }), {
    maxLength: 20,
  }),
  sortKey: fc.constantFrom<WardrobeSortKey>(
    'createdAt',
    'updatedAt',
    'category',
  ),
})

const temperatureRangeScenarioArbitrary = fc.record({
  minTemp: fc.integer({ min: -50, max: 50 }),
  maxTemp: fc.integer({ min: -50, max: 50 }),
})

const itemDeletionScenarioArbitrary = fc.record({
  outfitIds: fc.uniqueArray(fc.uuid(), { minLength: 1, maxLength: 20 }),
})

const categoryValueArbitrary = fc.oneof(
  fc.constantFrom(...categories),
  fc.string(),
)

const createItem = (
  id: string,
  index: number,
  category: ItemCategory,
  primaryColor: ColorTag,
  tags: StyleTag[],
  weatherWeight: WeatherWeight,
): Item => {
  const timestamp = new Date(Date.UTC(2026, 0, index + 1)).toISOString()
  return {
    id,
    userId: 'user-under-test',
    imageUrl: `https://example.com/${id}.png`,
    category,
    primaryColor,
    name: `Item ${index}`,
    styleTags: tags,
    minTemp: -10,
    maxTemp: 25,
    rainSuitable: true,
    weatherWeight,
    createdAt: timestamp,
    updatedAt: timestamp,
    syncStatus: 'synced',
  }
}

const createOutfit = (id: string, index: number): Outfit => {
  const timestamp = new Date(Date.UTC(2026, 0, index + 1)).toISOString()
  return {
    id,
    userId: 'user-under-test',
    name: `Outfit ${index}`,
    isFavorite: false,
    createdAt: timestamp,
    updatedAt: timestamp,
    syncStatus: 'synced',
  }
}

describe('Feature: digital-wardrobe-pwa', () => {
  afterEach(async () => {
    await db.items.clear()
    await db.imageBlobs.clear()
    await db.outfits.clear()
    await db.outfitItems.clear()
    useWardrobeStore.setState({
      items: [],
      filters: {
        categories: [],
        colors: [],
        styleTags: [],
        weatherWeights: [],
      },
      sortKey: 'createdAt',
      hydrated: false,
      filteredSortedItems: [],
    })
  })

  it('Property 8: Wardrobe Filter Returns Only Matching Items — Validates: Requirements 3.9', async () => {
    await fc.assert(
      fc.asyncProperty(
        wardrobeScenarioArbitrary,
        async ({
          itemIds,
          itemCategories,
          itemColors,
          itemStyleTags,
          itemWeatherWeights,
          filters,
        }) => {
          await db.items.clear()
          const items = itemIds.map((id, index) =>
            createItem(
              id,
              index,
              itemCategories[index] ?? 'Top',
              itemColors[index] ?? 'Black',
              itemStyleTags[index] ?? ['Casual'],
              itemWeatherWeights[index] ?? 'Medium',
            ),
          )
          await db.items.bulkPut(items)

          await useWardrobeStore.getState().loadItems()
          useWardrobeStore.getState().setFilters(filters)

          const matchesFilters = (item: Item): boolean =>
            (filters.categories.length === 0 ||
              filters.categories.includes(item.category)) &&
            (filters.colors.length === 0 ||
              filters.colors.includes(item.primaryColor)) &&
            (filters.styleTags.length === 0 ||
              filters.styleTags.some((tag) => item.styleTags.includes(tag))) &&
            (filters.weatherWeights.length === 0 ||
              filters.weatherWeights.includes(item.weatherWeight))

          const actualIds = useWardrobeStore
            .getState()
            .filteredSortedItems.map((item) => item.id)
            .sort()
          const expectedIds = items
            .filter(matchesFilters)
            .map((item) => item.id)
            .sort()

          expect(actualIds).toEqual(expectedIds)
        },
      ),
      { numRuns: 100 },
    )
  })

  it('Property 9: Wardrobe Sort Produces Correctly Ordered Output — Validates: Requirements 3.10', async () => {
    await fc.assert(
      fc.asyncProperty(
        sortingScenarioArbitrary,
        async ({
          itemIds,
          itemCategories,
          createdAtOffsets,
          updatedAtOffsets,
          sortKey,
        }) => {
          await db.items.clear()
          const items = itemIds.map((id, index) => {
            const item = createItem(
              id,
              index,
              itemCategories[index] ?? 'Top',
              'Black',
              ['Casual'],
              'Medium',
            )
            const createdAtOffset = createdAtOffsets[index] ?? index
            const updatedAtOffset = updatedAtOffsets[index] ?? index
            return {
              ...item,
              createdAt: new Date(
                1_700_000_000_000 + createdAtOffset,
              ).toISOString(),
              updatedAt: new Date(
                1_700_000_000_000 + updatedAtOffset,
              ).toISOString(),
            }
          })
          await db.items.bulkPut(items)

          await useWardrobeStore.getState().loadItems()
          useWardrobeStore.getState().setSortKey(sortKey)

          const sortedItems = useWardrobeStore.getState().filteredSortedItems
          for (let index = 1; index < sortedItems.length; index += 1) {
            const previousItem = sortedItems[index - 1]
            const currentItem = sortedItems[index]

            if (sortKey === 'category') {
              expect(
                previousItem.category.localeCompare(currentItem.category),
              ).toBeLessThanOrEqual(0)
            } else {
              expect(Date.parse(previousItem[sortKey])).toBeLessThanOrEqual(
                Date.parse(currentItem[sortKey]),
              )
            }
          }
        },
      ),
      { numRuns: 100 },
    )
  })

  it('Property 5: Item Categories Are a Closed Set — Validates: Requirements 3.2', () => {
    const categorySet: ReadonlySet<string> = new Set(categories)

    fc.assert(
      fc.property(categoryValueArbitrary, (category) => {
        expect(isSupportedItemCategory(category)).toBe(
          categorySet.has(category),
        )
      }),
      { numRuns: 100 },
    )
  })

  it('Property 31: Temperature Range Validity — Validates: Requirements 3.3', async () => {
    await fc.assert(
      fc.asyncProperty(
        temperatureRangeScenarioArbitrary,
        async ({ minTemp, maxTemp }) => {
          await db.items.clear()
          useWardrobeStore.setState({
            items: [],
            filters: {
              categories: [],
              colors: [],
              styleTags: [],
              weatherWeights: [],
            },
            sortKey: 'createdAt',
            hydrated: false,
            filteredSortedItems: [],
          })
          vi.mocked(syncService.writeItem).mockClear()

          const existingItem = createItem(
            'item-for-temperature-update',
            0,
            'Top',
            'Black',
            ['Casual'],
            'Medium',
          )
          await db.items.put(existingItem)
          await useWardrobeStore.getState().loadItems()

          const draft: NewItem = {
            imageUrl: 'https://example.com/new-item.png',
            category: 'Top',
            primaryColor: 'Black',
            styleTags: ['Casual'],
            minTemp,
            maxTemp,
            rainSuitable: true,
            weatherWeight: 'Medium',
          }

          if (minTemp > maxTemp) {
            await expect(
              useWardrobeStore.getState().addItem(draft),
            ).rejects.toThrow(
              'Minimum temperature cannot exceed maximum temperature.',
            )
            await expect(
              useWardrobeStore.getState().updateItem(existingItem.id, {
                minTemp,
                maxTemp,
              }),
            ).rejects.toThrow(
              'Minimum temperature cannot exceed maximum temperature.',
            )
            expect(await db.items.count()).toBe(1)
            expect(syncService.writeItem).not.toHaveBeenCalled()
          } else {
            const addedItem = await useWardrobeStore.getState().addItem(draft)
            expect(addedItem.minTemp).toBeLessThanOrEqual(addedItem.maxTemp)

            await useWardrobeStore.getState().updateItem(existingItem.id, {
              minTemp,
              maxTemp,
            })
            const updatedItem = await db.items.get(existingItem.id)
            expect(updatedItem).toBeDefined()
            if (!updatedItem) {
              throw new Error('Updated item was not persisted.')
            }
            expect(updatedItem.minTemp).toBe(minTemp)
            expect(updatedItem.maxTemp).toBe(maxTemp)
            expect(updatedItem.minTemp).toBeLessThanOrEqual(updatedItem.maxTemp)
            expect(syncService.writeItem).toHaveBeenCalledTimes(2)
          }
        },
      ),
      { numRuns: 100 },
    )
  })

  it('persists uploaded image blobs for new and edited items', async () => {
    const newImage = new Blob(['new image'], { type: 'image/png' })
    const draft: NewItemDraft = {
      image: { kind: 'file', file: newImage },
      category: 'Top',
      primaryColor: 'Blue',
      name: 'New shirt',
      styleTags: ['Casual'],
      minTemp: 5,
      maxTemp: 20,
      rainSuitable: true,
      weatherWeight: 'Light',
    }

    const created = await useWardrobeStore.getState().addItem(draft)
    expect(created.imageLocalKey).toBe(`user-under-test/${created.id}`)
    expect(created.imageUrl).toBe(
      `https://storage.example/user-under-test/${created.id}`,
    )
    expect(
      await db.imageBlobs.get(`user-under-test/${created.id}`),
    ).toEqual({ key: `user-under-test/${created.id}`, blob: newImage })

    const replacementImage = new Blob(['replacement'], {
      type: 'image/jpeg',
    })
    await useWardrobeStore.getState().updateItem(
      created.id,
      { name: 'Updated shirt' },
      { kind: 'file', file: replacementImage },
    )

    const updated = await db.items.get(created.id)
    expect(updated?.name).toBe('Updated shirt')
    expect(await db.imageBlobs.get(`user-under-test/${created.id}`)).toEqual({
      key: `user-under-test/${created.id}`,
      blob: replacementImage,
    })
    expect(syncService.prepareItemImage).toHaveBeenCalledTimes(2)
  })

  it('removes the previous local blob when an edited item switches to a URL', async () => {
    const existingItem = createItem(
      'item-image-url-edit',
      0,
      'Top',
      'Blue',
      ['Casual'],
      'Medium',
    )
    const imageKey = `user-under-test/${existingItem.id}`
    const oldImage = new Blob(['old image'], { type: 'image/png' })
    existingItem.imageLocalKey = imageKey
    await db.items.put(existingItem)
    await db.imageBlobs.put({ key: imageKey, blob: oldImage })

    await useWardrobeStore.getState().updateItem(
      existingItem.id,
      {},
      { kind: 'url', url: 'https://example.com/new-image.png' },
    )

    const updated = await db.items.get(existingItem.id)
    expect(updated?.imageUrl).toBe('https://example.com/new-image.png')
    expect(updated?.imageLocalKey).toBeUndefined()
    expect(await db.imageBlobs.get(imageKey)).toBeUndefined()
  })

  it('Property 7: Item Deletion Removes All Outfit References — Validates: Requirements 3.8', async () => {
    await fc.assert(
      fc.asyncProperty(itemDeletionScenarioArbitrary, async ({ outfitIds }) => {
        await db.items.clear()
        await db.outfits.clear()
        await db.outfitItems.clear()
        vi.mocked(syncService.deleteEntity).mockClear()

        const itemToDelete = createItem(
          'item-to-delete',
          0,
          'Top',
          'Black',
          ['Casual'],
          'Medium',
        )
        const unrelatedItem = createItem(
          'unrelated-item',
          1,
          'Bottom',
          'Blue',
          ['Formal'],
          'Heavy',
        )
        const outfits = outfitIds.map(createOutfit)
        const outfitItemReferences: OutfitItem[] = outfits.flatMap(
          ({ id: outfitId }) => [
            { outfitId, itemId: itemToDelete.id },
            { outfitId, itemId: unrelatedItem.id },
          ],
        )

        await db.items.bulkPut([itemToDelete, unrelatedItem])
        await db.outfits.bulkPut(outfits)
        await db.outfitItems.bulkPut(outfitItemReferences)
        await useWardrobeStore.getState().loadItems()

        await useWardrobeStore.getState().deleteItem(itemToDelete.id)

        expect(await db.items.get(itemToDelete.id)).toBeUndefined()
        expect(
          await db.outfitItems.where('itemId').equals(itemToDelete.id).count(),
        ).toBe(0)
        expect(await db.outfits.count()).toBe(outfits.length)
        const remainingReferences = await db.outfitItems
          .where('itemId')
          .equals(unrelatedItem.id)
          .toArray()
        expect(
          remainingReferences.map(({ outfitId }) => outfitId).sort(),
        ).toEqual([...outfitIds].sort())
        expect(syncService.deleteEntity).toHaveBeenCalledWith(
          'items',
          itemToDelete.id,
          undefined,
        )
      }),
      { numRuns: 100 },
    )
  })
})
