import { isValidElement } from 'react'
import type { ReactElement, ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Button, Modal } from '@/components/common'
import { CalendarMonth, CalendarWeek } from '@/components/calendar'
import type { Outfit, OutfitAssignment } from '@/types'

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

const calendarMocks = vi.hoisted(() => {
  const state = {
    mode: 'monthly' as 'monthly' | 'weekly',
    assignments: [] as OutfitAssignment[],
    itemsByOutfit: new Map(),
    viewDate: new Date(2026, 2, 1),
    loadAssignments: vi.fn(async () => {}),
    assignOutfit: vi.fn(async (date: string, outfitId: string) => {
      state.assignments = [
        ...state.assignments.filter((assignment) => assignment.date !== date),
        {
          id: 'new-assignment',
          userId: 'user-1',
          date,
          outfitId,
          createdAt: '2026-03-01T00:00:00.000Z',
          syncStatus: 'pending',
        },
      ]
    }),
    removeAssignment: vi.fn(async (date: string) => {
      state.assignments = state.assignments.filter(
        (assignment) => assignment.date !== date,
      )
    }),
    setMode: vi.fn((mode: 'monthly' | 'weekly') => {
      state.mode = mode
    }),
    setViewDate: vi.fn((date: Date) => {
      state.viewDate = date
    }),
  }
  const useCalendarStore = vi.fn((selector: (value: typeof state) => unknown) =>
    selector(state),
  )

  return { state, useCalendarStore }
})

const outfitMocks = vi.hoisted(() => {
  const state = {
    outfits: [] as Outfit[],
    loadOutfits: vi.fn(async () => {}),
  }
  const useOutfitStore = vi.fn((selector: (value: typeof state) => unknown) =>
    selector(state),
  )
  return { state, useOutfitStore }
})

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>()
  return {
    ...actual,
    useEffect: hookMocks.useEffect,
    useState: hookMocks.useState,
  }
})

vi.mock('@/stores/calendarStore', () => ({
  useCalendarStore: calendarMocks.useCalendarStore,
}))

vi.mock('@/stores/outfitStore', () => ({
  useOutfitStore: outfitMocks.useOutfitStore,
}))

import { CalendarPage } from './CalendarPage'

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
    throw new Error('Expected calendar page element was not rendered.')
  return element
}

const renderPage = (): TestElement => {
  hookMocks.beginRender()
  const page = CalendarPage() as TestElement
  hookMocks.flushEffects()
  return page
}

const settlePromises = async () => {
  await Promise.resolve()
  await Promise.resolve()
  await Promise.resolve()
}

const outfit: Outfit = {
  id: 'outfit-1',
  userId: 'user-1',
  name: 'Rainy day',
  isFavorite: false,
  createdAt: '2026-03-01T00:00:00.000Z',
  updatedAt: '2026-03-01T00:00:00.000Z',
  syncStatus: 'synced',
}

const assignment: OutfitAssignment = {
  id: 'assignment-1',
  userId: 'user-1',
  date: '2026-03-12',
  outfitId: outfit.id,
  createdAt: '2026-03-01T00:00:00.000Z',
  syncStatus: 'synced',
}

const findButton = (page: ReactNode, accessibleName: string): TestElement =>
  getElement(
    page,
    (element) =>
      element.type === Button &&
      (element.props['aria-label'] === accessibleName ||
        element.props.children === accessibleName),
  )

