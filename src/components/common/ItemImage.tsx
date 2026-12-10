import { useEffect, useState } from 'react'
import type { ImgHTMLAttributes } from 'react'
import { db } from '@/db/dexie'
import type { Item } from '@/types'

export interface ItemImageProps
  extends Omit<ImgHTMLAttributes<HTMLImageElement>, 'src'> {
  item: Item
}

export const ItemImage = ({ item, ...props }: ItemImageProps) => {
  const [source, setSource] = useState(item.imageUrl)

  useEffect(() => {
    let active = true
    let objectUrl: string | undefined
    setSource(item.imageUrl)

    const fallbackToLocalBlob = async () => {
      if (!item.imageLocalKey) return
      const storedImage = await db.imageBlobs.get(item.imageLocalKey)
      if (!active || !storedImage) return
      objectUrl = URL.createObjectURL(storedImage.blob)
      setSource(objectUrl)
    }

    void fallbackToLocalBlob()

    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [item.imageUrl, item.imageLocalKey])

  return (
    <img
      {...props}
      onError={(event) => {
        props.onError?.(event)
        if (!item.imageLocalKey || source !== item.imageUrl) return
        void db.imageBlobs
          .get(item.imageLocalKey)
          .then((storedImage) => {
            if (!storedImage) return
            const localUrl = URL.createObjectURL(storedImage.blob)
            setSource(localUrl)
          })
      }}
      src={source}
    />
  )
}
