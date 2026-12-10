import type {
  AutotagResult,
  ColorTag,
  ItemCategory,
  StyleTag,
  WeatherWeight,
} from '@/types'
import { supabase } from '@/services/supabase'

export type AutotagServiceErrorReason = 'api_error' | 'network'

export class AutotagTimeoutError extends Error {
  constructor() {
    super('Autotagging request timed out after 10 seconds.')
    this.name = 'AutotagTimeoutError'
  }
}

export class AutotagServiceError extends Error {
  readonly reason: AutotagServiceErrorReason

  constructor(reason: AutotagServiceErrorReason) {
    super(`Autotagging request failed: ${reason}`)
    this.name = 'AutotagServiceError'
    this.reason = reason
  }
}

export interface AutotagService {
  analyze(imageFile: File): Promise<AutotagResult>
}

const itemCategories = [
  'Top',
  'Bottom',
  'Dress',
  'Footwear',
  'Accessory',
  'Outerwear',
] as const satisfies readonly ItemCategory[]

const styleTags = [
  'Casual',
  'Formal',
  'Sport',
  'Streetwear',
  'Business',
  'Party',
] as const satisfies readonly StyleTag[]

const weatherWeights = [
  'Light',
  'Medium',
  'Heavy',
] as const satisfies readonly WeatherWeight[]

const isItemCategory = (value: string): value is ItemCategory =>
  itemCategories.some((category) => category === value)
const isStyleTag = (value: string): value is StyleTag =>
  styleTags.some((tag) => tag === value)
const isWeatherWeight = (value: string): value is WeatherWeight =>
  weatherWeights.some((weight) => weight === value)

const colors: readonly ColorTag[] = [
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
]

const colorAliases: Readonly<Record<string, ColorTag>> = {
  'navy blue': 'Blue',
  'sky blue': 'Blue',
  burgundy: 'Red',
  cream: 'White',
  'off white': 'White',
  'dark red': 'Red',
}

const normalizeColorName = (color: string): string =>
  color.trim().toLowerCase().replace(/\s+/g, ' ')

export const normalizeDetectedColor = (
  detectedColor: string,
): ColorTag | undefined => {
  const normalized = normalizeColorName(detectedColor)
  const directMatch = colors.find((color) => color.toLowerCase() === normalized)

  if (directMatch) return directMatch
  if (!Object.prototype.hasOwnProperty.call(colorAliases, normalized)) {
    return undefined
  }
  return colorAliases[normalized]
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const invalidResponse = (): never => {
  throw new AutotagServiceError('api_error')
}

const parseAutotagResponse = (value: unknown): AutotagResult => {
  if (!isRecord(value)) {
    return invalidResponse()
  }

  const requiredFields = [
    'category',
    'primaryColor',
    'styleTags',
    'minTemp',
    'maxTemp',
    'rainSuitable',
    'weatherWeight',
  ] as const
  if (
    Object.keys(value).some(
      (field) => !requiredFields.some((required) => required === field),
    ) ||
    requiredFields.some((field) => !(field in value))
  ) {
    return invalidResponse()
  }

  const result: AutotagResult = {}
  if (typeof value.category !== 'string' || !isItemCategory(value.category)) {
    return invalidResponse()
  }
  result.category = value.category

  if (typeof value.primaryColor !== 'string') {
    return invalidResponse()
  }
  const color = normalizeDetectedColor(value.primaryColor)
  if (!color) {
    return invalidResponse()
  }
  result.primaryColor = color

  if (!Array.isArray(value.styleTags)) {
    return invalidResponse()
  }
  const parsedTags: StyleTag[] = []
  for (const tag of value.styleTags) {
    if (typeof tag !== 'string' || !isStyleTag(tag)) {
      return invalidResponse()
    }
    parsedTags.push(tag)
  }
  result.styleTags = parsedTags

  for (const field of ['minTemp', 'maxTemp'] as const) {
    const temperature = value[field]
    if (typeof temperature !== 'number' || !Number.isFinite(temperature)) {
      return invalidResponse()
    }
    result[field] = temperature
  }
  if (result.minTemp > result.maxTemp) {
    return invalidResponse()
  }

  if (typeof value.rainSuitable !== 'boolean') {
    return invalidResponse()
  }
  result.rainSuitable = value.rainSuitable

  if (
    typeof value.weatherWeight !== 'string' ||
    !isWeatherWeight(value.weatherWeight)
  ) {
    return invalidResponse()
  }
  result.weatherWeight = value.weatherWeight

  return result
}

const toBase64 = (bytes: Uint8Array): string => {
  let binary = ''
  const chunkSize = 0x8000

  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize))
  }

  return btoa(binary)
}

const extractGeminiText = (payload: unknown): string => {
  if (!isRecord(payload) || !Array.isArray(payload.candidates)) {
    return invalidResponse()
  }
  const candidate = payload.candidates[0]
  if (!isRecord(candidate) || !isRecord(candidate.content)) {
    return invalidResponse()
  }
  const parts = candidate.content.parts
  if (!Array.isArray(parts)) {
    return invalidResponse()
  }

  const textPart = parts.find(
    (part): part is Record<string, unknown> =>
      isRecord(part) && typeof part.text === 'string',
  )
  if (!textPart || typeof textPart.text !== 'string') {
    return invalidResponse()
  }

  return textPart.text
}

const parseGeminiResponse = (payload: unknown): AutotagResult => {
  const text = extractGeminiText(payload)
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return invalidResponse()
  }
  return parseAutotagResponse(parsed)
}

class GeminiAutotagService implements AutotagService {
  async analyze(imageFile: File): Promise<AutotagResult> {
    let base64: string
    try {
      base64 = toBase64(new Uint8Array(await imageFile.arrayBuffer()))
    } catch {
      throw new AutotagServiceError('api_error')
    }

    const mimeType = imageFile.type || 'image/jpeg'
    if (!mimeType.startsWith('image/')) {
      throw new AutotagServiceError('api_error')
    }

    const controller = new AbortController()
    let timeoutId: ReturnType<typeof setTimeout> | undefined
    let timedOut = false

    const request = (async (): Promise<AutotagResult> => {
      let payload: unknown
      try {
        const result = await supabase.functions.invoke('gemini-autotag', {
          body: {
            mimeType,
            data: base64,
          },
          signal: controller.signal,
        })
        if (result.error) {
          throw new AutotagServiceError('api_error')
        }
        payload = result.data
      } catch (error: unknown) {
        if (timedOut) {
          throw new AutotagTimeoutError()
        }
        if (error instanceof AutotagServiceError) {
          throw error
        }
        throw new AutotagServiceError('network')
      }
      return parseGeminiResponse(payload)
    })()

    const timeout = new Promise<never>((_, reject) => {
      timeoutId = setTimeout(() => {
        timedOut = true
        controller.abort()
        reject(new AutotagTimeoutError())
      }, 10_000)
    })

    try {
      return await Promise.race([request, timeout])
    } finally {
      if (timeoutId !== undefined) {
        clearTimeout(timeoutId)
      }
    }
  }
}

export const autotagService: AutotagService = new GeminiAutotagService()