describe('CalendarPage', () => {
  beforeEach(() => {
    hookMocks.reset()
    calendarMocks.state.mode = 'monthly'
    calendarMocks.state.assignments = []
    calendarMocks.state.itemsByOutfit = new Map()
    calendarMocks.state.viewDate = new Date(2026, 2, 1)
    calendarMocks.state.loadAssignments.mockReset().mockResolvedValue(undefined)
    calendarMocks.state.assignOutfit
      .mockReset()
      .mockImplementation(async (date, outfitId) => {
        calendarMocks.state.assignments = [
          ...calendarMocks.state.assignments.filter(
            (existing) => existing.date !== date,
          ),
          {
            ...assignment,
            date,
            outfitId,
          },
        ]
      })
    calendarMocks.state.removeAssignment
      .mockReset()
      .mockImplementation(async (date) => {
        calendarMocks.state.assignments =
          calendarMocks.state.assignments.filter(
            (existing) => existing.date !== date,
          )
      })
    calendarMocks.state.setMode.mockClear()
    calendarMocks.state.setViewDate.mockClear()
    outfitMocks.state.outfits = [outfit]
    outfitMocks.state.loadOutfits.mockReset().mockResolvedValue(undefined)
    calendarMocks.useCalendarStore.mockClear()
    outfitMocks.useOutfitStore.mockClear()
  })

  it('loads assignments and outfits and renders the selected calendar mode', async () => {
    const page = renderPage()
    expect(calendarMocks.state.loadAssignments).toHaveBeenCalledOnce()
    expect(outfitMocks.state.loadOutfits).toHaveBeenCalledOnce()

    await settlePromises()
    const loadedPage = renderPage()
    expect(
      findElements(loadedPage, (element) => element.type === CalendarMonth),
    ).toHaveLength(1)
    expect(
      getElement(loadedPage, (element) => element.type === CalendarMonth).props
        .assignments,
    ).toBe(calendarMocks.state.assignments)
    expect(
      findElements(page, (element) => element.type === Modal),
    ).toHaveLength(1)
  })

  it('toggles between monthly and weekly views using calendarStore', async () => {
    renderPage()
    await settlePromises()
    const monthPage = renderPage()
    ;(findButton(monthPage, 'Semana').props.onClick as () => void)()
    const weekPage = renderPage()

    expect(calendarMocks.state.setMode).toHaveBeenCalledWith('weekly')
    expect(
      findElements(weekPage, (element) => element.type === CalendarWeek),
    ).toHaveLength(1)
    ;(findButton(weekPage, 'Mes').props.onClick as () => void)()
    expect(calendarMocks.state.setMode).toHaveBeenLastCalledWith('monthly')
  })

  it('opens the outfit picker for a date and assigns the selected outfit', async () => {
    renderPage()
    await settlePromises()
    let page = renderPage()
    const calendar = getElement(
      page,
      (element) => element.type === CalendarMonth,
    )
    const selectDate = calendar.props.onSelect as (date: Date) => void
    selectDate(new Date(2026, 2, 12))
    page = renderPage()

    const modal = getElement(page, (element) => element.type === Modal)
    expect(modal.props.isOpen).toBe(true)
    expect(modal.props.title).toContain('March 12')
    const select = getElement(page, (element) => element.type === 'select')
    ;(
      select.props.onChange as (event: {
        currentTarget: { value: string }
      }) => void
    )({ currentTarget: { value: outfit.id } })
    page = renderPage()

    const form = getElement(page, (element) => element.type === 'form')
    await (
      form.props.onSubmit as (event: {
        preventDefault: () => void
      }) => Promise<void>
    )({ preventDefault: vi.fn() })

    expect(calendarMocks.state.assignOutfit).toHaveBeenCalledWith(
      '2026-03-12',
      outfit.id,
    )
    expect(
      getElement(renderPage(), (element) => element.type === Modal).props
        .isOpen,
    ).toBe(false)
  })

  it('preselects an assigned outfit and removes its assignment from the picker', async () => {
    calendarMocks.state.assignments = [assignment]
    renderPage()
    await settlePromises()
    let page = renderPage()
    const calendar = getElement(
      page,
      (element) => element.type === CalendarMonth,
    )
    ;(calendar.props.onSelect as (date: Date) => void)(new Date(2026, 2, 12))
    page = renderPage()

    const select = getElement(page, (element) => element.type === 'select')
    expect(select.props.value).toBe(outfit.id)
    expect(findButton(page, 'Replace outfit').props.disabled).toBe(false)
    await (
      findButton(page, 'Remove assignment').props.onClick as () => Promise<void>
    )()

    expect(calendarMocks.state.removeAssignment).toHaveBeenCalledWith(
      '2026-03-12',
    )
    expect(
      getElement(renderPage(), (element) => element.type === Modal).props
        .isOpen,
    ).toBe(false)
  })

  it('navigates periods and returns the selected mode to today', () => {
    const page = renderPage()
    ;(findButton(page, 'Anterior').props.onClick as () => void)()
    expect(calendarMocks.state.setViewDate).toHaveBeenCalledWith(
      new Date(2026, 1, 1),
    )
    ;(findButton(page, 'Hoy').props.onClick as () => void)()
    expect(calendarMocks.state.setViewDate).toHaveBeenLastCalledWith(
      expect.any(Date),
    )
  })

  it('surfaces loading errors from either calendar source', async () => {
    calendarMocks.state.loadAssignments.mockRejectedValueOnce(
      new Error('Assignments unavailable.'),
    )
    renderPage()
    await settlePromises()

    expect(renderToStaticMarkup(renderPage())).toContain(
      'Assignments unavailable.',
    )
  })
})
