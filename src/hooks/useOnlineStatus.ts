import { useSyncExternalStore } from 'react'

const subscribe = (onStoreChange: () => void): (() => void) => {
  if (typeof window === 'undefined') return () => {}
  window.addEventListener('online', onStoreChange)
  window.addEventListener('offline', onStoreChange)

  return () => {
    window.removeEventListener('online', onStoreChange)
    window.removeEventListener('offline', onStoreChange)
  }
}

const getSnapshot = (): boolean =>
  typeof navigator === 'undefined' ? true : navigator.onLine
const getServerSnapshot = (): boolean => true

export const useOnlineStatus = (): boolean =>
  useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
