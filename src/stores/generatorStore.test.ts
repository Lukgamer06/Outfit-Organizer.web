import 'fake-indexeddb/auto'

import fc from 'fast-check'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db/dexie'
import { syncService } from '@/services/syncService'
import { useCalendarStore } from '@/stores/calendarStore'
import { useOutfitStore } from '@/stores/outfitStore'
import { usePreferencesStore } from '@/stores/preferencesStore'
import { useWardrobeStore } from '@/stores/wardrobeStore'
import type {
  ColorTag,
  Item,
  Outfit,
  OutfitAssignment,
  PreferenceProfile,
  StyleTag,
  WeatherData,
} from '@/types'
import {
  createGeneratorStore,
  type GeneratorDependencies,
  type WeatherService,
} from './generatorStore'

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
      writeItem: vi.fn(),
      writeOutfit: vi.fn(async (outfit: Outfit) => {
        await localDb.outfits.put({ ...outfit, syncStatus: 'pending' })
      }),
      writeAssignment: vi.fn(async (assignment: OutfitAssignment) => {
        await localDb.assignments.put({
          ...assignment,
          syncStatus: 'pending',
        })
      }),
      deleteEntity: vi.fn(),
      writePreferences: vi.fn(),
      writeFeedback: vi.fn(),
      flushPending: vi.fn(),
      startBackgroundSync: vi.fn(),
    },
  }
})

const weatherData: WeatherData = {
  location: 'Test location',
  minTemp: 10,
  maxTemp: 20,
  currentTemp: 15,
  isRaining: false,
  fetchedAt: '2026-01-01T00:00:00.000Z',
}

