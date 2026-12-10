import { useEffect, useState } from 'react'
import { Button, Modal, Spinner } from '@/components/common'
import { FilterBar, ItemForm, ItemGrid, SortBar } from '@/components/wardrobe'
import type { ItemFormValues } from '@/components/wardrobe'
import { useOnlineStatus } from '@/hooks/useOnlineStatus'
import { useWardrobeStore } from '@/stores/wardrobeStore'
import type { Item } from '@/types'
import type { ItemCategory } from '@/types'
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
  const filters = useWardrobeStore((state) => state.filters)
  const setFilters = useWardrobeStore((state) => state.setFilters)
  const isOnline = useOnlineStatus()
  const [isFormOpen, setFormOpen] = useState(false)
  const [selectedItem, setSelectedItem] = useState<Item | undefined>()
  const [pageError, setPageError] = useState<string | null>(null)
  const [isFiltersOpen, setFiltersOpen] = useState(false)
  const categories: Array<{ value: ItemCategory | ''; label: string }> = [
    { value: '', label: 'Todo' },
    { value: 'Top', label: 'Top' },
    { value: 'Bottom', label: 'Bottom' },
    { value: 'Dress', label: 'Vestidos' },
    { value: 'Footwear', label: 'Calzado' },
    { value: 'Accessory', label: 'Accesorios' },
    { value: 'Outerwear', label: 'Abrigos' },
  ]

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
            {items.length > 0
              ? ` · ${items.filter((item) => item.syncStatus === 'pending').length} por sincronizar`
              : ''}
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
      <nav aria-label="Categorías" className="wardrobe-page__categories">
        {categories.map((category) => {
          const selected =
            category.value === ''
              ? filters.categories.length === 0
              : filters.categories.includes(category.value)
          return (
            <button
              aria-pressed={selected}
              className="wardrobe-page__category"
              key={category.label}
              onClick={() =>
                setFilters({
                  categories:
                    category.value === '' ? [] : [category.value as ItemCategory],
                })
              }
              type="button"
            >
              {category.label}
            </button>
          )
        })}
      </nav>
      <div className="wardrobe-page__controls">
        <button
          aria-expanded={isFiltersOpen}
          className="wardrobe-page__filter-button"
          onClick={() => setFiltersOpen((open) => !open)}
          type="button"
        >
          <span aria-hidden="true">≡</span> Filtros
          <span className="wardrobe-page__filter-count">
            {filters.categories.length + filters.colors.length + filters.styleTags.length + filters.weatherWeights.length}
          </span>
        </button>
        <div className="wardrobe-page__sort"><SortBar /></div>
      </div>
      <div
        className={[
          'wardrobe-page__filter-panel',
          isFiltersOpen && 'wardrobe-page__filter-panel--open',
        ]
          .filter(Boolean)
          .join(' ')}
      >
        <FilterBar />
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
        title={selectedItem ? 'Editar prenda' : 'Nueva prenda'}
      >
        <ItemForm
          initialItem={selectedItem}
          onCancel={closeForm}
          onDelete={
            selectedItem
              ? async () => {
                  await handleDelete(selectedItem)
                  closeForm()
                }
              : undefined
          }
          onSubmit={handleSubmit}
        />
      </Modal>
    </main>
  )
}
