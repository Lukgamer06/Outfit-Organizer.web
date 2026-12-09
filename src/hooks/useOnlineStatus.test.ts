import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

let isOnline = true

const hookMocks = vi.hoisted(() => {
  let latestSubscribe: ((onStoreChange: () => void) => () => void) | undefined

  return {
    useSyncExternalStore: vi.fn(
      (
        subscribe: (onStoreChange: () => void) => () => void,
        getSnapshot: () => boolean,
      ) => {
        latestSubscribe = subscribe
        return getSnapshot()
      },
    ),
    getSubscribe: () => latestSubscribe,
    reset: () => {
      latestSubscribe = undefined
    },
  }
})

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>()
  return {
    ...actual,
    useSyncExternalStore: hookMocks.useSyncExternalStore,
  }
})

import { useOnlineStatus } from './useOnlineStatus'

describe('useOnlineStatus', () => {
  beforeEach(() => {
    hookMocks.reset()
    hookMocks.useSyncExternalStore.mockClear()
    isOnline = true
    vi.stubGlobal('window', new EventTarget())
    vi.stubGlobal('navigator', {
      get onLine() {
        return isOnline
      },
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('returns the current connection state and subscribes to both events', () => {
    const windowTarget = window
    const onStoreChange = vi.fn()

    expect(useOnlineStatus()).toBe(true)

    const unsubscribe = hookMocks.getSubscribe()?.(onStoreChange)
    expect(unsubscribe).toBeTypeOf('function')

    isOnline = false
    windowTarget.dispatchEvent(new Event('offline'))
    expect(onStoreChange).toHaveBeenCalledTimes(1)
    expect(useOnlineStatus()).toBe(false)

    isOnline = true
    windowTarget.dispatchEvent(new Event('online'))
    expect(onStoreChange).toHaveBeenCalledTimes(2)
    expect(useOnlineStatus()).toBe(true)

    unsubscribe?.()
    windowTarget.dispatchEvent(new Event('offline'))
    expect(onStoreChange).toHaveBeenCalledTimes(2)
  })
})
