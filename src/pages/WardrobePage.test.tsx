import { isValidElement } from 'react'
import type { ReactElement, ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Button, Modal } from '@/components/common'
import { FilterBar, ItemForm, ItemGrid, SortBar } from '@/components/wardrobe'
import type { ItemFormProps, ItemFormValues } from '@/components/wardrobe'
import type { Item } from '@/types'

const hookMocks = vi.hoisted(() => {
  let cursor = 0
  const stateSlots: unknown[] = []
  const effectSlots: Array<{
    dependencies: readonly unknown[] | undefined
    cleanup?: () => void
  }> = []
  let scheduledEffects: Array<() => void> = []

  return {
    useState: vi.fn((initial: unknown) => {
      const index = cursor++
      if (!(index in stateSlots)) {
        stateSlots[index] =
          typeof initial === 'function' ? (initial as () => unknown)() : initial
      }

      return [
        stateSlots[index],
        (value: unknown) => {
          stateSlots[index] =
            typeof value === 'function'
              ? (value as (previous: unknown) => unknown)(stateSlots[index])
              : value
        },
      ]
    }),
    useEffect: vi.fn(
      (
        callback: () => void | (() => void),
        dependencies?: readonly unknown[],
      ) => {
        const index = cursor++
        const previous = effectSlots[index]
        const changed =
          !previous ||
          !dependencies ||
          !previous.dependencies ||
          dependencies.length !== previous.dependencies.length ||
          dependencies.some(
            (dependency, dependencyIndex) =>
              !Object.is(dependency, previous.dependencies?.[dependencyIndex]),
          )

        if (changed) {
          scheduledEffects.push(() => {
            previous?.cleanup?.()
            const cleanup = callback()
            effectSlots[index] = {
              dependencies,
              ...(typeof cleanup === 'function' && { cleanup }),
            }
          })
        }
      },
    ),
    beginRender: () => {
      cursor = 0
      scheduledEffects = []
    },
    flushEffects: () => {
      const effects = scheduledEffects
      scheduledEffects = []
      effects.forEach((effect) => effect())
    },
    reset: () => {
      effectSlots.forEach((effect) => effect.cleanup?.())
      cursor = 0
      stateSlots.length = 0
      effectSlots.length = 0
      scheduledEffects = []
    },
  }
})

const wardrobeMocks = vi.hoisted(() => {
  const state = {
    items: [] as Item[],
    filteredSortedItems: [] as Item[],
    filters: {
      categories: [] as string[],
      colors: [] as string[],
      styleTags: [] as string[],
      weatherWeights: [] as string[],
    },
    sortKey: 'createdAt',
    hydrated: true,
    loadItems: vi.fn(async () => {}),
    addItem: vi.fn(async () => undefined),
    updateItem: vi.fn(async () => {}),
    deleteItem: vi.fn(async () => {}),
    setFilters: vi.fn(),
    setSortKey: vi.fn(),
  }
  const useWardrobeStore = vi.fn((selector: (value: typeof state) => unknown) =>
    selector(state),
  )

  return { state, useWardrobeStore }
})

const onlineMocks = vi.hoisted(() => {
  const state = { isOnline: true }
  return {
    state,
    useOnlineStatus: vi.fn(() => state.isOnline),
  }
})

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>()
  return {
    ...actual,
    useEffect: hookMocks.useEffect,
    useState: hookMocks.useState,
  }
})

vi.mock('@/stores/wardrobeStore', () => ({
  useWardrobeStore: wardrobeMocks.useWardrobeStore,
}))

vi.mock('@/hooks/useOnlineStatus', () => ({
  useOnlineStatus: onlineMocks.useOnlineStatus,
}))

import { WardrobePage } from './WardrobePage'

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

const getElement = (
  node: ReactNode,
  predicate: (element: TestElement) => boolean,
): TestElement => {
  const element = findElements(node, predicate)[0]
  if (!element)
    throw new Error('Expected wardrobe page element was not rendered.')
  return element
}

const renderPage = (): TestElement => {
  hookMocks.beginRender()
  const page = WardrobePage() as TestElement
  hookMocks.flushEffects()
  return page
}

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

const itemFormValues: ItemFormValues = {
  image: { kind: 'url', url: 'https://example.com/new-item.png' },
  category: 'Top',
  primaryColor: 'Red',
  name: 'Red shirt',
  styleTags: ['Casual'],
  minTemp: 10,
  maxTemp: 24,
  rainSuitable: false,
  weatherWeight: 'Light',
}

const getItemFormProps = (page: ReactNode): ItemFormProps => {
  const formElement = getElement(page, (element) => element.type === ItemForm)
  if (!isValidElement<ItemFormProps>(formElement)) {
    throw new Error('Expected item form properties were not rendered.')
  }
  return formElement.props
}

