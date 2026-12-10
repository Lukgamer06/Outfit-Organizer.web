import { useEffect, useState } from 'react'
import { PreferencesForm } from '@/components/generator/PreferencesForm'
import { SuggestionCard } from '@/components/generator/SuggestionCard'
import { WeatherBanner } from '@/components/generator/WeatherBanner'
import { Button, Spinner } from '@/components/common'
import { db } from '@/db/dexie'
import { useAuthStore } from '@/stores/authStore'
import { useGeneratorStore } from '@/stores/generatorStore'
import { useWardrobeStore } from '@/stores/wardrobeStore'
import type { Item } from '@/types'
import './GeneratorPage.css'

export const GeneratorPage = () => {
  const suggestions = useGeneratorStore((state) => state.suggestions)
  const weatherData = useGeneratorStore((state) => state.weatherData)
  const weatherError = useGeneratorStore((state) => state.weatherError)
  const isGenerating = useGeneratorStore((state) => state.isGenerating)
  const generateSuggestions = useGeneratorStore(
    (state) => state.generateSuggestions,
  )
  const rejectSuggestion = useGeneratorStore((state) => state.rejectSuggestion)
  const acceptSuggestion = useGeneratorStore((state) => state.acceptSuggestion)

  const allItems = useWardrobeStore((state) => state.items)

  const [topSuggestionItems, setTopSuggestionItems] = useState<Item[]>([])
  const [hasGenerated, setHasGenerated] = useState(false)

  const topSuggestion = suggestions[0] ?? null

  // Load items for the current top suggestion
  useEffect(() => {
    if (!topSuggestion) {
      setTopSuggestionItems([])
      return
    }

    let isMounted = true

    const loadItems = async () => {
      const userId = useAuthStore.getState().session?.user.id
      if (!userId || topSuggestion.userId !== userId) {
        if (isMounted) setTopSuggestionItems([])
        return
      }
      const outfitItemRows = await db.outfitItems
        .where('outfitId')
        .equals(topSuggestion.id)
        .toArray()
      const itemIds = outfitItemRows.map((row) => row.itemId)

      // Prefer store items, fall back to Dexie
      const fromStore = allItems.filter(
        (item) => item.userId === userId && itemIds.includes(item.id),
      )
      if (fromStore.length === itemIds.length) {
        if (isMounted) setTopSuggestionItems(fromStore)
      } else {
        const fromDb = await db.items
          .where('id')
          .anyOf(itemIds)
          .filter((item) => item.userId === userId)
          .toArray()
        if (isMounted) {
          setTopSuggestionItems(
            fromDb.filter(
              (item) => item.userId === userId && itemIds.includes(item.id),
            ),
          )
        }
      }
    }

    void loadItems()

    return () => {
      isMounted = false
    }
  }, [topSuggestion, allItems])

  const handleGenerate = () => {
    setHasGenerated(true)
    void generateSuggestions()
  }

  const showEmpty = hasGenerated && !isGenerating && suggestions.length === 0

  return (
    <main className="generator-page">
      <header className="generator-page__header">
        <h1>Generador</h1>
        <p>Sugerencias según el clima de hoy</p>
      </header>

      <section aria-label="Preferences" className="generator-page__preferences">
        <h2 className="generator-page__section-heading">Tus preferencias</h2>
        <PreferencesForm />
      </section>

      <div className="generator-page__generate">
        <Button
          className="generator-page__generate-button"
          disabled={isGenerating}
          onClick={handleGenerate}
        >
          {isGenerating ? 'Generando…' : 'Generar sugerencias'}
        </Button>
      </div>

      {isGenerating && (
        <div className="generator-page__spinner">
          <Spinner label="Generating outfit suggestions" />
        </div>
      )}

      {!isGenerating && (weatherData !== null || weatherError !== null) && (
        <WeatherBanner weatherData={weatherData} weatherError={weatherError} />
      )}

      {showEmpty && (
        <div className="generator-page__empty" role="status">
          <p className="generator-page__empty-title">Sin prendas compatibles</p>
          <p className="generator-page__empty-hint">
            Amplía tus preferencias quitando filtros de estilo o color,
            o añade más prendas a tu armario.
          </p>
        </div>
      )}

      {!isGenerating && topSuggestion && (
        <section
          aria-label="Current suggestion"
          className="generator-page__suggestion"
        >
          <h2 className="generator-page__section-heading">Outfit sugerido</h2>
          <SuggestionCard
            items={topSuggestionItems}
            key={topSuggestion.id}
            onAccept={acceptSuggestion}
            onReject={rejectSuggestion}
            outfit={topSuggestion}
          />
          {suggestions.length > 1 && (
            <p className="generator-page__remaining" aria-live="polite">
              {suggestions.length - 1} sugerencia
              {suggestions.length - 1 === 1 ? '' : 's'} disponible
            </p>
          )}
        </section>
      )}
    </main>
  )
}
