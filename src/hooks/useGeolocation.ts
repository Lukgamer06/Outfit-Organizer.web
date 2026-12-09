import { useCallback } from 'react'

export type GeolocationResult =
  | { lat: number; lon: number }
  | { error: 'denied' | 'timeout' | 'unavailable' }

const PERMISSION_DENIED_CODE = 1
const POSITION_UNAVAILABLE_CODE = 2
const POSITION_TIMEOUT_CODE = 3
const GEOLOCATION_TIMEOUT_MS = 10_000

const getPositionError = (
  code: number,
): 'denied' | 'timeout' | 'unavailable' => {
  switch (code) {
    case PERMISSION_DENIED_CODE:
      return 'denied'
    case POSITION_UNAVAILABLE_CODE:
      return 'unavailable'
    case POSITION_TIMEOUT_CODE:
      return 'timeout'
    default:
      return 'unavailable'
  }
}

export const useGeolocation = (): (() => Promise<GeolocationResult>) =>
  useCallback(
    () =>
      new Promise((resolve) => {
        if (typeof navigator === 'undefined' || !navigator.geolocation) {
          resolve({ error: 'unavailable' })
          return
        }

        let settled = false
        let timeoutId: ReturnType<typeof setTimeout>
        const finish = (result: GeolocationResult): void => {
          if (settled) return
          settled = true
          globalThis.clearTimeout(timeoutId)
          resolve(result)
        }
        timeoutId = globalThis.setTimeout(
          () => finish({ error: 'timeout' }),
          GEOLOCATION_TIMEOUT_MS,
        )

        try {
          navigator.geolocation.getCurrentPosition(
            ({ coords }) =>
              finish({ lat: coords.latitude, lon: coords.longitude }),
            (error) => finish({ error: getPositionError(error.code) }),
            { timeout: GEOLOCATION_TIMEOUT_MS },
          )
        } catch {
          finish({ error: 'unavailable' })
        }
      }),
    [],
  )
