import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { OutfitForm, OutfitGrid } from '@/components/outfit'
import { Button, Modal, Spinner } from '@/components/common'
import { db } from '@/db/dexie'
import { useAuthStore } from '@/stores/authStore'
import { useOutfitStore } from '@/stores/outfitStore'
import { useWardrobeStore } from '@/stores/wardrobeStore'
import type { Outfit } from '@/types'
import './OutfitsPage.css'

const errorMessage = (reason: unknown): string =>
  reason instanceof Error ? reason.message : 'Unable to load outfits.'

export const OutfitsPage = () => {
  const outfits = useOutfitStore((state) => state.outfits)
  const loadOutfits = useOutfitStore((state) => state.loadOutfits)
  const items = useWardrobeStore((state) => state.items)
  const loadItems = useWardrobeStore((state) => state.loadItems)

  const [outfitItemsMap, setOutfitItemsMap] = useState<Map<string, string[]>>(
    new Map(),
  )
  const [loading, setLoading] = useState(true)
  const [pageError, setPageError] = useState<string | null>(null)
  const [isFormOpen, setFormOpen] = useState(false)
  const [activeTab, setActiveTab] = useState<'all' | 'favorites'>('all')

  const navigate = useNavigate()

  useEffect(() => {
    let isMounted = true

    const load = async () => {
      try {
        await Promise.all([loadOutfits(), loadItems()])
        const userId = useAuthStore.getState().session?.user.id
        if (!isMounted || !userId) return

        const ownedOutfitIds = useOutfitStore
          .getState()
          .outfits.filter((outfit) => outfit.userId === userId)
          .map((outfit) => outfit.id)
        const outfitItemRows =
          ownedOutfitIds.length === 0
            ? []
            : await db.outfitItems
                .where('outfitId')
                .anyOf(ownedOutfitIds)
                .toArray()
        if (!isMounted) return
        const ownedItemIds = new Set(
          useWardrobeStore
            .getState()
            .items.filter((item) => item.userId === userId)
            .map((item) => item.id),
        )

        const map = new Map<string, string[]>()
        for (const row of outfitItemRows) {
          if (!ownedItemIds.has(row.itemId)) continue
          const existing = map.get(row.outfitId) ?? []
          existing.push(row.itemId)
          map.set(row.outfitId, existing)
        }
        setOutfitItemsMap(map)
      } catch (reason: unknown) {
        if (isMounted) setPageError(errorMessage(reason))
      } finally {
        if (isMounted) setLoading(false)
      }
    }

    void load()

    return () => {
      isMounted = false
    }
  }, [loadOutfits, loadItems])

  const handleSelect = (outfit: Outfit) => {
    void navigate(`/outfits/${outfit.id}`)
  }

  const openForm = () => {
    setPageError(null)
    setFormOpen(true)
  }

  const closeForm = () => {
    setFormOpen(false)
  }

  const handleFormSuccess = async () => {
    closeForm()
    try {
      await loadOutfits()
      const userId = useAuthStore.getState().session?.user.id
      if (!userId) return
      const ownedOutfitIds = useOutfitStore
        .getState()
        .outfits.filter((outfit) => outfit.userId === userId)
        .map((outfit) => outfit.id)
      const outfitItemRows =
        ownedOutfitIds.length === 0
          ? []
          : await db.outfitItems
              .where('outfitId')
              .anyOf(ownedOutfitIds)
              .toArray()
      const ownedItemIds = new Set(
        useWardrobeStore
          .getState()
          .items.filter((item) => item.userId === userId)
          .map((item) => item.id),
      )
      const map = new Map<string, string[]>()
      for (const row of outfitItemRows) {
        if (!ownedItemIds.has(row.itemId)) continue
        const existing = map.get(row.outfitId) ?? []
        existing.push(row.itemId)
        map.set(row.outfitId, existing)
      }
      setOutfitItemsMap(map)
    } catch (reason: unknown) {
      setPageError(errorMessage(reason))
    }
  }

  return (
    <main className="outfits-page">
      <header className="outfits-page__header">
        <div className="outfits-page__header-content">
          <h1>Outfits</h1>
          <p>{outfits.length} outfits</p>
        </div>

        <Button
          aria-label="Crear outfit"
          className="outfits-page__add-button"
          onClick={openForm}
        >
          +
        </Button>
      </header>

      <nav aria-label="Outfit filters" className="outfits-page__tabs">
        <button
          aria-selected={activeTab === 'all'}
          onClick={() => setActiveTab('all')}
          role="tab"
          type="button"
        >
          Todos
        </button>

        <button
          aria-selected={activeTab === 'favorites'}
          onClick={() => setActiveTab('favorites')}
          role="tab"
          type="button"
        >
          Favoritos
        </button>
      </nav>

      {pageError && (
        <p className="outfits-page__error" role="alert">
          {pageError}
        </p>
      )}

      {loading && !pageError && (
        <Spinner label="Loading outfits" />
      )}

      {!loading && outfits.length === 0 && (
        <p className="outfits-page__empty">
          No hay outfits todavía. Crea uno para empezar.
        </p>
      )}

      {!loading && outfits.length > 0 && (
        <OutfitGrid
          allItems={items}
          onSelect={handleSelect}
          outfitItemsMap={outfitItemsMap}
          outfits={
            activeTab === 'favorites'
              ? outfits.filter((outfit) => outfit.isFavorite)
              : outfits
          }
        />
      )}

      <Modal
        isOpen={isFormOpen}
        onClose={closeForm}
        title="Create outfit"
      >
        <OutfitForm
          onCancel={closeForm}
          onSuccess={() => void handleFormSuccess()}
        />
      </Modal>
    </main>
  )
}
