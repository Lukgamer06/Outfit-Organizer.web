import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { rankOutfits, scoreOutfit } from './scoring'
import type {
  ColorTag,
  Item,
  Outfit,
  PreferenceProfile,
  StyleTag,
} from '@/types'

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

const outfitArbitrary: fc.Arbitrary<Outfit> = fc.record({
  id: fc.uuid(),
  userId: fc.uuid(),
  name: fc.string({ minLength: 1, maxLength: 50 }),
  isFavorite: fc.boolean(),
  createdAt: fc
    .integer({ min: 0, max: 1_000_000 })
    .map((milliseconds) =>
      new Date(1_700_000_000_000 + milliseconds).toISOString(),
    ),
  updatedAt: fc.constant('2026-01-01T00:00:00.000Z'),
  syncStatus: fc.constantFrom('synced', 'pending'),
})

const favoriteScenarioArbitrary = fc.record({
  outfit: outfitArbitrary,
  itemIds: fc.uniqueArray(fc.uuid(), { maxLength: 10 }),
  primaryColors: fc.array(fc.constantFrom(...colors), { maxLength: 10 }),
  itemStyleTags: fc.array(
    fc.array(fc.constantFrom(...styleTags), { maxLength: styleTags.length }),
    { maxLength: 10 },
  ),
})

const styleTagScenarioArbitrary = fc.record({
  outfit: outfitArbitrary,
  itemIds: fc.uniqueArray(fc.uuid(), { maxLength: 10 }),
  itemStyleTags: fc.array(
    fc.uniqueArray(fc.constantFrom(...styleTags), {
      maxLength: styleTags.length,
    }),
    { maxLength: 10 },
  ),
  preferredStyleTags: fc.uniqueArray(fc.constantFrom(...styleTags), {
    maxLength: styleTags.length,
  }),
})

const colorMatchScenarioArbitrary = fc.record({
  outfit: outfitArbitrary,
  itemIds: fc.uniqueArray(fc.uuid(), { maxLength: 10 }),
  primaryColors: fc.array(fc.constantFrom(...colors), { maxLength: 10 }),
  preferredColors: fc.uniqueArray(fc.constantFrom(...colors), {
    maxLength: colors.length,
  }),
})

const recentUsageScenarioArbitrary = fc.record({
  outfit: outfitArbitrary,
  itemIds: fc.uniqueArray(fc.uuid(), { minLength: 1, maxLength: 10 }),
  wasWornYesterday: fc.boolean(),
})

const outfitListArbitrary = fc.array(outfitArbitrary, {
  minLength: 1,
  maxLength: 20,
})

const createItem = (
  id: string,
  primaryColor: ColorTag,
  itemStyles: StyleTag[],
): Item => ({
  id,
  userId: 'user-under-test',
  imageUrl: 'https://example.com/item.png',
  category: 'Top',
  primaryColor,
  styleTags: itemStyles,
  minTemp: 0,
  maxTemp: 20,
  rainSuitable: true,
  weatherWeight: 'Medium',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  syncStatus: 'synced',
})

const preferences: PreferenceProfile = {
  userId: 'user-under-test',
  preferredColors: colors,
  preferredStyleTags: styleTags,
  updatedAt: '2026-01-01T00:00:00.000Z',
  syncStatus: 'synced',
}

