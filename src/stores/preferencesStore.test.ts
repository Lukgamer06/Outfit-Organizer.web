import 'fake-indexeddb/auto'

import fc from 'fast-check'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db/dexie'
import type { PreferenceProfile } from '@/types'
import { usePreferencesStore } from './preferencesStore'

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
      writePreferences: vi.fn(async (profile: PreferenceProfile) => {
        await localDb.preferences.put({
          ...profile,
          syncStatus: 'pending',
        })
      }),
    },
  }
})

const profile: PreferenceProfile = {
  userId: 'user-under-test',
  preferredColors: ['Blue', 'Black'],
  preferredStyleTags: ['Casual', 'Business'],
  updatedAt: '2026-01-01T00:00:00.000Z',
  syncStatus: 'synced',
}

const colorTags = [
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
] as const

const colorTagSet: ReadonlySet<string> = new Set(colorTags)

const preferredColorsArbitrary = fc.oneof(
  fc.array(fc.constantFrom(...colorTags), { maxLength: 10 }),
  fc
    .tuple(
      fc.array(fc.constantFrom(...colorTags), { maxLength: 10 }),
      fc.string({ maxLength: 20 }),
    )
    .map(([validColors, suffix]) => [...validColors, `unsupported:${suffix}`]),
)

describe('Feature: digital-wardrobe-pwa', () => {
  afterEach(async () => {
    await db.preferences.clear()
    usePreferencesStore.setState({
      profile: null,
      isLoading: false,
      error: null,
    })
  })

  it('loads the signed-in user preference profile from Dexie', async () => {
    await db.preferences.put(profile)

    await usePreferencesStore.getState().loadPreferences()

    expect(usePreferencesStore.getState().profile).toEqual(profile)
  })

  it('saves valid preferences locally through SyncService', async () => {
    const draft = {
      preferredColors: ['Blue', 'Black'] as const,
      preferredStyleTags: ['Casual', 'Business'] as const,
    }

    await usePreferencesStore.getState().savePreferences({
      preferredColors: [...draft.preferredColors],
      preferredStyleTags: [...draft.preferredStyleTags],
    })

    const savedProfile = await db.preferences.get('user-under-test')
    expect(savedProfile).toMatchObject({
      ...draft,
      userId: 'user-under-test',
      syncStatus: 'pending',
    })
    expect(usePreferencesStore.getState().profile).toEqual(savedProfile)
  })

  it('Property 30: Preferred Colors Are a Closed Set — Validates: Requirements 7.1', async () => {
    await fc.assert(
      fc.asyncProperty(preferredColorsArbitrary, async (preferredColors) => {
        await db.preferences.clear()
        const allColorsSupported = preferredColors.every((color) =>
          colorTagSet.has(color),
        )
        const save = usePreferencesStore.getState().savePreferences({
          preferredColors,
          preferredStyleTags: [],
        })

        if (allColorsSupported) {
          await save
          expect(
            (await db.preferences.get('user-under-test'))?.preferredColors,
          ).toEqual(preferredColors)
        } else {
          await expect(save).rejects.toThrow(
            'Preferred colors must use supported ColorTag values.',
          )
          expect(await db.preferences.get('user-under-test')).toBeUndefined()
        }
      }),
      { numRuns: 100 },
    )
  })
})
