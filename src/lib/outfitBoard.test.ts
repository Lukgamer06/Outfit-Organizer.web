import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import fc from 'fast-check'
import type { Item } from '@/types'
import { generateThumbnail, renderOutfitBoard } from './outfitBoard'

class MockImage {
  naturalWidth = 200
  naturalHeight = 100
  crossOrigin: string | null = null
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  private imageSource = ''

  get src(): string {
    return this.imageSource
  }

  set src(value: string) {
    this.imageSource = value
    queueMicrotask(() => this.onload?.())
  }
}

const createItem = (index: number): Item => ({
  id: `item-${index}`,
  userId: 'user-under-test',
  imageUrl: `https://example.com/item-${index}.png`,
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

const itemsArbitrary: fc.Arbitrary<Item[]> = fc
  .array(fc.webUrl(), { minLength: 1, maxLength: 8 })
  .map((imageUrls) =>
    imageUrls.map((imageUrl, index) => ({
      ...createItem(index),
      imageUrl,
    })),
  )

const createCanvas = () => {
  const context = { drawImage: vi.fn() }
  const canvas = {
    width: 0,
    height: 0,
    getContext: vi.fn(() => context),
    toDataURL: vi.fn(() => {
      const drawing = context.drawImage.mock.calls.map((call) => {
        const image = call[0]
        if (!(image instanceof MockImage)) {
          throw new Error('Expected outfit board to draw a loaded image.')
        }

        return { source: image.src, arguments: call.slice(1) }
      })

      return `data:image/png;base64,${btoa(JSON.stringify(drawing))}`
    }),
  } as unknown as HTMLCanvasElement

  return { canvas, context }
}

const getDestination = (drawImageCall: unknown[]): number[] =>
  drawImageCall.slice(-4) as number[]

describe('outfitBoard', () => {
  beforeEach(() => {
    vi.stubGlobal('Image', MockImage)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('fills the canvas with one image using a centered cover crop', async () => {
    const { canvas, context } = createCanvas()

    await renderOutfitBoard([createItem(0)], canvas, {
      width: 100,
      height: 100,
    })

    expect(context.drawImage).toHaveBeenCalledOnce()
    expect(context.drawImage.mock.calls[0]).toEqual([
      expect.any(MockImage),
      50,
      0,
      100,
      100,
      0,
      0,
      100,
      100,
    ])
    expect(canvas.width).toBe(100)
    expect(canvas.height).toBe(100)
  })

  it('places two images side by side and three in a top-and-bottom layout', async () => {
    const twoItemBoard = createCanvas()
    await renderOutfitBoard(
      [createItem(0), createItem(1)],
      twoItemBoard.canvas,
      { width: 100, height: 80 },
    )
    expect(
      twoItemBoard.context.drawImage.mock.calls.map(getDestination),
    ).toEqual([
      [0, 0, 50, 80],
      [50, 0, 50, 80],
    ])

    const threeItemBoard = createCanvas()
    await renderOutfitBoard(
      [createItem(0), createItem(1), createItem(2)],
      threeItemBoard.canvas,
      { width: 100, height: 80 },
    )
    expect(
      threeItemBoard.context.drawImage.mock.calls.map(getDestination),
    ).toEqual([
      [0, 0, 100, 40],
      [0, 40, 50, 40],
      [50, 40, 50, 40],
    ])
  })

  it('stacks all items after the first three in the final quadrant', async () => {
    const fourItemBoard = createCanvas()
    await renderOutfitBoard(
      Array.from({ length: 4 }, (_, index) => createItem(index)),
      fourItemBoard.canvas,
      { width: 100, height: 100 },
    )
    expect(
      fourItemBoard.context.drawImage.mock.calls.map(getDestination),
    ).toEqual([
      [0, 0, 50, 50],
      [50, 0, 50, 50],
      [0, 50, 50, 50],
      [50, 50, 50, 50],
    ])

    const { canvas, context } = createCanvas()

    await renderOutfitBoard(
      Array.from({ length: 5 }, (_, index) => createItem(index)),
      canvas,
      { width: 100, height: 100 },
    )

    expect(context.drawImage).toHaveBeenCalledTimes(5)
    expect(context.drawImage.mock.calls.map(getDestination)).toEqual([
      [0, 0, 50, 50],
      [50, 0, 50, 50],
      [0, 50, 50, 50],
      [50, 50, 50, 25],
      [50, 75, 50, 25],
    ])
  })

  it('Property 10: Outfit Board Renders All Items — Validates: Requirements 4.1, 4.3', async () => {
    await fc.assert(
      fc.asyncProperty(itemsArbitrary, async (items) => {
        const { canvas, context } = createCanvas()

        await renderOutfitBoard(items, canvas, {
          width: 320,
          height: 240,
        })

        expect(context.drawImage).toHaveBeenCalledTimes(items.length)
      }),
      { numRuns: 100 },
    )
  })

  it('creates a 160 by 160 PNG thumbnail', async () => {
    const { canvas, context } = createCanvas()
    const createElement = vi.fn(() => canvas)
    vi.stubGlobal('document', { createElement })

    const thumbnail = await generateThumbnail([createItem(0)])

    expect(thumbnail).toMatch(/^data:image\/png;base64,/)
    expect(createElement).toHaveBeenCalledWith('canvas')
    expect(canvas.width).toBe(160)
    expect(canvas.height).toBe(160)
    expect(canvas.toDataURL).toHaveBeenCalledWith('image/png')
    expect(context.drawImage).toHaveBeenCalledOnce()
  })

  it('Property 11: Thumbnail Determinism — Validates: Requirements 4.4, 4.5', async () => {
    await fc.assert(
      fc.asyncProperty(itemsArbitrary, async (items) => {
        const canvases = [createCanvas(), createCanvas()]
        let canvasIndex = 0
        vi.stubGlobal('document', {
          createElement: vi.fn(() => canvases[canvasIndex++].canvas),
        })

        const firstThumbnail = await generateThumbnail(items)
        const secondThumbnail = await generateThumbnail(items)

        expect(secondThumbnail).toBe(firstThumbnail)
      }),
      { numRuns: 100 },
    )
  })
})
