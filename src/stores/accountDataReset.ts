import { useAuthStore } from '@/stores/authStore'
import { useCalendarStore } from '@/stores/calendarStore'
import { useGeneratorStore } from '@/stores/generatorStore'
import { useOutfitStore } from '@/stores/outfitStore'
import { usePreferencesStore } from '@/stores/preferencesStore'
import { useWardrobeStore } from '@/stores/wardrobeStore'
import { recordAccountChange } from '@/stores/accountScope'

export const subscribeToAccountChanges = (): (() => void) =>
  useAuthStore.subscribe((state, previousState) => {
    if (state.session?.user.id === previousState.session?.user.id) {
      return
    }

    recordAccountChange(state.session?.user.id ?? null)

    useWardrobeStore.setState({
      items: [],
      filters: {
        categories: [],
        colors: [],
        styleTags: [],
        weatherWeights: [],
      },
      sortKey: 'createdAt',
      hydrated: false,
      filteredSortedItems: [],
    })
    useOutfitStore.setState({
      outfits: [],
      rejectedInSession: new Set<string>(),
    })
    useCalendarStore.setState({
      assignments: [],
      itemsByOutfit: new Map(),
    })
    usePreferencesStore.setState({
      profile: null,
      isLoading: false,
      error: null,
    })
    useGeneratorStore.setState({
      suggestions: [],
      weatherData: null,
      weatherError: null,
      isGenerating: false,
    })
  })
