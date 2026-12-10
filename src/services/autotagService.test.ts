import fc from 'fast-check'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type {
  AutotagResult,
  ColorTag,
  ItemCategory,
  StyleTag,
  WeatherWeight,
} from '@/types'
import {
  AutotagServiceError,
  AutotagTimeoutError,
  autotagService,
  normalizeDetectedColor,
} from './autotagService'

const invokeMock = vi.hoisted(() => vi.fn())

vi.mock('@/services/supabase', () => ({
  supabase: {
    functions: {
      invoke: invokeMock,
    },
  },
}))

const validResult = {
  category: 'Top',
  primaryColor: 'Navy Blue',
  styleTags: ['Casual', 'Business'],
  minTemp: 5,
  maxTemp: 24,
  rainSuitable: true,
  weatherWeight: 'Medium',
}

const colorTags: readonly ColorTag[] = [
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

const knownColorAliases = [
  'Navy Blue',
  'Sky Blue',
  'Burgundy',
  'Cream',
  'Off White',
  'Dark Red',
] as const

const itemCategories: readonly ItemCategory[] = [
  'Top',
  'Bottom',
  'Dress',
  'Footwear',
  'Accessory',
  'Outerwear',
]

const styleTags: readonly StyleTag[] = [
  'Casual',
  'Formal',
  'Sport',
  'Streetwear',
  'Business',
  'Party',
]

const weatherWeights: readonly WeatherWeight[] = ['Light', 'Medium', 'Heavy']

const createGeminiData = (text: string) => ({
  candidates: [{ content: { parts: [{ text }] } }],
})

const createImageFile = (): File =>
  new File(['image data'], 'shirt.png', { type: 'image/png' })

describe('autotagService', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    invokeMock.mockReset()
  })

  it('sends a base64 image to Gemini Flash and maps its JSON response', async () => {
    invokeMock.mockResolvedValue({
      data: createGeminiData(JSON.stringify(validResult)),
      error: null,
    })
    const imageFile = createImageFile()

    await expect(autotagService.analyze(imageFile)).resolves.toEqual({
      category: 'Top',
      primaryColor: 'Blue',
      styleTags: ['Casual', 'Business'],
      minTemp: 5,
      maxTemp: 24,
      rainSuitable: true,
      weatherWeight: 'Medium',
    })

    expect(invokeMock).toHaveBeenCalledWith(
      'gemini-autotag',
      expect.objectContaining({
        body: {
          mimeType: 'image/png',
          data: 'aW1hZ2UgZGF0YQ==',
        },
        signal: expect.any(AbortSignal),
      }),
    )
  })

  it('normalizes documented colors and casing variations', () => {
    expect(normalizeDetectedColor('Navy Blue')).toBe('Blue')
    expect(normalizeDetectedColor(' SKY   BLUE ')).toBe('Blue')
    expect(normalizeDetectedColor('Burgundy')).toBe('Red')
    expect(normalizeDetectedColor('Cream')).toBe('White')
    expect(normalizeDetectedColor('Off White')).toBe('White')
    expect(normalizeDetectedColor('Dark Red')).toBe('Red')
    expect(normalizeDetectedColor('Gray')).toBe('Gray')
    expect(normalizeDetectedColor('Ultramarine')).toBeUndefined()
  })

  it('Property 33: Autotagging Color Is Always a Valid ColorTag — Validates: Requirements 11.3', async () => {
    let detectedColor = ''
    invokeMock.mockImplementation(async () => ({
      data: createGeminiData(
        JSON.stringify({ ...validResult, primaryColor: detectedColor }),
      ),
      error: null,
    }))

    await fc.assert(
      fc.asyncProperty(
        fc.oneof(
          fc.constantFrom(...colorTags, ...knownColorAliases),
          fc.string({ maxLength: 40 }),
        ),
        async (color) => {
          detectedColor = color
          const normalized = normalizeDetectedColor(color)

          if (!normalized) {
            await expect(
              autotagService.analyze(createImageFile()),
            ).rejects.toMatchObject({ reason: 'api_error' })
            return
          }

          const result = await autotagService.analyze(createImageFile())
          expect(result.primaryColor).toBe(normalized)
          expect(colorTags).toContain(result.primaryColor)
        },
      ),
      { numRuns: 100 },
    )
  })

  it('Property 26: Autotag Response Populates All Returned Fields — Validates: Requirements 11.3', async () => {
    let responseText = ''
    invokeMock.mockImplementation(async () => ({
      data: createGeminiData(responseText),
      error: null,
    }))

    const results: fc.Arbitrary<AutotagResult> = fc
      .record({
        category: fc.constantFrom(...itemCategories),
        primaryColor: fc.constantFrom(...colorTags),
        styleTags: fc.array(fc.constantFrom(...styleTags), { maxLength: 4 }),
        minTemp: fc.integer({ min: -40, max: 30 }),
        temperatureRange: fc.integer({ min: 0, max: 50 }),
        rainSuitable: fc.boolean(),
        weatherWeight: fc.constantFrom(...weatherWeights),
      })
      .map(({ temperatureRange, ...fields }) => ({
        ...fields,
        maxTemp: fields.minTemp + temperatureRange,
      }))

    await fc.assert(
      fc.asyncProperty(results, async (expectedResult) => {
        responseText = JSON.stringify(expectedResult)
        const result = await autotagService.analyze(createImageFile())
        expect(result).toEqual(expectedResult)
      }),
      { numRuns: 100 },
    )
  })

  it('rejects Edge Function configuration errors without parsing a response', async () => {
    invokeMock.mockResolvedValue({
      data: null,
      error: new Error('Server API configuration missing'),
    })

    await expect(
      autotagService.analyze(createImageFile()),
    ).rejects.toMatchObject({
      name: 'AutotagServiceError',
      reason: 'api_error',
    })
    expect(invokeMock).toHaveBeenCalledOnce()
  })

  it('rejects malformed JSON and invalid Gemini response envelopes', async () => {
    invokeMock
      .mockResolvedValueOnce({
        data: createGeminiData('not JSON'),
        error: null,
      })
      .mockResolvedValueOnce({
        data: { candidates: [] },
        error: null,
      })

    await expect(
      autotagService.analyze(createImageFile()),
    ).rejects.toBeInstanceOf(AutotagServiceError)
    await expect(
      autotagService.analyze(createImageFile()),
    ).rejects.toMatchObject({ reason: 'api_error' })
  })

  it('rejects missing fields, unsupported enums, and invalid temperature ranges', async () => {
    const invalidResults = [
      { ...validResult, category: 'Hat' },
      { ...validResult, primaryColor: 'Ultramarine' },
      { ...validResult, styleTags: ['Casual', 'Unlisted'] },
      { ...validResult, weatherWeight: 'Extreme' },
      { ...validResult, minTemp: 30, maxTemp: 10 },
      { category: 'Top' },
    ]
    for (const result of invalidResults) {
      invokeMock.mockResolvedValueOnce({
        data: createGeminiData(JSON.stringify(result)),
        error: null,
      })
    }

    for (let index = 0; index < invalidResults.length; index += 1) {
      await expect(
        autotagService.analyze(createImageFile()),
      ).rejects.toMatchObject({
        name: 'AutotagServiceError',
        reason: 'api_error',
      })
    }
  })

  it('rejects API and network errors explicitly', async () => {
    invokeMock
      .mockResolvedValueOnce({
        data: null,
        error: new Error('API error'),
      })
      .mockRejectedValueOnce(new Error('offline'))

    await expect(
      autotagService.analyze(createImageFile()),
    ).rejects.toMatchObject({ reason: 'api_error' })
    await expect(
      autotagService.analyze(createImageFile()),
    ).rejects.toMatchObject({ reason: 'network' })
  })

  it('aborts and rejects after ten seconds', async () => {
    vi.useFakeTimers()
    let requestSignal: AbortSignal | undefined
    invokeMock.mockImplementation((_name, options) => {
      requestSignal = options.signal
      return new Promise(() => {})
    })

    const request = autotagService.analyze(createImageFile())
    const rejection =
      expect(request).rejects.toBeInstanceOf(AutotagTimeoutError)
    await vi.advanceTimersByTimeAsync(10_000)

    await rejection
    expect(invokeMock).toHaveBeenCalledOnce()
    expect(requestSignal?.aborted).toBe(true)
  })
})
