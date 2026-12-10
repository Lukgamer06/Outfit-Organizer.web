import { create } from 'zustand'
import { db } from '@/db/dexie'
import { rankOutfits } from '@/lib/scoring'
import {
  filterItemsByWeather,
  getPreferredWeatherWeight,
  prioritizeByWeatherWeight,
} from '@/lib/weatherFilter'
import { weatherService } from '@/services/weatherService'
import { useCalendarStore } from '@/stores/calendarStore'
import { useAuthStore } from '@/stores/authStore'
import { useOutfitStore } from '@/stores/outfitStore'
import { usePreferencesStore } from '@/stores/preferencesStore'
import { useWardrobeStore } from '@/stores/wardrobeStore'
import {
  getCurrentPositionWithTimeout,
  type GeolocationResult,
} from '@/hooks/useGeolocation'
import {
  captureAccountScope,
  isAccountScopeActive,
} from '@/stores/accountScope'
import type {
  Item,
  Outfit,
  OutfitItem,
  PreferenceProfile,
  WeatherData,
} from '@/types'

export type WeatherError =
  | 'timeout'
  | 'api_error'
  | 'network'
  | 'denied'
  | 'unavailable'

export interface WeatherService {
  fetchWeather(lat: number, lon: number): Promise<WeatherData>
}

export interface GeneratorDependencies {
  getCurrentPosition(): Promise<GeolocationResult>
  weatherService: WeatherService
}

export interface GeneratorState {
  suggestions: Outfit[]
  weatherData: WeatherData | null
  weatherError: WeatherError | null
  isGenerating: boolean
  generateSuggestions(): Promise<void>
  rejectSuggestion(outfitId: string): void
  acceptSuggestion(
    outfitId: string,
    action: 'save' | 'assign',
    payload: { name?: string; date?: string },
  ): Promise<void>
}

interface WeatherResolution {
  data: WeatherData | null
  error: WeatherError | null
}

interface ScoringInput {
  outfits: Outfit[]
  outfitItemsMap: Map<string, string[]>
  items: Item[]
  preferences: PreferenceProfile
  yesterdayItemIds: Set<string>
}

const weatherErrors: ReadonlySet<string> = new Set([
  'timeout',
  'api_error',
  'network',
  'denied',
  'unavailable',
])

const isWeatherError = (reason: string): reason is WeatherError =>
  weatherErrors.has(reason)

const getWeatherError = (error: unknown): WeatherError => {
  if (typeof error === 'object' && error !== null && 'reason' in error) {
    const reason = error.reason
    if (typeof reason === 'string' && isWeatherError(reason)) {
      return reason
    }
  }

  if (error instanceof Error && /timeout/i.test(error.name)) {
    return 'timeout'
  }

  return 'network'
}

const getDateKey = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

const getYesterdayDateKey = (): string => {
  const yesterday = new Date()
  yesterday.setDate(yesterday.getDate() - 1)
  return getDateKey(yesterday)
}

const hasPreferenceMatch = (
  item: Item,
  preferences: PreferenceProfile,
): boolean =>
  (preferences.preferredColors.length === 0 ||
    preferences.preferredColors.includes(item.primaryColor)) &&
  (preferences.preferredStyleTags.length === 0 ||
    item.styleTags.some((tag) => preferences.preferredStyleTags.includes(tag)))

const buildOutfitItemsMap = (
  outfits: Outfit[],
  records: OutfitItem[],
): Map<string, string[]> => {
  const outfitItemsMap = new Map<string, string[]>(
    outfits.map((outfit) => [outfit.id, []]),
  )

  for (const record of records) {
    outfitItemsMap.get(record.outfitId)?.push(record.itemId)
  }

  return outfitItemsMap
}

const getScoringInput = async (): Promise<ScoringInput> => {
  await Promise.all([
    useWardrobeStore.getState().loadItems(),
    useOutfitStore.getState().loadOutfits(),
    usePreferencesStore.getState().loadPreferences(),
    useCalendarStore.getState().loadAssignments(),
  ])

  const userId = useAuthStore.getState().session?.user.id
  if (!userId) {
    throw new Error('An authenticated session is required for suggestions.')
  }

  const items = useWardrobeStore.getState().items
  const outfits = useOutfitStore.getState().outfits
  const profile = usePreferencesStore.getState().profile
  const preferences: PreferenceProfile = profile ?? {
    userId,
    preferredColors: [],
    preferredStyleTags: [],
    updatedAt: new Date().toISOString(),
    syncStatus: 'synced',
  }
  const assignments = useCalendarStore.getState().assignments
  const outfitItemRecords =
    outfits.length === 0
      ? []
      : await db.outfitItems
          .where('outfitId')
          .anyOf(outfits.map((outfit) => outfit.id))
          .toArray()
  const outfitItemsMap = buildOutfitItemsMap(outfits, outfitItemRecords)
  const yesterdayOutfitIds = new Set(
    assignments
      .filter((assignment) => assignment.date === getYesterdayDateKey())
      .map((assignment) => assignment.outfitId),
  )
  const yesterdayItemIds = new Set(
    outfitItemRecords
      .filter((record) => yesterdayOutfitIds.has(record.outfitId))
      .map((record) => record.itemId),
  )

  return { outfits, outfitItemsMap, items, preferences, yesterdayItemIds }
}

