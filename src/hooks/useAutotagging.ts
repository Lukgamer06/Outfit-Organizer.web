import { useCallback, useRef, useState } from 'react'
import { AutotagTimeoutError, autotagService } from '@/services/autotagService'
import type { AutotagResult } from '@/types'

export interface AutotaggingState {
  analyze(imageFile: File): Promise<void>
  isLoading: boolean
  result: AutotagResult | null
  error: unknown | null
}

export const useAutotagging = (): AutotaggingState => {
  const [isLoading, setIsLoading] = useState(false)
  const [result, setResult] = useState<AutotagResult | null>(null)
  const [error, setError] = useState<unknown | null>(null)
  const requestId = useRef(0)

  const analyze = useCallback(async (imageFile: File): Promise<void> => {
    const currentRequestId = ++requestId.current
    setIsLoading(true)
    setResult(null)
    setError(null)

    try {
      const response = await autotagService.analyze(imageFile)
      if (currentRequestId !== requestId.current) {
        return
      }

      setResult(response)
    } catch (reason) {
      if (currentRequestId !== requestId.current) {
        return
      }

      setError(reason)
      if (reason instanceof AutotagTimeoutError) {
        setIsLoading(false)
        requestId.current += 1
      }
    } finally {
      if (currentRequestId === requestId.current) {
        setIsLoading(false)
      }
    }
  }, [])

  return { analyze, isLoading, result, error }
}
