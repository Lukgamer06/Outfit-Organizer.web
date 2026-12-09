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
    hookMocks.reset()
    outfitMocks.state.outfits = []
    wardrobeMocks.state.items = []
  })

  afterEach(() => {
    vi.restoreAllMocks()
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
