import type { Item } from '@/types'
import { db } from '@/db/dexie'

interface BoardCell {
  x: number
  y: number
  w: number
  h: number
}

interface BoardOptions {
  width: number
  height: number
}

const loadImageFromUrl = (
  url: string,
  crossOrigin = true,
): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const image = new Image()
    if (crossOrigin) image.crossOrigin = 'anonymous'
    image.onload = () => {
      if (image.naturalWidth === 0 || image.naturalHeight === 0) {
        reject(new Error(`Invalid image dimensions: ${url}`))
        return
      }
      resolve(image)
    }
    image.onerror = () => reject(new Error(`Unable to load image: ${url}`))
    image.src = url
  })

const loadImage = async (item: Item): Promise<HTMLImageElement> => {
  try {
    return await loadImageFromUrl(item.imageUrl)
  } catch (remoteError: unknown) {
    if (!item.imageLocalKey) throw remoteError
    const storedImage = await db.imageBlobs.get(item.imageLocalKey)
    if (!storedImage) throw remoteError
    const objectUrl = URL.createObjectURL(storedImage.blob)
    try {
      return await loadImageFromUrl(objectUrl, false)
    } finally {
      URL.revokeObjectURL(objectUrl)
    }
  }
}

const computeLayout = (count: number, W: number, H: number): BoardCell[] => {
  if (count === 1) return [{ x: 0, y: 0, w: W, h: H }]
  if (count === 2) {
    return [
      { x: 0, y: 0, w: W / 2, h: H },
      { x: W / 2, y: 0, w: W / 2, h: H },
    ]
  }
  if (count === 3) {
    return [
      { x: 0, y: 0, w: W, h: H / 2 },
      { x: 0, y: H / 2, w: W / 2, h: H / 2 },
      { x: W / 2, y: H / 2, w: W / 2, h: H / 2 },
    ]
  }

  const gridCells: BoardCell[] = [
    { x: 0, y: 0, w: W / 2, h: H / 2 },
    { x: W / 2, y: 0, w: W / 2, h: H / 2 },
    { x: 0, y: H / 2, w: W / 2, h: H / 2 },
    { x: W / 2, y: H / 2, w: W / 2, h: H / 2 },
  ]
  if (count <= 4) return gridCells.slice(0, count)

  const stackedCount = count - 3
  const stackedHeight = H / 2 / stackedCount

  return [
    ...gridCells.slice(0, 3),
    ...Array.from({ length: stackedCount }, (_, index) => ({
      x: W / 2,
      y: H / 2 + index * stackedHeight,
      w: W / 2,
      h: stackedHeight,
    })),
  ]
}

const drawCropped = (
  context: CanvasRenderingContext2D,
  image: HTMLImageElement,
  cell: BoardCell,
): void => {
  const sourceAspectRatio = image.naturalWidth / image.naturalHeight
  const destinationAspectRatio = cell.w / cell.h

  let sourceX = 0
  let sourceY = 0
  let sourceWidth = image.naturalWidth
  let sourceHeight = image.naturalHeight

  if (sourceAspectRatio > destinationAspectRatio) {
    sourceWidth = image.naturalHeight * destinationAspectRatio
    sourceX = (image.naturalWidth - sourceWidth) / 2
  } else {
    sourceHeight = image.naturalWidth / destinationAspectRatio
    sourceY = (image.naturalHeight - sourceHeight) / 2
  }

  context.drawImage(
    image,
    sourceX,
    sourceY,
    sourceWidth,
    sourceHeight,
    cell.x,
    cell.y,
    cell.w,
    cell.h,
  )
}

export const renderOutfitBoard = async (
  items: Item[],
  canvas: HTMLCanvasElement,
  options: BoardOptions,
): Promise<void> => {
  canvas.width = options.width
  canvas.height = options.height

  const context = canvas.getContext('2d')
  if (!context) {
    throw new Error('Unable to get a 2D context for the outfit board.')
  }

  const layout = computeLayout(items.length, options.width, options.height)
  const images = await Promise.all(items.map(loadImage))

  images.forEach((image, index) => {
    const cell = layout[index]
    if (!cell) {
      throw new Error(`Missing outfit board layout cell for item ${index}.`)
    }

    drawCropped(context, image, cell)
  })
}

export const generateThumbnail = async (items: Item[]): Promise<string> => {
  const canvas = document.createElement('canvas')
  await renderOutfitBoard(items, canvas, { width: 160, height: 160 })
  return canvas.toDataURL('image/png')
}