describe('WardrobePage', () => {
  beforeEach(() => {
    hookMocks.reset()
    wardrobeMocks.state.items = []
    wardrobeMocks.state.filteredSortedItems = []
    wardrobeMocks.state.filters = {
      categories: [],
      colors: [],
      styleTags: [],
      weatherWeights: [],
    }
    wardrobeMocks.state.sortKey = 'createdAt'
    wardrobeMocks.state.hydrated = true
    wardrobeMocks.state.loadItems.mockReset().mockResolvedValue(undefined)
    wardrobeMocks.state.addItem.mockReset().mockResolvedValue(undefined)
    wardrobeMocks.state.updateItem.mockReset().mockResolvedValue(undefined)
    wardrobeMocks.state.deleteItem.mockReset().mockResolvedValue(undefined)
    wardrobeMocks.state.setFilters.mockReset()
    wardrobeMocks.state.setSortKey.mockReset()
    wardrobeMocks.useWardrobeStore.mockClear()
    onlineMocks.state.isOnline = true
    onlineMocks.useOnlineStatus.mockClear()
  })

  it('loads items on mount and renders filters, sort controls, and filtered results', () => {
    wardrobeMocks.state.items = [item]
    wardrobeMocks.state.filteredSortedItems = [item]
    const page = renderPage()

    expect(wardrobeMocks.state.loadItems).toHaveBeenCalledOnce()
    expect(
      findElements(page, (element) => element.type === FilterBar),
    ).toHaveLength(1)
    expect(
      findElements(page, (element) => element.type === SortBar),
    ).toHaveLength(1)
    expect(
      getElement(page, (element) => element.type === ItemGrid).props.items,
    ).toBe(wardrobeMocks.state.filteredSortedItems)
  })

  it('opens the add form and creates an item through the wardrobe store', async () => {
    let page = renderPage()
    const addButton = getElement(
      page,
      (element) =>
        element.type === Button &&
        element.props['aria-label'] === 'Añadir prenda',
    )
    ;(addButton.props.onClick as () => void)()
    page = renderPage()

    const formProps = getItemFormProps(page)
    expect(formProps.initialItem).toBeUndefined()
    await formProps.onSubmit(itemFormValues)

    expect(wardrobeMocks.state.addItem).toHaveBeenCalledWith({
      ...itemFormValues,
    })
    expect(
      getElement(renderPage(), (element) => element.type === Modal).props
        .isOpen,
    ).toBe(false)
  })

  it('opens the selected item for editing and saves changes through the store', async () => {
    wardrobeMocks.state.items = [item]
    wardrobeMocks.state.filteredSortedItems = [item]
    let page = renderPage()
    const grid = getElement(page, (element) => element.type === ItemGrid)
    ;(grid.props.onSelect as (selected: Item) => void)(item)
    page = renderPage()

    const formProps = getItemFormProps(page)
    expect(formProps.initialItem).toBe(item)
    await formProps.onSubmit(itemFormValues)

    expect(wardrobeMocks.state.updateItem).toHaveBeenCalledWith(
      item.id,
      {
        category: 'Top',
        primaryColor: 'Red',
        name: 'Red shirt',
        styleTags: ['Casual'],
        minTemp: 10,
        maxTemp: 24,
        rainSuitable: false,
        weatherWeight: 'Light',
      },
      itemFormValues.image,
    )
  })

  it('deletes an item through the wardrobe store', async () => {
    wardrobeMocks.state.items = [item]
    wardrobeMocks.state.filteredSortedItems = [item]
    const page = renderPage()
    const grid = getElement(page, (element) => element.type === ItemGrid)

    await (grid.props.onDelete as (selected: Item) => Promise<void>)(item)

    expect(wardrobeMocks.state.deleteItem).toHaveBeenCalledWith(item.id)
  })

  it('shows the offline banner while rendering locally loaded items', () => {
    onlineMocks.state.isOnline = false
    wardrobeMocks.state.items = [item]
    wardrobeMocks.state.filteredSortedItems = [item]

    const markup = renderToStaticMarkup(renderPage())

    expect(markup).toContain('Sin conexión. Mostrando prendas guardadas.')
    expect(markup).toContain('Rain jacket')
  })

  it('surfaces item-loading failures instead of leaving a permanent spinner', async () => {
    wardrobeMocks.state.hydrated = false
    wardrobeMocks.state.loadItems.mockRejectedValueOnce(
      new Error('Local wardrobe is unavailable.'),
    )

    renderPage()
    await Promise.resolve()
    const markup = renderToStaticMarkup(renderPage())

    expect(markup).toContain('Local wardrobe is unavailable.')
    expect(markup).not.toContain('Loading wardrobe')
  })

  it('passes captured files to the wardrobe store for image persistence', async () => {
    const page = renderPage()
    ;(
      getElement(
        page,
        (element) =>
          element.type === Button &&
          element.props['aria-label'] === 'Añadir prenda',
      ).props.onClick as () => void
    )()
    const formProps = getItemFormProps(renderPage())
    const fileValues: ItemFormValues = {
      ...itemFormValues,
      image: {
        kind: 'file',
        file: new File(['image'], 'shirt.png', { type: 'image/png' }),
      },
    }

    await formProps.onSubmit(fileValues)

    expect(wardrobeMocks.state.addItem).toHaveBeenCalledWith(fileValues)
  })
})
