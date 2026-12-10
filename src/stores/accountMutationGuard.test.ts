import 'fake-indexeddb/auto'

import type { Session } from '@supabase/supabase-js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db/dexie'
import { subscribeToAccountChanges } from '@/stores/accountDataReset'
import { useAuthStore } from '@/stores/authStore'
import { useCalendarStore } from '@/stores/calendarStore'
import {
  useGeneratorStore,
  createGeneratorStore,
} from '@/stores/generatorStore'
import { useOutfitStore } from '@/stores/outfitStore'
import { usePreferencesStore } from '@/stores/preferencesStore'
import { useWardrobeStore } from '@/stores/wardrobeStore'
import type { Item, Outfit, PreferenceProfile, WeatherData } from '@/types'

const authMocks = vi.hoisted(() => ({
  onAuthStateChange: vi.fn(),
}))

vi.mock('@/services/supabase', () => ({
  supabase: { auth: authMocks },
}))

const syncMocks = vi.hoisted(() => ({
  writeItem: vi.fn(),
  writeOutfit: vi.fn(),
  writeAssignment: vi.fn(),
  writePreferences: vi.fn(),
  deleteEntity: vi.fn(),
}))

vi.mock('@/services/syncService', () => ({ syncService: syncMocks }))

const sessionFor = (userId: string): Session =>
  ({ user: { id: userId } }) as Session

const deferred = <T>() => {
  let resolve!: (value: T | PromiseLike<T>) => void
  const promise = new Promise<T>((finish) => {
    resolve = finish
  })
  return { promise, resolve }
}

const createItem = (id: string, userId: string): Item => ({
  id,
  userId,
  imageUrl: `https://example.com/${id}.png`,
  category: 'Top',
  primaryColor: 'Blue',
  styleTags: ['Casual'],
  minTemp: 0,
  maxTemp: 20,
  rainSuitable: true,
  weatherWeight: 'Medium',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  syncStatus: 'synced',
})

const createOutfit = (id: string, userId: string): Outfit => ({
  id,
  userId,
  name: `Outfit ${id}`,
  isFavorite: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  syncStatus: 'synced',
})