describe('Feature: digital-wardrobe-pwa', () => {
  it('Property 13: Favorite Bonus Is Exactly +20 — Validates: Requirements 8.2', () => {
    fc.assert(
      fc.property(
        favoriteScenarioArbitrary,
        ({ outfit, itemIds, primaryColors, itemStyleTags }) => {
          const items = itemIds.map((id, index) =>
            createItem(
              id,
              primaryColors[index] ?? 'Black',
              itemStyleTags[index] ?? [],
            ),
          )
          const outfitItemsMap = new Map([[outfit.id, itemIds]])
          const yesterdayItemIds = new Set(itemIds)
          const nonFavoriteScore = scoreOutfit(
            { ...outfit, isFavorite: false },
            outfitItemsMap,
            items,
            preferences,
            yesterdayItemIds,
          )
          const favoriteScore = scoreOutfit(
            { ...outfit, isFavorite: true },
            outfitItemsMap,
            items,
            preferences,
            yesterdayItemIds,
          )

          expect(favoriteScore.breakdown.favorite).toBe(20)
          expect(nonFavoriteScore.breakdown.favorite).toBe(0)
          expect(favoriteScore.total - nonFavoriteScore.total).toBe(20)
        },
      ),
      { numRuns: 100 },
    )
  })

  it('Property 14: Style Tag Match Bonus Is Exactly +15 Per Match — Validates: Requirements 8.3', () => {
    fc.assert(
      fc.property(
        styleTagScenarioArbitrary,
        ({ outfit, itemIds, itemStyleTags, preferredStyleTags }) => {
          const items = itemIds.map((id, index) =>
            createItem(id, 'Black', itemStyleTags[index] ?? []),
          )
          const score = scoreOutfit(
            outfit,
            new Map([[outfit.id, itemIds]]),
            items,
            {
              ...preferences,
              preferredColors: [],
              preferredStyleTags,
            },
            new Set(),
          )
          const matchingTagCount = items
            .flatMap((item) => item.styleTags)
            .filter((tag) => preferredStyleTags.includes(tag)).length

          expect(score.breakdown.styleTagMatches).toBe(matchingTagCount * 15)
        },
      ),
      { numRuns: 100 },
    )
  })

  it('Property 15: Color Match Bonus Is Exactly +10 Per Match — Validates: Requirements 8.4', () => {
    fc.assert(
      fc.property(
        colorMatchScenarioArbitrary,
        ({ outfit, itemIds, primaryColors, preferredColors }) => {
          const items = itemIds.map((id, index) =>
            createItem(id, primaryColors[index] ?? 'Black', []),
          )
          const score = scoreOutfit(
            outfit,
            new Map([[outfit.id, itemIds]]),
            items,
            {
              ...preferences,
              preferredColors,
              preferredStyleTags: [],
            },
            new Set(),
          )
          const matchingColorCount = items.filter((item) =>
            preferredColors.includes(item.primaryColor),
          ).length

          expect(score.breakdown.colorMatches).toBe(matchingColorCount * 10)
        },
      ),
      { numRuns: 100 },
    )
  })

  it('Property 16: Recent Usage Penalty Is Exactly −5 — Validates: Requirements 8.5', () => {
    fc.assert(
      fc.property(
        recentUsageScenarioArbitrary,
        ({ outfit, itemIds, wasWornYesterday }) => {
          const items = itemIds.map((id) => createItem(id, 'Black', []))
          const score = scoreOutfit(
            outfit,
            new Map([[outfit.id, itemIds]]),
            items,
            {
              ...preferences,
              preferredColors: [],
              preferredStyleTags: [],
            },
            new Set(wasWornYesterday ? itemIds : []),
          )

          expect(score.breakdown.recentUsagePenalty).toBe(
            wasWornYesterday ? -5 : 0,
          )
        },
      ),
      { numRuns: 100 },
    )
  })

  it('Property 17: Suggestions Are Sorted by Descending Score with Recency Tie-Break — Validates: Requirements 8.6, 8.7', () => {
    fc.assert(
      fc.property(outfitListArbitrary, (outfits) => {
        const ranked = rankOutfits(
          outfits,
          new Map(),
          [],
          preferences,
          new Set(),
        )
        const scores = ranked.map((outfit) =>
          scoreOutfit(outfit, new Map(), [], preferences, new Set()),
        )

        for (let index = 1; index < ranked.length; index += 1) {
          const previousOutfit = ranked[index - 1]
          const currentOutfit = ranked[index]
          const previousScore = scores[index - 1]
          const currentScore = scores[index]

          expect(previousScore.total).toBeGreaterThanOrEqual(currentScore.total)

          if (previousScore.total === currentScore.total) {
            expect(Date.parse(previousOutfit.createdAt)).toBeGreaterThanOrEqual(
              Date.parse(currentOutfit.createdAt),
            )
          }
        }
      }),
      { numRuns: 100 },
    )
  })
})
