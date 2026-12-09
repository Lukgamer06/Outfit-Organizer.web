import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import fc from 'fast-check'
import type {
  AutotagResult,
  ColorTag,
  ItemCategory,
  StyleTag,
  WeatherWeight,
} from '@/types'

const hookMocks = vi.hoisted(() => {
  let cursor = 0
  const stateSlots: unknown[] = []
  const refSlots: Array<{ current: unknown }> = []

  return {
    useState: vi.fn((initial: unknown) => {
      const index = cursor++
      if (!(index in stateSlots)) {
        stateSlots[index] = initial
      }

      return [
        stateSlots[index],
        (value: unknown) => {
          stateSlots[index] = value
        },
      ]
    }),
    useRef: vi.fn((initial: unknown) => {
      const index = cursor++
      refSlots[index] ??= { current: initial }
      return refSlots[index]
    }),
    useCallback: vi.fn((callback: unknown) => {
      cursor++
      return callback
    }),
    reset: () => {
      cursor = 0
      stateSlots.length = 0
      refSlots.length = 0
    },
    beginRender: () => {
      cursor = 0
    },
  }
})

const serviceMocks = vi.hoisted(() => ({
  analyze: vi.fn(),
  AutotagTimeoutError: class AutotagTimeoutError extends Error {},
}))

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>()
  return {
    ...actual,
    useState: hookMocks.useState,
    useRef: hookMocks.useRef,
    useCallback: hookMocks.useCallback,
  }
})

vi.mock('@/services/autotagService', () => ({
  autotagService: { analyze: serviceMocks.analyze },
  AutotagTimeoutError: serviceMocks.AutotagTimeoutError,
}))

import { useAutotagging } from './useAutotagging'

const imageFile = new File(['image'], 'shirt.png', { type: 'image/png' })

const resultOne: AutotagResult = {
  category: 'Top',
  primaryColor: 'Blue',
}
const resultTwo: AutotagResult = {
  category: 'Bottom',
  primaryColor: 'Black',
}

const lateAutotagResultArbitrary: fc.Arbitrary<AutotagResult> = fc
  .record({
    category: fc.constantFrom<ItemCategory>(
      'Top',
      'Bottom',
      'Dress',
      'Footwear',
      'Accessory',
      'Outerwear',
    ),
    primaryColor: fc.constantFrom<ColorTag>(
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
    ),
    styleTags: fc.array(
      fc.constantFrom<StyleTag>(
        'Casual',
        'Formal',
        'Sport',
        'Streetwear',
        'Business',
        'Party',
      ),
      { maxLength: 4 },
    ),
    minTemp: fc.integer({ min: -50, max: 50 }),
    maxTemp: fc.integer({ min: -50, max: 50 }),
    rainSuitable: fc.boolean(),
    weatherWeight: fc.constantFrom<WeatherWeight>('Light', 'Medium', 'Heavy'),
  })
  .map(({ minTemp, maxTemp, ...result }) => ({
    ...result,
    minTemp: Math.min(minTemp, maxTemp),
    maxTemp: Math.max(minTemp, maxTemp),
  }))

const renderHook = () => {
  hookMocks.beginRender()
  return useAutotagging()
}

const deferred = <T>() => {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })

  return { promise, resolve, reject }
}

describe('useAutotagging', () => {
  beforeEach(() => {
    hookMocks.reset()
    serviceMocks.analyze.mockReset()
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  it('exposes loading and the result returned by the service', async () => {
    serviceMocks.analyze.mockResolvedValue(resultOne)

    const initialState = renderHook()
    expect(initialState).toMatchObject({
      isLoading: false,
      result: null,
      error: null,
    })

    const request = initialState.analyze(imageFile)
    expect(renderHook().isLoading).toBe(true)

    await request
    expect(renderHook()).toMatchObject({
      isLoading: false,
      result: resultOne,
      error: null,
    })
    expect(serviceMocks.analyze).toHaveBeenCalledWith(imageFile)
  })

  it('exposes service errors and clears the result after a failed request', async () => {
    const serviceError = new Error('Service unavailable')
    serviceMocks.analyze.mockRejectedValue(serviceError)

    const request = renderHook().analyze(imageFile)
    await request

    expect(renderHook()).toMatchObject({
      isLoading: false,
      result: null,
      error: serviceError,
    })
  })

  it('stops loading and invalidates a timed-out request', async () => {
    serviceMocks.analyze.mockRejectedValue(
      new serviceMocks.AutotagTimeoutError(),
    )

    await renderHook().analyze(imageFile)

    expect(renderHook()).toMatchObject({
      isLoading: false,
      result: null,
      error: expect.any(serviceMocks.AutotagTimeoutError),
    })
  })

  it('discards results from older requests', async () => {
    const firstRequest = deferred<AutotagResult>()
    const secondRequest = deferred<AutotagResult>()
    serviceMocks.analyze
      .mockReturnValueOnce(firstRequest.promise)
      .mockReturnValueOnce(secondRequest.promise)

    const firstPromise = renderHook().analyze(imageFile)
    const secondPromise = renderHook().analyze(imageFile)

    secondRequest.resolve(resultTwo)
    await secondPromise
    firstRequest.resolve(resultOne)
    await firstPromise

    expect(renderHook()).toMatchObject({
      isLoading: false,
      result: resultTwo,
      error: null,
    })
  })

  it('Property 27: Late Autotagging Responses Are Silently Discarded — Validates: Requirements 11.7', async () => {
    await fc.assert(
      fc.asyncProperty(lateAutotagResultArbitrary, async (lateResult) => {
        hookMocks.reset()
        serviceMocks.analyze.mockReset()

        const lateResponse = deferred<AutotagResult>()
        const timeoutError = new serviceMocks.AutotagTimeoutError()
        serviceMocks.analyze
          .mockReturnValueOnce(lateResponse.promise)
          .mockRejectedValueOnce(timeoutError)

        const lateRequest = renderHook().analyze(imageFile)
        await renderHook().analyze(imageFile)

        expect(renderHook()).toMatchObject({
          isLoading: false,
          result: null,
          error: timeoutError,
        })

        lateResponse.resolve(lateResult)
        await lateRequest

        expect(renderHook()).toMatchObject({
          isLoading: false,
          result: null,
          error: timeoutError,
        })
      }),
    )
  })
})