const colorTags: readonly ColorTag[] = [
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

const styleTags: readonly StyleTag[] = [
  'Casual',
  'Formal',
  'Sport',
  'Streetwear',
  'Business',
  'Party',
]

const activePreferencesArbitrary = fc
  .record({
    preferredColors: fc.array(fc.constantFrom(...colorTags), {
      maxLength: 4,
    }),
    preferredStyleTags: fc.array(fc.constantFrom(...styleTags), {
      maxLength: 4,
    }),
  })
  .filter(
    ({ preferredColors, preferredStyleTags }) =>
      preferredColors.length > 0 || preferredStyleTags.length > 0,
  )

const itemTraitsArbitrary = fc.record({
  primaryColor: fc.constantFrom(...colorTags),
  styleTags: fc.array(fc.constantFrom(...styleTags), {
    minLength: 1,
    maxLength: 3,
  }),
})

const rejectionScenarioArbitrary = fc.record({
  outfitCount: fc.integer({ min: 1, max: 5 }),
  rejectionIndices: fc.array(fc.integer({ min: 0, max: 100 }), {
    minLength: 1,
    maxLength: 8,
  }),
})

const createItem = (id: string, patch: Partial<Item> = {}): Item => ({
  id,
  userId: 'user-under-test',
  imageUrl: `https://example.com/${id}.png`,
  category: 'Top',
  primaryColor: 'Black',
  styleTags: ['Casual'],
  minTemp: -10,
  maxTemp: 30,
  rainSuitable: true,
  weatherWeight: 'Medium',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  syncStatus: 'synced',
  ...patch,
})

const createOutfit = (id: string, patch: Partial<Outfit> = {}): Outfit => ({
  id,
  userId: 'user-under-test',
  name: `Outfit ${id}`,
  isFavorite: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  syncStatus: 'synced',
  ...patch,
})

const createPreferences = (
  patch: Partial<PreferenceProfile> = {},
): PreferenceProfile => ({
  userId: 'user-under-test',
  preferredColors: [],
  preferredStyleTags: [],
  updatedAt: '2026-01-01T00:00:00.000Z',
  syncStatus: 'synced',
  ...patch,
})

const getCurrentPosition: GeneratorDependencies['getCurrentPosition'] = vi.fn(
  async () => ({ lat: 45, lon: -73 }),
)
const fetchWeather: WeatherService['fetchWeather'] = vi.fn(
  async () => weatherData,
)
const useGeneratorStore = createGeneratorStore({
  getCurrentPosition,
  weatherService: { fetchWeather },
})

const addCandidate = async (
  outfitId: string,
  item: Item,
  outfitPatch: Partial<Outfit> = {},
): Promise<void> => {
  const outfit = createOutfit(outfitId, outfitPatch)
  await Promise.all([
    db.items.put(item),
    db.outfits.put(outfit),
    db.outfitItems.put({ outfitId, itemId: item.id }),
  ])
}

const resetGeneratorScenario = async (): Promise<void> => {
  await Promise.all([
    db.items.clear(),
    db.outfits.clear(),
    db.outfitItems.clear(),
    db.assignments.clear(),
    db.preferences.clear(),
  ])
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
  useOutfitStore.setState({
    outfits: [],
    rejectedInSession: new Set<string>(),
  })
  usePreferencesStore.setState({
    profile: null,
    isLoading: false,
    error: null,
  })
  useCalendarStore.setState({
    mode: 'monthly',
    assignments: [],
    viewDate: new Date('2026-01-01T00:00:00.000Z'),
  })
  useGeneratorStore.setState({
    suggestions: [],
    weatherData: null,
    weatherError: null,
    isGenerating: false,
  })
  vi.mocked(getCurrentPosition).mockReset()
  vi.mocked(getCurrentPosition).mockResolvedValue({ lat: 45, lon: -73 })
  vi.mocked(fetchWeather).mockReset()
  vi.mocked(fetchWeather).mockResolvedValue(weatherData)
  vi.mocked(syncService.writeOutfit).mockClear()
  vi.mocked(syncService.writeAssignment).mockClear()
}

describe('generatorStore', () => {
  afterEach(async () => {
    await resetGeneratorScenario()
  })

  it('Property 21: Color and Style Preferences Are Satisfied by All Suggestions — Validates: Requirements 7.2', async () => {
    await fc.assert(
      fc.asyncProperty(
        activePreferencesArbitrary,
        fc.array(itemTraitsArbitrary, { maxLength: 5 }),
        async (preferences, generatedItemTraits) => {
          await resetGeneratorScenario()
          vi.mocked(getCurrentPosition).mockResolvedValue({ error: 'denied' })

          const matchingItem = createItem('matching-item', {
            primaryColor: preferences.preferredColors[0] ?? colorTags[0],
            styleTags: [preferences.preferredStyleTags[0] ?? styleTags[0]],
          })
          const generatedItems = generatedItemTraits.map((traits, index) =>
            createItem(`generated-item-${index}`, traits),
          )
          const items = [matchingItem, ...generatedItems]

          await Promise.all([
            ...items.map((item, index) =>
              addCandidate(`outfit-${index}`, item),
            ),
            db.preferences.put(createPreferences(preferences)),
          ])

          if (generatedItems.length > 0) {
            await db.outfits.put(createOutfit('mixed-outfit'))
            await db.outfitItems.bulkPut([
              { outfitId: 'mixed-outfit', itemId: matchingItem.id },
              {
                outfitId: 'mixed-outfit',
                itemId: generatedItems[0].id,
              },
            ])
          }

          await useGeneratorStore.getState().generateSuggestions()
          const suggestions = useGeneratorStore.getState().suggestions

          expect(suggestions.length).toBeGreaterThan(0)
          const suggestionItems = await db.outfitItems
            .where('outfitId')
            .anyOf(suggestions.map((outfit) => outfit.id))
            .toArray()
          const itemsById = new Map(items.map((item) => [item.id, item]))

          for (const { itemId } of suggestionItems) {
            const item = itemsById.get(itemId)
            expect(item).toBeDefined()
            if (!item) {
              throw new Error(
                `Suggested outfit references unknown item: ${itemId}`,
              )
            }
            if (preferences.preferredColors.length > 0) {
              expect(preferences.preferredColors).toContain(item.primaryColor)
            }
            if (preferences.preferredStyleTags.length > 0) {
              expect(
                item.styleTags.some((tag) =>
                  preferences.preferredStyleTags.includes(tag),
                ),
              ).toBe(true)
            }
          }
        },
      ),
      { numRuns: 100 },
    )
  })

  it('Property 22: Rejected Outfits Are Not Repeated Within a Session — Validates: Requirements 7.4', async () => {
    await fc.assert(
      fc.asyncProperty(
        rejectionScenarioArbitrary,
        async ({ outfitCount, rejectionIndices }) => {
          await resetGeneratorScenario()
          vi.mocked(getCurrentPosition).mockResolvedValue({ error: 'denied' })
          await Promise.all(
            Array.from({ length: outfitCount }, (_, index) =>
              addCandidate(
                `session-outfit-${index}`,
                createItem(`session-item-${index}`),
              ),
            ),
          )

          await useGeneratorStore.getState().generateSuggestions()

          for (const rejectionIndex of rejectionIndices) {
            const currentSuggestions = useGeneratorStore.getState().suggestions
            if (currentSuggestions.length === 0) {
              break
            }

            const rejectedOutfit =
              currentSuggestions[rejectionIndex % currentSuggestions.length]
            useGeneratorStore.getState().rejectSuggestion(rejectedOutfit.id)

            const rejectedInSession =
              useOutfitStore.getState().rejectedInSession
            expect(rejectedInSession.has(rejectedOutfit.id)).toBe(true)
            expect(
              useGeneratorStore
                .getState()
                .suggestions.some(({ id }) => rejectedInSession.has(id)),
            ).toBe(false)

            await useGeneratorStore.getState().generateSuggestions()
            expect(
              useGeneratorStore
                .getState()
                .suggestions.some(({ id }) => rejectedInSession.has(id)),
            ).toBe(false)
          }
        },
      ),
      { numRuns: 100 },
    )
  })

  it('filters by weather and preferences, then prioritizes and ranks outfits', async () => {
    await Promise.all([
      addCandidate('weather-priority', createItem('medium-item')),
      addCandidate(
        'score-priority',
        createItem('light-item', { weatherWeight: 'Light' }),
        { isFavorite: true },
      ),
      addCandidate(
        'preference-excluded',
        createItem('blue-item', { primaryColor: 'Blue' }),
      ),
      addCandidate(
        'style-excluded',
        createItem('formal-item', { styleTags: ['Formal'] }),
      ),
      addCandidate(
        'weather-excluded',
        createItem('cold-item', { minTemp: 25, maxTemp: 35 }),
      ),
      db.preferences.put(
        createPreferences({
          preferredColors: ['Black'],
          preferredStyleTags: ['Casual'],
        }),
      ),
    ])

    await useGeneratorStore.getState().generateSuggestions()

    expect(
      useGeneratorStore.getState().suggestions.map(({ id }) => id),
    ).toEqual(['score-priority', 'weather-priority'])
    expect(useGeneratorStore.getState().weatherData).toEqual(weatherData)
    expect(useGeneratorStore.getState().weatherError).toBeNull()
    expect(fetchWeather).toHaveBeenCalledWith(45, -73)
    expect(useGeneratorStore.getState().isGenerating).toBe(false)
  })

  it('generates without weather filtering and reports denied location', async () => {
    vi.mocked(getCurrentPosition).mockResolvedValue({ error: 'denied' })
    await addCandidate(
      'weather-incompatible',
      createItem('too-cold', { minTemp: 25, maxTemp: 35 }),
    )

    await useGeneratorStore.getState().generateSuggestions()

    expect(
      useGeneratorStore.getState().suggestions.map(({ id }) => id),
    ).toEqual(['weather-incompatible'])
    expect(useGeneratorStore.getState().weatherData).toBeNull()
    expect(useGeneratorStore.getState().weatherError).toBe('denied')
    expect(fetchWeather).not.toHaveBeenCalled()
  })

  it.each(['timeout', 'unavailable'] as const)(
    'generates without weather filtering and reports location %s',
    async (error) => {
      vi.mocked(getCurrentPosition).mockResolvedValue({ error })
      await addCandidate(
        `location-${error}`,
        createItem(`location-${error}-item`, { minTemp: 25, maxTemp: 35 }),
      )

      await useGeneratorStore.getState().generateSuggestions()

      expect(
        useGeneratorStore.getState().suggestions.map(({ id }) => id),
      ).toEqual([`location-${error}`])
      expect(useGeneratorStore.getState().weatherData).toBeNull()
      expect(useGeneratorStore.getState().weatherError).toBe(error)
      expect(fetchWeather).not.toHaveBeenCalled()
    },
  )

  it('falls back to unfiltered suggestions on weather service errors', async () => {
    vi.mocked(fetchWeather).mockRejectedValue({ reason: 'api_error' })
    await addCandidate(
      'weather-unavailable',
      createItem('weather-unavailable-item', { minTemp: 25, maxTemp: 35 }),
    )

    await useGeneratorStore.getState().generateSuggestions()

    expect(
      useGeneratorStore.getState().suggestions.map(({ id }) => id),
    ).toEqual(['weather-unavailable'])
    expect(useGeneratorStore.getState().weatherData).toBeNull()
    expect(useGeneratorStore.getState().weatherError).toBe('api_error')
  })

  it('rejects a suggestion for the session and does not return it again', async () => {
    await Promise.all([
      addCandidate('first', createItem('first-item')),
      addCandidate('second', createItem('second-item')),
    ])

    await useGeneratorStore.getState().generateSuggestions()
    const [firstSuggestion] = useGeneratorStore.getState().suggestions
    useGeneratorStore.getState().rejectSuggestion(firstSuggestion.id)

    expect(
      useGeneratorStore.getState().suggestions.map(({ id }) => id),
    ).not.toContain(firstSuggestion.id)
    expect(
      useOutfitStore.getState().rejectedInSession.has(firstSuggestion.id),
    ).toBe(true)

    await useGeneratorStore.getState().generateSuggestions()
    expect(
      useGeneratorStore.getState().suggestions.map(({ id }) => id),
    ).not.toContain(firstSuggestion.id)
  })

  it('accepts a suggestion by saving it or assigning it to a date', async () => {
    await addCandidate('suggestion', createItem('suggested-item'))
    vi.mocked(getCurrentPosition).mockResolvedValue({ error: 'denied' })
    await useGeneratorStore.getState().generateSuggestions()

    await useGeneratorStore.getState().acceptSuggestion('suggestion', 'save', {
      name: 'Saved suggestion',
    })
    const savedOutfit = (await db.outfits.toArray()).find(
      (outfit) => outfit.name === 'Saved suggestion',
    )
    expect(savedOutfit).toBeDefined()
    expect(
      await db.outfitItems
        .where('outfitId')
        .equals(savedOutfit?.id ?? '')
        .count(),
    ).toBe(1)

    await useGeneratorStore
      .getState()
      .acceptSuggestion('suggestion', 'assign', { date: '2026-12-01' })
    expect(
      await db.assignments.where('date').equals('2026-12-01').first(),
    ).toMatchObject({ outfitId: 'suggestion' })
    expect(syncService.writeAssignment).toHaveBeenCalledTimes(1)
  })
})