const resolveWeather = async (
  dependencies: GeneratorDependencies,
): Promise<WeatherResolution> => {
  try {
    const location = await dependencies.getCurrentPosition()
    if ('error' in location) {
      return {
        data: null,
        error: location.error,
      }
    }

    try {
      const data = await dependencies.weatherService.fetchWeather(
        location.lat,
        location.lon,
      )
      return { data, error: null }
    } catch (error: unknown) {
      return { data: null, error: getWeatherError(error) }
    }
  } catch (error: unknown) {
    return { data: null, error: getWeatherError(error) }
  }
}

const rankCandidates = (
  input: ScoringInput,
  weatherData: WeatherData | null,
): Outfit[] => {
  const compatibleItems = weatherData
    ? filterItemsByWeather(input.items, weatherData)
    : input.items
  const prioritizedItems = weatherData
    ? prioritizeByWeatherWeight(
        compatibleItems,
        getPreferredWeatherWeight(weatherData),
      )
    : compatibleItems
  const eligibleItems = prioritizedItems.filter((item) =>
    hasPreferenceMatch(item, input.preferences),
  )
  const eligibleItemIds = new Set(eligibleItems.map((item) => item.id))
  const candidates = input.outfits.filter((outfit) => {
    const itemIds = input.outfitItemsMap.get(outfit.id) ?? []
    return (
      itemIds.length > 0 &&
      itemIds.every((itemId) => eligibleItemIds.has(itemId))
    )
  })

  const rank = (outfits: Outfit[]): Outfit[] =>
    rankOutfits(
      outfits,
      input.outfitItemsMap,
      eligibleItems,
      input.preferences,
      input.yesterdayItemIds,
    )

  if (!weatherData) {
    return rank(candidates)
  }

  const preferredItemIds = new Set(
    compatibleItems
      .filter(
        (item) => item.weatherWeight === getPreferredWeatherWeight(weatherData),
      )
      .map((item) => item.id),
  )
  const preferredOutfits = candidates.filter((outfit) =>
    (input.outfitItemsMap.get(outfit.id) ?? []).every((itemId) =>
      preferredItemIds.has(itemId),
    ),
  )
  const otherOutfits = candidates.filter(
    (outfit) => !preferredOutfits.includes(outfit),
  )

  return [...rank(preferredOutfits), ...rank(otherOutfits)]
}

export const createGeneratorStore = (dependencies: GeneratorDependencies) =>
  create<GeneratorState>()((set, get) => ({
    suggestions: [],
    weatherData: null,
    weatherError: null,
    isGenerating: false,

    async generateSuggestions() {
      const scope = captureAccountScope()
      set({
        isGenerating: true,
        weatherData: null,
        weatherError: null,
        suggestions: [],
      })

      try {
        const [weather, scoringInput] = await Promise.all([
          resolveWeather(dependencies),
          getScoringInput(),
        ])
        if (!isAccountScopeActive(scope)) {
          return
        }
        const rejectedInSession = useOutfitStore.getState().rejectedInSession
        const suggestions = rankCandidates(scoringInput, weather.data).filter(
          (outfit) => !rejectedInSession.has(outfit.id),
        )

        set({
          suggestions,
          weatherData: weather.data,
          weatherError: weather.error,
        })
      } finally {
        if (isAccountScopeActive(scope)) set({ isGenerating: false })
      }
    },

    rejectSuggestion(outfitId) {
      const scope = captureAccountScope()
      if (!isAccountScopeActive(scope)) return
      const rejectedInSession = new Set(
        useOutfitStore.getState().rejectedInSession,
      )
      rejectedInSession.add(outfitId)
      useOutfitStore.setState({ rejectedInSession })
      set({
        suggestions: get().suggestions.filter(
          (suggestion) => suggestion.id !== outfitId,
        ),
      })
    },

    async acceptSuggestion(outfitId, action, payload) {
      const scope = captureAccountScope()
      if (!isAccountScopeActive(scope)) {
        throw new Error('Cannot accept unavailable outfit suggestion.')
      }
      const suggestion = get().suggestions.find(
        (candidate) => candidate.id === outfitId,
      )
      if (!suggestion) {
        throw new Error(
          `Cannot accept unavailable outfit suggestion: ${outfitId}`,
        )
      }

      switch (action) {
        case 'save': {
          const userId = useAuthStore.getState().session?.user.id
          if (!userId || suggestion.userId !== userId) {
            throw new Error('Cannot save an unavailable outfit suggestion.')
          }
          if (payload.name === undefined) {
            throw new Error('Saving a suggestion requires an outfit name.')
          }
          const itemIds = (
            await db.outfitItems
              .where('outfitId')
              .equals(suggestion.id)
              .toArray()
          ).map((record) => record.itemId)
          await useOutfitStore
            .getState()
            .createOutfit({ name: payload.name, isFavorite: false }, itemIds)
          return
        }
        case 'assign': {
          if (payload.date === undefined) {
            throw new Error('Assigning a suggestion requires a calendar date.')
          }
          await useCalendarStore
            .getState()
            .assignOutfit(payload.date, suggestion.id)
          return
        }
        default:
          throw new Error('Unsupported outfit suggestion acceptance action.')
      }
    },
  }))

export const useGeneratorStore = createGeneratorStore({
  getCurrentPosition: getCurrentPositionWithTimeout,
  weatherService,
})
