import { isValidElement } from 'react'
import type { ReactElement, ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Item } from '@/types'

const wardrobeMocks = vi.hoisted(() => {
  const state = {
    filters: {
      categories: [] as string[],
      colors: [] as string[],
      styleTags: [] as string[],
      weatherWeights: [] as string[],
    },
    sortKey: 'createdAt',
    setFilters: vi.fn(),
    setSortKey: vi.fn(),
  }
  const useWardrobeStore = vi.fn((selector: (value: typeof state) => unknown) =>
    selector(state),
  )

  return { state, useWardrobeStore }
})

vi.mock('@/stores/wardrobeStore', () => ({
  useWardrobeStore: wardrobeMocks.useWardrobeStore,
}))

import { FilterBar, ItemCard, ItemGrid, SortBar } from './index'

const item: Item = {
  id: 'item-1',
  userId: 'user-1',
  imageUrl: 'https://example.com/jacket.png',
  category: 'Outerwear',
  primaryColor: 'Blue',
  name: 'Rain jacket',
  styleTags: ['Casual'],
  minTemp: 5,
  maxTemp: 18,
  rainSuitable: true,
  weatherWeight: 'Medium',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-02T00:00:00.000Z',
  syncStatus: 'synced',
}

type TestElement = ReactElement<Record<string, unknown>>

const findElements = (
  node: ReactNode,
  predicate: (element: TestElement) => boolean,
): TestElement[] => {
  if (Array.isArray(node)) {
    return node.flatMap((child) => findElements(child, predicate))
  }
  if (!isValidElement(node)) return []

  const element = node as TestElement
  const children = element.props.children as ReactNode
  return [
    ...(predicate(element) ? [element] : []),
    ...findElements(children, predicate),
  ]
}

describe('wardrobe components', () => {
  beforeEach(() => {
    wardrobeMocks.state.filters = {
      categories: [],
      colors: [],
      styleTags: [],
      weatherWeights: [],
    }
    wardrobeMocks.state.sortKey = 'createdAt'
    wardrobeMocks.state.setFilters.mockClear()
    wardrobeMocks.state.setSortKey.mockClear()
  })

  it('displays the item thumbnail, category, name, and edit/delete actions', () => {
    const onSelect = vi.fn()
    const onDelete = vi.fn()
    const card = ItemCard({ item, onDelete, onSelect })
    const markup = renderToStaticMarkup(card)

    expect(markup).toContain(`src="${item.imageUrl}"`)
    expect(markup).toContain('alt="Rain jacket"')
    expect(markup).toContain('Outerwear')
    expect(markup).toContain('Rain jacket')
    expect(markup).toContain('aria-label="Edit Rain jacket"')
    expect(markup).toContain('aria-label="Delete Rain jacket"')

    const editButton = findElements(
      card,
      (element) => element.props['aria-label'] === 'Edit Rain jacket',
    )[0]
    const deleteButton = findElements(
      card,
      (element) => element.props['aria-label'] === 'Delete Rain jacket',
    )[0]

    const selectItem = editButton.props.onClick as () => void
    const deleteItem = deleteButton.props.onClick as () => void
    selectItem()
    deleteItem()

    expect(onSelect).toHaveBeenCalledWith(item)
    expect(onDelete).toHaveBeenCalledWith(item)
  })

  it('renders each item in the responsive wardrobe grid', () => {
    const onSelect = vi.fn()
    const onDelete = vi.fn()
    const markup = renderToStaticMarkup(
      <ItemGrid
        items={[item, { ...item, id: 'item-2', name: 'Blue coat' }]}
        onDelete={onDelete}
        onSelect={onSelect}
      />,
    )

    expect(markup).toContain('aria-label="Wardrobe items"')
    expect(markup).toContain('Rain jacket')
    expect(markup).toContain('Blue coat')
  })

  it('renders all filter groups and updates the store for a selected filter', () => {
    const filterBar = FilterBar()
    const categoryGroup = findElements(
      filterBar,
      (element) =>
        typeof element.type === 'function' &&
        element.props.name === 'categories',
    )[0]
    const onChange = categoryGroup.props.onChange as (
      selected: string[],
    ) => void
    onChange(['Top'])

    const markup = renderToStaticMarkup(filterBar)
    expect(markup).toContain('<legend>Category</legend>')
    expect(markup).toContain('<legend>Color</legend>')
    expect(markup).toContain('<legend>Style tag</legend>')
    expect(markup).toContain('<legend>Weather weight</legend>')
    for (const option of [
      'Top',
      'Bottom',
      'Dress',
      'Footwear',
      'Accessory',
      'Outerwear',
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
      'Casual',
      'Formal',
      'Sport',
      'Streetwear',
      'Business',
      'Party',
      'Light',
      'Medium',
      'Heavy',
    ]) {
      expect(markup).toContain(`value="${option}"`)
    }
    expect(wardrobeMocks.state.setFilters).toHaveBeenCalledWith({
      categories: ['Top'],
    })
  })

  it('renders the documented sort keys and updates the store', () => {
    const sortBar = SortBar()
    const select = findElements(
      sortBar,
      (element) => element.type === 'select',
    )[0]
    const onChange = select.props.onChange as (event: {
      currentTarget: { value: string }
    }) => void

    onChange({ currentTarget: { value: 'updatedAt' } })

    const markup = renderToStaticMarkup(sortBar)
    expect(markup).toContain('Creation date')
    expect(markup).toContain('Last modification date')
    expect(markup).toContain('Category')
    expect(wardrobeMocks.state.setSortKey).toHaveBeenCalledWith('updatedAt')
  })
})