describe('pending mutations across account changes', () => {
  beforeEach(async () => {
    await Promise.all([
      db.items.clear(),
      db.outfits.clear(),
      db.outfitItems.clear(),
      db.assignments.clear(),
      db.preferences.clear(),
    ])
    vi.clearAllMocks()
    useAuthStore.setState({ session: null })
  })

  afterEach(() => {
    useAuthStore.setState({ session: null })
  })

  it('does not add an A wardrobe mutation to B state', async () => {
    const unsubscribe = subscribeToAccountChanges()
    try {
      useAuthStore.setState({ session: sessionFor('user-a') })
      const write = deferred<void>()
      syncMocks.writeItem.mockImplementationOnce(async (item: Item) => {
        await write.promise
        await db.items.put(item)
      })

      const mutation = useWardrobeStore.getState().addItem({
        image: { kind: 'url', url: 'https://example.com/a.png' },
        category: 'Top',
        primaryColor: 'Blue',
        styleTags: ['Casual'],
        minTemp: 0,
        maxTemp: 20,
        rainSuitable: true,
        weatherWeight: 'Medium',
      })

      await vi.waitFor(() => expect(syncMocks.writeItem).toHaveBeenCalled())
      useAuthStore.setState({ session: sessionFor('user-b') })
      useWardrobeStore.setState({
        items: [createItem('item-b', 'user-b')],
      })

      write.resolve()
      await mutation

      expect(
        useWardrobeStore.getState().items.map((item) => item.userId),
      ).toEqual(['user-b'])
    } finally {
      unsubscribe()
    }
  })

  it('does not add an A outfit mutation to B state', async () => {
    const unsubscribe = subscribeToAccountChanges()
    try {
      useAuthStore.setState({ session: sessionFor('user-a') })
      await db.items.put(createItem('item-a', 'user-a'))
      const write = deferred<void>()
      syncMocks.writeOutfit.mockImplementationOnce(async () => {
        await write.promise
      })

      const mutation = useOutfitStore
        .getState()
        .createOutfit({ name: 'A outfit', isFavorite: false }, ['item-a'])

      await vi.waitFor(() => expect(syncMocks.writeOutfit).toHaveBeenCalled())
      useAuthStore.setState({ session: sessionFor('user-b') })
      useOutfitStore.setState({
        outfits: [createOutfit('outfit-b', 'user-b')],
      })

      write.resolve()
      await mutation

      expect(
        useOutfitStore.getState().outfits.map((outfit) => outfit.userId),
      ).toEqual(['user-b'])
    } finally {
      unsubscribe()
    }
  })

  it('does not add an A calendar mutation to B state', async () => {
    const unsubscribe = subscribeToAccountChanges()
    try {
      useAuthStore.setState({ session: sessionFor('user-a') })
      await db.outfits.put(createOutfit('outfit-a', 'user-a'))
      const write = deferred<void>()
      syncMocks.writeAssignment.mockImplementationOnce(async () => {
        await write.promise
      })

      const mutation = useCalendarStore
        .getState()
        .assignOutfit('2026-01-01', 'outfit-a')

      await vi.waitFor(() =>
        expect(syncMocks.writeAssignment).toHaveBeenCalled(),
      )
      useAuthStore.setState({ session: sessionFor('user-b') })
      useCalendarStore.setState({ assignments: [], itemsByOutfit: new Map() })

      write.resolve()
      await mutation

      expect(useCalendarStore.getState().assignments).toEqual([])
    } finally {
      unsubscribe()
    }
  })

  it('does not add an A preference mutation to B state', async () => {
    const unsubscribe = subscribeToAccountChanges()
    try {
      useAuthStore.setState({ session: sessionFor('user-a') })
      const write = deferred<void>()
      syncMocks.writePreferences.mockImplementationOnce(
        async (profile: PreferenceProfile) => {
          await write.promise
          await db.preferences.put(profile)
        },
      )

      const profileB: PreferenceProfile = {
        userId: 'user-b',
        preferredColors: ['Blue'],
        preferredStyleTags: ['Casual'],
        updatedAt: '2026-01-01T00:00:00.000Z',
        syncStatus: 'synced',
      }
      const mutation = usePreferencesStore.getState().savePreferences({
        preferredColors: ['Red'],
        preferredStyleTags: [],
      })

      await vi.waitFor(() =>
        expect(syncMocks.writePreferences).toHaveBeenCalled(),
      )
      useAuthStore.setState({ session: sessionFor('user-b') })
      usePreferencesStore.setState({ profile: profileB })

      write.resolve()
      await expect(mutation).resolves.toBeUndefined()

      expect(usePreferencesStore.getState().profile).toEqual(profileB)
    } finally {
      unsubscribe()
    }
  })

  it('does not publish A generator results after switching to B', async () => {
    const unsubscribe = subscribeToAccountChanges()
    try {
      useAuthStore.setState({ session: sessionFor('user-a') })
      const weather = deferred<WeatherData>()
      const store = createGeneratorStore({
        weatherService: {
          fetchWeather: vi.fn(() => weather.promise),
        },
        getCurrentPosition: vi.fn(async () => ({
          lat: 0,
          lon: 0,
        })),
      })

      await db.items.clear()
      await db.outfits.clear()
      await db.outfitItems.clear()
      const mutation = store.getState().generateSuggestions()

      useAuthStore.setState({ session: sessionFor('user-b') })
      useGeneratorStore.setState({
        suggestions: [],
        weatherData: null,
        weatherError: null,
      })
      weather.resolve({
        location: 'A',
        minTemp: 10,
        maxTemp: 20,
        currentTemp: 15,
        isRaining: false,
        fetchedAt: '2026-01-01T00:00:00.000Z',
      })
      await mutation

      expect(store.getState().suggestions).toEqual([])
    } finally {
      unsubscribe()
    }
  })
})
