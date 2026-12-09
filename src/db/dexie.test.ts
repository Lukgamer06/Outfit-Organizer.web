import 'fake-indexeddb/auto'

import fc from 'fast-check'
import { afterEach, describe, expect, it } from 'vitest'
import { db } from './dexie'
import type {
  ColorTag,
  Item,
  ItemCategory,
  StyleTag,
  SyncStatus,
  WeatherWeight,
} from '../types'

const itemCategories: ItemCategory[] = [
  'Top',
  'Bottom',
  'Dress',
  'Footwear',
  'Accessory',
  'Outerwear',
]

const colorTags: ColorTag[] = [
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
const syncStatuses: SyncStatus[] = ['synced', 'pending']

const itemArbitrary = fc
  .record({
    id: fc.uuid(),
    userId: fc.uuid(),
    imageUrl: fc.webUrl(),
    imageLocalKey: fc.option(fc.string({ minLength: 1, maxLength: 80 })),
    category: fc.constantFrom(...itemCategories),
    primaryColor: fc.constantFrom(...colorTags),
    name: fc.option(fc.string({ maxLength: 80 })),
    styleTags: fc.array(fc.constantFrom(...styleTags), {
      minLength: 1,
      maxLength: styleTags.length,
    }),
    minTemp: fc.integer({ min: -50, max: 50 }),
    maxTemp: fc.integer({ min: -50, max: 50 }),
    rainSuitable: fc.boolean(),
    weatherWeight: fc.constantFrom(...weatherWeights),
    createdAt: fc.constant('2026-01-01T00:00:00.000Z'),
    updatedAt: fc.constant('2026-01-01T00:00:00.000Z'),
    syncStatus: fc.constantFrom(...syncStatuses),
  })
  .filter((item) => item.minTemp <= item.maxTemp)

describe('Feature: digital-wardrobe-pwa', () => {
  afterEach(async () => {
    await db.items.clear()
  })

  it('Property 6: Item Save Round-Trip Preserves All Metadata', async () => {
    await fc.assert(
      fc.asyncProperty(itemArbitrary, async (item: Item) => {
        await db.items.clear()
        await db.items.put(item)

        const saved = await db.items.get(item.id)

        expect(saved).toBeDefined()
        expect(saved?.category).toBe(item.category)
        expect(saved?.primaryColor).toBe(item.primaryColor)
        expect(saved?.name).toBe(item.name)
        expect(saved?.styleTags).toEqual(item.styleTags)
        expect(saved?.minTemp).toBe(item.minTemp)
        expect(saved?.maxTemp).toBe(item.maxTemp)
        expect(saved?.rainSuitable).toBe(item.rainSuitable)
        expect(saved?.weatherWeight).toBe(item.weatherWeight)
        expect(saved?.imageUrl).toBe(item.imageUrl)
      }),
      { numRuns: 100 },
    )
  })
})
