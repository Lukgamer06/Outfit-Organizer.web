import { create } from 'zustand'
import { db } from '@/db/dexie'
import { syncService } from '@/services/syncService'
import { useAuthStore } from '@/stores/authStore'
import type { ColorTag, PreferenceProfile, StyleTag } from '@/types'

export interface PreferenceProfileDraft {
  preferredColors: string[]
  preferredStyleTags: StyleTag[]
}

interface PreferencesState {
  profile: PreferenceProfile | null
  isLoading: boolean
  error: string | null
  loadPreferences(): Promise<void>
  savePreferences(draft: PreferenceProfileDraft): Promise<void>
}

const colorTags: ReadonlySet<string> = new Set([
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
])

const getAuthenticatedUserId = (): string => {
  const userId = useAuthStore.getState().session?.user.id
  if (!userId) {
    throw new Error('An authenticated session is required for preferences.')
  }
  return userId
}

const isColorTag = (color: string): color is ColorTag => colorTags.has(color)

const validatePreferredColors = (colors: string[]): ColorTag[] => {
  const validColors = colors.filter(isColorTag)
  if (validColors.length !== colors.length) {
    throw new Error('Preferred colors must use supported ColorTag values.')
  }
  return validColors
}

export const usePreferencesStore = create<PreferencesState>()((set) => ({
  profile: null,
  isLoading: false,
  error: null,

  async loadPreferences() {
    set({ isLoading: true, error: null })
    try {
      const userId = getAuthenticatedUserId()
      const profile = await db.preferences.get(userId)
      if (useAuthStore.getState().session?.user.id !== userId) {
        return
      }
      set({ profile: profile ?? null })
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Unable to load preferences.'
      set({ error: message })
      throw error
    } finally {
      set({ isLoading: false })
    }
  },

  async savePreferences(draft) {
    set({ isLoading: true, error: null })
    try {
      const preferredColors = validatePreferredColors(draft.preferredColors)
      const profile: PreferenceProfile = {
        ...draft,
        preferredColors,
        userId: getAuthenticatedUserId(),
        updatedAt: new Date().toISOString(),
        syncStatus: 'pending',
      }

      await syncService.writePreferences(profile)
      const savedProfile = await db.preferences.get(profile.userId)
      if (!savedProfile) {
        throw new Error('Preference profile was not persisted locally.')
      }
      set({ profile: savedProfile })
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Unable to save preferences.'
      set({ error: message })
      throw error
    } finally {
      set({ isLoading: false })
    }
  },
}))
