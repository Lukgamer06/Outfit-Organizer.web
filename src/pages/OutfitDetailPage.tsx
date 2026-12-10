import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { OutfitBoard } from '@/components/board/OutfitBoard'
import { Button, ItemImage, Modal, Spinner } from '@/components/common'
import { OutfitForm } from '@/components/outfit'
import { db } from '@/db/dexie'
import { useAuthStore } from '@/stores/authStore'
import { useOutfitStore } from '@/stores/outfitStore'
import { useWardrobeStore } from '@/stores/wardrobeStore'
import type { Item, Outfit } from '@/types'
import './OutfitDetailPage.css'

const errorMessage = (reason: unknown): string =>
  reason instanceof Error ? reason.message : 'An unexpected error occurred.'

export const OutfitDetailPage = () => {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()

  const storeOutfits = useOutfitStore((state) => state.outfits)
  const loadOutfits = useOutfitStore((state) => state.loadOutfits)
  const toggleFavorite = useOutfitStore((state) => state.toggleFavorite)
  const submitFeedback = useOutfitStore((state) => state.submitFeedback)
  const deleteOutfit = useOutfitStore((state) => state.deleteOutfit)
  const storeItems = useWardrobeStore((state) => state.items)
  const loadItems = useWardrobeStore((state) => state.loadItems)

  const [outfit, setOutfit] = useState<Outfit | null | undefined>(undefined)
  const [items, setItems] = useState<Item[]>([])
  const [itemIds, setItemIds] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [pageError, setPageError] = useState<string | null>(null)
  const [isEditOpen, setEditOpen] = useState(false)
  const [isDeleting, setDeleting] = useState(false)
  const isMounted = useRef(false)
  const loadRequestId = useRef(0)

  const loadPageData = useCallback(async () => {
    if (!id) return

    const userId = useAuthStore.getState().session?.user.id
    if (!userId) {
      setOutfit(null)
      setItems([])
      setLoading(false)
      return
    }

    const requestId = ++loadRequestId.current
    const isCurrentRequest = (): boolean =>
      isMounted.current &&
      loadRequestId.current === requestId &&
      useAuthStore.getState().session?.user.id === userId

    setLoading(true)
    setPageError(null)

    try {
      // Ensure stores are hydrated
      const needsOutfits = storeOutfits.length === 0
      const needsItems = storeItems.length === 0
      if (needsOutfits || needsItems) {
        await Promise.all([
          needsOutfits ? loadOutfits() : Promise.resolve(),
          needsItems ? loadItems() : Promise.resolve(),
        ])
      }
      if (!isCurrentRequest()) return

      // Load the outfit: prefer the store, fall back to Dexie
      const foundInStore = useOutfitStore
        .getState()
        .outfits.find((o) => o.id === id && o.userId === userId)
      const fromDb = await db.outfits
        .where('id')
        .equals(id)
        .filter((outfit) => outfit.userId === userId)
        .first()
      const resolvedOutfit =
        foundInStore ??
        (fromDb && fromDb.userId === userId ? fromDb : null)
      if (!isCurrentRequest()) return
      setOutfit(resolvedOutfit)

      if (!resolvedOutfit) return

      // Load outfit items
      const outfitItemRows = await db.outfitItems
        .where('outfitId')
        .equals(id)
        .toArray()
      if (!isCurrentRequest()) return
      const ids = outfitItemRows.map((row) => row.itemId)
      setItemIds(ids)

      // Resolve items: prefer store, fall back to Dexie
      const currentStoreItems = useWardrobeStore.getState().items
      const fromStore = currentStoreItems.filter((item) =>
        item.userId === userId && ids.includes(item.id),
      )
      if (fromStore.length === ids.length) {
        setItems(fromStore)
      } else {
        const fromDbItems = await db.items
          .where('id')
          .anyOf(ids)
          .filter((item) => item.userId === userId)
          .toArray()
        if (!isCurrentRequest()) return
        setItems(
          fromDbItems.filter(
            (item) => item.userId === userId && ids.includes(item.id),
          ),
        )
      }
    } catch (reason: unknown) {
      if (isCurrentRequest()) {
        setPageError(errorMessage(reason))
      }
    } finally {
      if (isCurrentRequest()) {
        setLoading(false)
      }
    }
  }, [id, storeOutfits.length, storeItems.length, loadOutfits, loadItems])

  useEffect(() => {
    isMounted.current = true
    return () => {
      isMounted.current = false
      loadRequestId.current += 1
    }
  }, [])

  useEffect(() => {
    void loadPageData()
    return () => {
      loadRequestId.current += 1
    }
  }, [loadPageData])

  // Keep outfit in sync with store updates (e.g. after toggleFavorite)
  useEffect(() => {
    if (!id || outfit === undefined) return
    const userId = useAuthStore.getState().session?.user.id
    const updated = storeOutfits.find(
      (o) => o.id === id && o.userId === userId,
    )
    if (updated) setOutfit(updated)
  }, [storeOutfits, id, outfit])

  const handleToggleFavorite = async () => {
    if (!id) return
    setPageError(null)
    try {
      await toggleFavorite(id)
    } catch (reason: unknown) {
      if (isMounted.current) {
        setPageError(errorMessage(reason))
      }
    }
  }

  const handleDelete = async () => {
    if (!id) return
    setPageError(null)
    setDeleting(true)
    try {
      await deleteOutfit(id)
      if (isMounted.current) navigate('/outfits')
    } catch (reason: unknown) {
      if (isMounted.current) {
        setDeleting(false)
        setPageError(errorMessage(reason))
      }
    }
  }

  const handleEditSuccess = () => {
    if (!isMounted.current) return
    setEditOpen(false)
    void loadPageData()
  }

  if (loading) {
    return (
      <main className="outfit-detail-page">
        <Spinner label="Loading outfit" />
      </main>
    )
  }

  if (outfit === null) {
    return (
      <main className="outfit-detail-page">
        <div className="outfit-detail-page__not-found">
          <p>Outfit not found.</p>
          <Link className="outfit-detail-page__back" to="/outfits">
            ← Back to outfits
          </Link>
        </div>
      </main>
    )
  }

  return (
    <main className="outfit-detail-page">
      <header className="outfit-detail-page__topbar">
        <Link className="outfit-detail-page__back" to="/outfits">
          ‹ Outfits
        </Link>
        <strong>Outfit</strong>
        <button
          aria-label={outfit?.isFavorite ? 'Remove from favorites' : 'Add to favorites'}
          className="outfit-detail-page__favorite-btn"
          onClick={() => void handleToggleFavorite()}
          type="button"
        >
          {outfit?.isFavorite ? '♥' : '♡'}
        </button>
      </header>

      {pageError && (
        <p className="outfit-detail-page__error" role="alert">
          {pageError}
        </p>
      )}

      <div className="outfit-detail-page__board">
        <OutfitBoard height={600} items={items} width={600} />
      </div>

      <section className="outfit-detail-page__name">
        <span>Nombre</span>
        <strong>{outfit?.name}</strong>
      </section>

      {items.length > 0 && (
        <section>
          <h2 className="outfit-detail-page__items-heading">Prendas · {items.length}</h2>
          <ul className="outfit-detail-page__items-list">
            {items.map((item) => (
              <li className="outfit-detail-page__item" key={item.id}>
                <ItemImage
                  alt={item.name ?? item.category}
                  className="outfit-detail-page__item-thumb"
                  item={item}
                />
                <span className="outfit-detail-page__item-info">
                  {item.name && (
                    <span className="outfit-detail-page__item-name">
                      {item.name}
                    </span>
                  )}
                  <span className="outfit-detail-page__item-category">
                    {item.category} · {item.primaryColor}
                  </span>
                </span>
                <button
                  aria-label={`Eliminar ${item.name ?? item.category} del outfit`}
                  className="outfit-detail-page__item-remove"
                  onClick={() => setEditOpen(true)}
                  type="button"
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <button
        className="outfit-detail-page__add"
        onClick={() => setEditOpen(true)}
        type="button"
      >
        ＋ Añadir prenda
      </button>
      <section className="outfit-detail-page__feedback">
        <span>¿Te gusta este outfit?</span>
        <button
          aria-label="Feedback positivo"
          onClick={() => id && void submitFeedback(id, true)}
          type="button"
        >
          ♡
        </button>
        <button
          aria-label="Feedback negativo"
          onClick={() => id && void submitFeedback(id, false)}
          type="button"
        >
          ♢
        </button>
      </section>
      <Button
        className="outfit-detail-page__delete"
        disabled={isDeleting}
        onClick={() => void handleDelete()}
        type="button"
      >
        {isDeleting ? 'Eliminando…' : 'Eliminar outfit'}
      </Button>

      <Modal
        isOpen={isEditOpen}
        onClose={() => setEditOpen(false)}
        title="Edit outfit"
      >
        <OutfitForm
          initialItemIds={itemIds}
          initialOutfit={outfit ?? undefined}
          onCancel={() => setEditOpen(false)}
          onSuccess={handleEditSuccess}
        />
      </Modal>
    </main>
  )
}
