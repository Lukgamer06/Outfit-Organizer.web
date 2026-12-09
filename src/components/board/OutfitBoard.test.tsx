import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Item } from '@/types'

const hookMocks = vi.hoisted(() => {
  let canvas: unknown = null
  let effectCallback: (() => void | (() => void)) | undefined

  return {
    useRef: vi.fn(() => ({ current: canvas })),
    useEffect: vi.fn((callback: unknown) => {
      effectCallback = callback as () => void | (() => void)
    }),
    setCanvas: (value: unknown) => {
      canvas = value
    },
    getEffect: () => effectCallback,
    reset: () => {
      canvas = null
      effectCallback = undefined
    },
  }
})

const boardMocks = vi.hoisted(() => ({
  renderOutfitBoard: vi.fn(),
}))

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>()
  return {
    ...actual,
    useRef: hookMocks.useRef,
    useEffect: hookMocks.useEffect,
  }
})

vi.mock('@/lib/outfitBoard', () => ({
  renderOutfitBoard: boardMocks.renderOutfitBoard,
}))

import { BoardThumbnail } from './BoardThumbnail'
import { OutfitBoard } from './OutfitBoard'

const createItem = (id: string): Item => ({
  id,
  userId: 'user-under-test',
  imageUrl: `https://example.com/${id}.png`,
  category: 'Top',
  primaryColor: 'Black',
  styleTags: ['Casual'],
  minTemp: 0,
  maxTemp: 20,
  rainSuitable: true,
  weatherWeight: 'Medium',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  syncStatus: 'synced',
})

const canvasMock = {
  toDataURL: vi.fn(() => 'data:image/png;base64,board'),
}
const canvas = canvasMock as unknown as HTMLCanvasElement

describe('OutfitBoard components', () => {
  beforeEach(() => {
    hookMocks.reset()
    hookMocks.setCanvas(canvas)
    boardMocks.renderOutfitBoard.mockReset()
    boardMocks.renderOutfitBoard.mockResolvedValue(undefined)
    canvasMock.toDataURL.mockClear()
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  it('uses the default dimensions and reports the rendered board data URL', async () => {
    const items = [createItem('shirt')]
    const onRender = vi.fn()
    const element = OutfitBoard({ items, onRender })
    const effect = hookMocks.getEffect()

    expect(element.props.width).toBe(600)
    expect(element.props.height).toBe(600)
    expect(effect).toBeDefined()

    effect?.()
    await Promise.resolve()

    expect(boardMocks.renderOutfitBoard).toHaveBeenCalledWith(items, canvas, {
      width: 600,
      height: 600,
    })
    expect(onRender).toHaveBeenCalledWith('data:image/png;base64,board')
  })

  it('uses new items and dimensions when the board is updated', () => {
    const items = [createItem('coat')]

    OutfitBoard({ items, width: 400, height: 300 })
    const effect = hookMocks.getEffect()

    expect(hookMocks.useEffect).toHaveBeenCalledWith(expect.any(Function), [
      items,
      400,
      300,
      undefined,
    ])
    expect(effect).toBeDefined()
  })

  it('renders BoardThumbnail at exactly 160 by 160', () => {
    const items = [createItem('shoes')]
    const onRender = vi.fn()
    const element = BoardThumbnail({ items, onRender })

    expect(element.props).toMatchObject({
      items,
      onRender,
      width: 160,
      height: 160,
    })
  })

  it('does not report a render after the effect has been cleaned up', async () => {
    let resolveRender: (() => void) | undefined
    boardMocks.renderOutfitBoard.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveRender = resolve
        }),
    )
    const onRender = vi.fn()

    OutfitBoard({ items: [createItem('hat')], onRender })
    const cleanup = hookMocks.getEffect()?.()
    if (typeof cleanup === 'function') cleanup()
    resolveRender?.()
    await Promise.resolve()

    expect(onRender).not.toHaveBeenCalled()
  })
})
