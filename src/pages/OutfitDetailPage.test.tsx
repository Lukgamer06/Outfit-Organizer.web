import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Outfit } from '@/types'

const hookMocks = vi.hoisted(() => {
  const effects: Array<() => void | (() => void)> = []
  const stateSetters: Array<ReturnType<typeof vi.fn>> = []

  return {
    effects,
    stateSetters,
    useCallback: vi.fn((callback: unknown) => callback),
    useEffect: vi.fn((effect: () => void | (() => void)) => {
      effects.push(effect)
    }),
    useRef: vi.fn((initial: unknown) => ({ current: initial })),
    useState: vi.fn((initial: unknown) => {
      const setter = vi.fn()
      stateSetters.push(setter)
      return [initial, setter]
    }),
    reset: () => {
      effects.length = 0
      stateSetters.length = 0
    },
  }
})

const outfitMocks = vi.hoisted(() => {
  const state = {
    outfits: [] as Outfit[],
    loadOutfits: vi.fn(async () => {}),
    toggleFavorite: vi.fn(async () => {}),
    deleteOutfit: vi.fn(async () => {}),
  }
  const useOutfitStore = Object.assign(
    vi.fn((selector: (value: typeof state) => unknown) => selector(state)),
    { getState: vi.fn(() => state) },
  )

  return { state, useOutfitStore }
})

const wardrobeMocks = vi.hoisted(() => {
  const state = {
    items: [],
    loadItems: vi.fn(async () => {}),
  }
  const useWardrobeStore = Object.assign(
    vi.fn((selector: (value: typeof state) => unknown) => selector(state)),
    { getState: vi.fn(() => state) },
  )

  return { state, useWardrobeStore }
})

const authMocks = vi.hoisted(() => {
  const state = {
    session: { user: { id: 'user-b' } } as { user: { id: string } } | null,
  }
  const useAuthStore = Object.assign(
    vi.fn((selector: (value: typeof state) => unknown) => selector(state)),
    { getState: vi.fn(() => state) },
  )
  return { state, useAuthStore }
})

const dbMocks = vi.hoisted(() => {
  let outfitA: unknown = undefined

  return {
    outfitA,
    setOutfitA(value: unknown) {
      outfitA = value
    },
    outfits: {
      where: vi.fn(() => ({
        equals: vi.fn(() => ({
          filter: vi.fn(
            (predicate: (outfit: unknown) => boolean) => ({
              first: vi.fn(async () =>
                predicate(outfitA) ? outfitA : undefined,
              ),
            }),
          ),
        })),
      })),
    },
    outfitItems: {
      where: vi.fn(() => ({
        equals: vi.fn(() => ({ toArray: vi.fn(async () => []) })),
      })),
    },
    items: {
      where: vi.fn(() => ({
        anyOf: vi.fn(() => ({ toArray: vi.fn(async () => []) })),
      })),
    },
  }
})

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>()
  return {
    ...actual,
    useCallback: hookMocks.useCallback,
    useEffect: hookMocks.useEffect,
    useRef: hookMocks.useRef,
    useState: hookMocks.useState,
  }
})

vi.mock('react-router-dom', () => ({
  Link: 'a',
  useNavigate: () => vi.fn(),
  useParams: () => ({ id: 'outfit-under-test' }),
}))

vi.mock('@/stores/outfitStore', () => ({
  useOutfitStore: outfitMocks.useOutfitStore,
}))

vi.mock('@/stores/wardrobeStore', () => ({
  useWardrobeStore: wardrobeMocks.useWardrobeStore,
}))

vi.mock('@/stores/authStore', () => ({
  useAuthStore: authMocks.useAuthStore,
}))

vi.mock('@/db/dexie', () => ({ db: dbMocks }))

import { OutfitDetailPage } from './OutfitDetailPage'

const deferred = (): { promise: Promise<void>; resolve(): void } => {
  let resolve!: () => void
  const promise = new Promise<void>((finish) => {
    resolve = finish
  })
  return { promise, resolve }
}

describe('OutfitDetailPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    hookMocks.reset()
    outfitMocks.state.outfits = []
    wardrobeMocks.state.items = []
    authMocks.state.session = { user: { id: 'user-b' } }
    dbMocks.setOutfitA(undefined)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('does not load a User A outfit or its items for User B', async () => {
    dbMocks.setOutfitA({
      id: 'outfit-under-test',
      userId: 'user-a',
      name: 'Private outfit',
      isFavorite: false,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      syncStatus: 'synced',
    })

    OutfitDetailPage()
    const cleanups = hookMocks.effects
      .map((effect) => effect())
      .filter((cleanup): cleanup is () => void => typeof cleanup === 'function')

    await new Promise<void>((resolve) => globalThis.setTimeout(resolve, 0))

    const outfitSetter = hookMocks.stateSetters[0]
    const itemsSetter = hookMocks.stateSetters[1]
    expect(outfitSetter).toHaveBeenCalledWith(null)
    expect(itemsSetter).not.toHaveBeenCalled()
    expect(dbMocks.outfitItems.where).not.toHaveBeenCalled()
    expect(dbMocks.items.where).not.toHaveBeenCalled()

    cleanups.forEach((cleanup) => cleanup())
  })

  it('does not update state or log errors when detail loading finishes after navigation', async () => {
    const outfitsLoad = deferred()
    const itemsLoad = deferred()
    outfitMocks.state.loadOutfits.mockReturnValue(outfitsLoad.promise)
    wardrobeMocks.state.loadItems.mockReturnValue(itemsLoad.promise)
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    OutfitDetailPage()

    const cleanups = hookMocks.effects
      .map((effect) => effect())
      .filter((cleanup): cleanup is () => void => typeof cleanup === 'function')
    hookMocks.stateSetters.forEach((setter) => setter.mockClear())

    cleanups.forEach((cleanup) => cleanup())
    outfitsLoad.resolve()
    itemsLoad.resolve()
    await new Promise<void>((resolve) => globalThis.setTimeout(resolve, 0))

    expect(
      hookMocks.stateSetters.every((setter) => !setter.mock.calls.length),
    ).toBe(true)
    expect(consoleError).not.toHaveBeenCalled()
    expect(consoleWarn).not.toHaveBeenCalled()
  })
})
