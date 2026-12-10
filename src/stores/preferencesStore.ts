import { create } from 'zustand'
import { db } from '@/db/dexie'
import { syncService } from '@/services/syncService'
import {
  captureAccountScope,
  isAccountScopeActive,
} from '@/stores/accountScope'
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
    const scope = captureAccountScope()
    set({ isLoading: true, error: null })
    try {
      const userId = scope.userId
      const profile = await db.preferences.get(userId)
      if (!isAccountScopeActive(scope)) {
        return
      }
      set({ profile: profile ?? null })
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Unable to load preferences.'
      if (isAccountScopeActive(scope)) set({ error: message })
      throw error
    } finally {
      if (isAccountScopeActive(scope)) set({ isLoading: false })
    }
  },

  async savePreferences(draft) {
    const scope = captureAccountScope()
    set({ isLoading: true, error: null })
    try {
      const preferredColors = validatePreferredColors(draft.preferredColors)
      const profile: PreferenceProfile = {
        ...draft,
        preferredColors,
        userId: scope.userId,
        updatedAt: new Date().toISOString(),
        syncStatus: 'pending',
      }

      await syncService.writePreferences(profile)
      const savedProfile = await db.preferences.get(profile.userId)
      if (!savedProfile) {
        throw new Error('Preference profile was not persisted locally.')
      }
      if (isAccountScopeActive(scope)) set({ profile: savedProfile })
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Unable to save preferences.'
      if (isAccountScopeActive(scope)) set({ error: message })
      throw error
    } finally {
      if (isAccountScopeActive(scope)) set({ isLoading: false })
    }
  },
}))
