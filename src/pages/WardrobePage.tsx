import { useEffect, useState } from 'react'
import { Button, Modal, Spinner } from '@/components/common'
import { FilterBar, ItemForm, ItemGrid, SortBar } from '@/components/wardrobe'
import type { ItemFormValues } from '@/components/wardrobe'
import { useOnlineStatus } from '@/hooks/useOnlineStatus'
import { useWardrobeStore } from '@/stores/wardrobeStore'
import type { Item } from '@/types'
import './WardrobePage.css'

const errorMessage = (reason: unknown): string =>
  reason instanceof Error ? reason.message : 'Unable to load the wardrobe.'

export const WardrobePage = () => {
  const filteredSortedItems = useWardrobeStore(
    (state) => state.filteredSortedItems,
  )
  const items = useWardrobeStore((state) => state.items)
  const hydrated = useWardrobeStore((state) => state.hydrated)
  const loadItems = useWardrobeStore((state) => state.loadItems)
  const addItem = useWardrobeStore((state) => state.addItem)
  const updateItem = useWardrobeStore((state) => state.updateItem)
  const deleteItem = useWardrobeStore((state) => state.deleteItem)
  const isOnline = useOnlineStatus()
  const [isFormOpen, setFormOpen] = useState(false)
  const [selectedItem, setSelectedItem] = useState<Item | undefined>()
  const [pageError, setPageError] = useState<string | null>(null)

  useEffect(() => {
    let isMounted = true
    void loadItems().catch((reason: unknown) => {
      if (isMounted) setPageError(errorMessage(reason))
    })

    return () => {
      isMounted = false
    }
  }, [loadItems])

  const closeForm = () => {
    setFormOpen(false)
    setSelectedItem(undefined)
  }

  const openAddForm = () => {
    setPageError(null)
    setSelectedItem(undefined)
    setFormOpen(true)
  }

  const openEditForm = (item: Item) => {
    setPageError(null)
    setSelectedItem(item)
    setFormOpen(true)
  }

  const handleSubmit = async (values: ItemFormValues) => {
    if (selectedItem) {
      const { image, ...metadata } = values
      await updateItem(selectedItem.id, metadata, image)
    } else {
      await addItem(values)
    }
    closeForm()
  }

  const handleDelete = async (item: Item) => {
    setPageError(null)
    try {
      await deleteItem(item.id)
    } catch (reason: unknown) {
      setPageError(errorMessage(reason))
    }
  }

  return (
    <main className="wardrobe-page">
      <header className="wardrobe-page__header">
        <div>
          <h1>Armario</h1>
          <p className="wardrobe-page__subtitle">
            {items.length} prendas
            {items.length > 0 ? ' · ' : ''}
            <span>
              {items.filter((item) => item.syncStatus === 'pending').length}{' '}
              pendientes
            </span>
          </p>
        </div>
      </header>
      {!isOnline && (
        <p className="wardrobe-page__offline" role="status">
          Sin conexión. Mostrando prendas guardadas.
        </p>
      )}
      {pageError && (
        <p className="wardrobe-page__error" role="alert">
          {pageError}
        </p>
      )}
      <div className="wardrobe-page__controls">
        <FilterBar />
        <SortBar />
      </div>
      {!hydrated && !pageError && <Spinner label="Loading wardrobe" />}
      {hydrated && items.length === 0 && (
        <p className="wardrobe-page__empty">
          No hay prendas todavía. Añade una prenda para empezar.
        </p>
      )}
      {hydrated && items.length > 0 && filteredSortedItems.length === 0 && (
        <p className="wardrobe-page__empty">
          Ninguna prenda coincide con los filtros seleccionados.
        </p>
      )}
      <ItemGrid
        items={filteredSortedItems}
        onDelete={handleDelete}
        onSelect={openEditForm}
      />
      <Button
        aria-label="Añadir prenda"
        className="wardrobe-page__add-button"
        onClick={openAddForm}
      >
        +
      </Button>
      <Modal
        isOpen={isFormOpen}
        onClose={closeForm}
        title={selectedItem ? 'Edit item' : 'Add item'}
      >
        <ItemForm
          initialItem={selectedItem}
          onCancel={closeForm}
          onSubmit={handleSubmit}
        />
      </Modal>
    </main>
  )
}
