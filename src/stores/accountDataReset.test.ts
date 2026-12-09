import 'fake-indexeddb/auto'

import type { Session } from '@supabase/supabase-js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db/dexie'
import type { Item } from '@/types'
import { useAuthStore } from '@/stores/authStore'
import { subscribeToAccountChanges } from '@/stores/accountDataReset'
import { useWardrobeStore } from '@/stores/wardrobeStore'

const authMocks = vi.hoisted(() => ({
  onAuthStateChange: vi.fn(),
  signInWithPassword: vi.fn(),
  signOut: vi.fn(async () => ({ error: null })),
}))

vi.mock('@/services/supabase', () => ({
  supabase: { auth: authMocks },
}))

const sessionFor = (userId: string): Session =>
  ({ user: { id: userId } }) as Session

const createItem = (userId: string, id: string): Item => ({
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

describe('account-scoped Zustand data', () => {
  afterEach(async () => {
    await db.items.clear()
    authMocks.signInWithPassword.mockReset()
    authMocks.signOut.mockClear()
    useAuthStore.setState({ session: null })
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

  it('clears User A wardrobe data between logout and User B login', async () => {
    const unsubscribe = subscribeToAccountChanges()
    try {
      const userASession = sessionFor('user-a')
      authMocks.signInWithPassword.mockResolvedValueOnce({
        data: { session: userASession, user: userASession.user },
        error: null,
      })
      await useAuthStore.getState().signIn('user-a@example.com', 'password123')
      await db.items.put(createItem('user-a', 'user-a-item'))
      await useWardrobeStore.getState().loadItems()

      expect(
        useWardrobeStore.getState().items.map(({ userId }) => userId),
      ).toEqual(['user-a'])

      await useAuthStore.getState().signOut()
      expect(useWardrobeStore.getState().items).toEqual([])
      expect(useWardrobeStore.getState().hydrated).toBe(false)

      const userBSession = sessionFor('user-b')
      authMocks.signInWithPassword.mockResolvedValueOnce({
        data: { session: userBSession, user: userBSession.user },
        error: null,
      })
      await useAuthStore.getState().signIn('user-b@example.com', 'password123')
      expect(useWardrobeStore.getState().items).toEqual([])
      await db.items.put(createItem('user-b', 'user-b-item'))
      await useWardrobeStore.getState().loadItems()

      expect(
        useWardrobeStore.getState().items.map(({ userId }) => userId),
      ).toEqual(['user-b'])
    } finally {
      unsubscribe()
    }
  })
})
