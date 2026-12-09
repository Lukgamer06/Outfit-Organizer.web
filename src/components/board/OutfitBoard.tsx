import { useEffect, useRef } from 'react'
import type { Item } from '@/types'
import { renderOutfitBoard } from '@/lib/outfitBoard'

export interface OutfitBoardProps {
  items: Item[]
  width?: number
  height?: number
  onRender?: (dataUrl: string) => void
}

export const OutfitBoard = ({
  items,
  width = 600,
  height = 600,
  onRender,
}: OutfitBoardProps) => {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    let active = true
    void renderOutfitBoard(items, canvas, { width, height }).then(() => {
      if (active && onRender) {
        onRender(canvas.toDataURL('image/png'))
      }
    })

    return () => {
      active = false
    }
  }, [items, width, height, onRender])

  return <canvas ref={canvasRef} width={width} height={height} />
}
