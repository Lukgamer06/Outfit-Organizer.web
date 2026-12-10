import { useAuthStore } from '@/stores/authStore'

export interface AccountScope {
  userId: string
  version: number
}

let accountVersion = 0
let observedUserId = useAuthStore.getState().session?.user.id ?? null

export const recordAccountChange = (userId: string | null): void => {
  if (userId === observedUserId) return
  observedUserId = userId
  accountVersion += 1
}

export const captureAccountScope = (): AccountScope => {
  const userId = useAuthStore.getState().session?.user.id
  if (!userId) {
    throw new Error('An authenticated session is required.')
  }
  recordAccountChange(userId)
  return { userId, version: accountVersion }
}

export const isAccountScopeActive = (scope: AccountScope): boolean =>
  accountVersion === scope.version &&
  useAuthStore.getState().session?.user.id === scope.userId
