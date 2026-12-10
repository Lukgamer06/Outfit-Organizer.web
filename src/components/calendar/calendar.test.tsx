import { isValidElement } from 'react'
import type { ReactElement, ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Item, OutfitAssignment } from '@/types'
import { BoardThumbnail } from '@/components/board/BoardThumbnail'
import { CalendarCell } from './CalendarCell'
import { CalendarMonth } from './CalendarMonth'
import { CalendarWeek } from './CalendarWeek'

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

const item: Item = {
  id: 'item-under-test',
  userId: 'user-under-test',
  imageUrl: 'https://example.com/shirt.png',
  category: 'Top',
  primaryColor: 'Blue',
  styleTags: ['Casual'],
  minTemp: 0,
  maxTemp: 20,
  rainSuitable: true,
  weatherWeight: 'Light',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  syncStatus: 'synced',
}

const assignment: OutfitAssignment = {
  id: 'assignment-under-test',
  userId: 'user-under-test',
  date: '2026-03-12',
  outfitId: 'outfit-under-test',
  createdAt: '2026-03-01T00:00:00.000Z',
  syncStatus: 'synced',
}

describe('calendar components', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('renders the day number, highlights today, and forwards selection', () => {
    const date = new Date(2026, 2, 12)
    const onSelect = vi.fn()
    const cell = CalendarCell({
      date,
      isToday: true,
      onSelect,
      outfitAssignment: assignment,
      assignedItems: [item],
    })
    const markup = renderToStaticMarkup(cell)

    expect(markup).toContain('aria-current="date"')
    expect(markup).toContain('dateTime="2026-03-12">12</time>')
    expect(markup).toContain('<canvas')
    expect(findElements(cell, (element) => element.type === BoardThumbnail))
      .toHaveLength(1)

    const dateButton = findElements(
      cell,
      (element) => element.type === 'button',
    )[0]
    ;(dateButton.props.onClick as () => void)()
    expect(onSelect).toHaveBeenCalledWith(date)
  })

  it('renders every date in the viewed month in a seven-column grid', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 2, 12, 12))
    const onSelect = vi.fn()
    const month = CalendarMonth({
      viewDate: new Date(2026, 2, 1),
      assignments: [assignment],
      onSelect,
      itemsByOutfit: new Map([[assignment.outfitId, [item]]]),
    })
    const cells = findElements(
      month,
      (element) => element.type === CalendarCell,
    )
    const markup = renderToStaticMarkup(month)

    expect(cells).toHaveLength(31)
    expect(findElements(month, (element) => element.type === 'div' && element.props.role === 'row'))
      .toHaveLength(7)
    expect(markup.match(/role="columnheader"/g)).toHaveLength(7)
    expect(markup.match(/<time /g)).toHaveLength(31)
    expect(markup.match(/<canvas/g)).toHaveLength(1)
    expect(
      cells.find((cell) => (cell.props.date as Date).getDate() === 12)?.props
        .isToday,
    ).toBe(true)
    expect(
      cells.find((cell) => (cell.props.date as Date).getDate() === 12)?.props
        .assignedItems,
    ).toEqual([item])
  })

  it('renders the Sunday-to-Saturday week containing the view date', () => {
    const week = CalendarWeek({
      viewDate: new Date(2026, 2, 12),
      assignments: [assignment],
      onSelect: vi.fn(),
      itemsByOutfit: new Map([[assignment.outfitId, [item]]]),
    })
    const cells = findElements(
      week,
      (element) => element.type === CalendarCell,
    )
    const dates = cells.map((cell) => cell.props.date as Date)
    const markup = renderToStaticMarkup(week)

    expect(dates).toHaveLength(7)
    expect(dates[0].getDay()).toBe(1)
    expect(dates[0].getDate()).toBe(9)
    expect(dates[6].getDate()).toBe(15)
    expect(markup.match(/role="columnheader"/g)).toHaveLength(7)
    expect(markup.match(/<time /g)).toHaveLength(7)
    expect(markup.match(/<canvas/g)).toHaveLength(1)
  })

  it('handles month boundaries and omits assignments outside the viewed month', () => {
    const month = CalendarMonth({
      viewDate: new Date(2026, 1, 1),
      assignments: [assignment],
      onSelect: vi.fn(),
    })
    const dates = findElements(
      month,
      (element) => element.type === CalendarCell,
    ).map((cell) => cell.props.date as Date)

    expect(dates).toHaveLength(28)
    expect(dates.every((date) => date.getMonth() === 1)).toBe(true)
  })
})
