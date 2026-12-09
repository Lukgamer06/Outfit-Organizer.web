import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const hookMocks = vi.hoisted(() => ({
  useCallback: vi.fn((callback: () => Promise<unknown>) => callback),
}))

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>()
  return {
    ...actual,
    useCallback: hookMocks.useCallback,
  }
})

import { useGeolocation } from './useGeolocation'

describe('useGeolocation', () => {
  let getCurrentPosition: ReturnType<typeof vi.fn>

  beforeEach(() => {
    getCurrentPosition = vi.fn()
    vi.stubGlobal('navigator', {
      geolocation: { getCurrentPosition },
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('returns latitude and longitude when location is available', async () => {
    getCurrentPosition.mockImplementation((success) => {
      success({
        coords: { latitude: 45.5, longitude: -73.6 },
      })
    })

    await expect(useGeolocation()()).resolves.toEqual({
      lat: 45.5,
      lon: -73.6,
    })
    expect(getCurrentPosition).toHaveBeenCalledOnce()
    expect(getCurrentPosition).toHaveBeenCalledWith(
      expect.any(Function),
      expect.any(Function),
      { timeout: 10_000 },
    )
  })

  it('returns denied when the user denies location access', async () => {
    getCurrentPosition.mockImplementation((_success, failure) => {
      failure({ code: 1 })
    })

    await expect(useGeolocation()()).resolves.toEqual({ error: 'denied' })
  })

  it('returns unavailable when geolocation is unsupported', async () => {
    vi.stubGlobal('navigator', {})

    await expect(useGeolocation()()).resolves.toEqual({
      error: 'unavailable',
    })
  })

  it('returns unavailable when the browser cannot determine the location', async () => {
    getCurrentPosition.mockImplementation((_success, failure) => {
      failure({ code: 2 })
    })

    await expect(useGeolocation()()).resolves.toEqual({
      error: 'unavailable',
    })
  })

  it('returns timeout when the browser reports a position timeout', async () => {
    getCurrentPosition.mockImplementation((_success, failure) => {
      failure({ code: 3 })
    })

    await expect(useGeolocation()()).resolves.toEqual({ error: 'timeout' })
  })

  it('settles with timeout if the browser never invokes a callback', async () => {
    vi.useFakeTimers()

    const locationPromise = useGeolocation()()
    await vi.advanceTimersByTimeAsync(10_000)

    await expect(locationPromise).resolves.toEqual({ error: 'timeout' })
  })
})
