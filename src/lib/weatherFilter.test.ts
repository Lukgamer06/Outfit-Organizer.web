import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
  filterItemsByWeather,
  getPreferredWeatherWeight,
} from './weatherFilter'
import type {
  ColorTag,
  Item,
  ItemCategory,
  StyleTag,
  WeatherData,
  WeatherWeight,
} from '@/types'

const itemArbitrary: fc.Arbitrary<Item> = fc
  .record({
    id: fc.uuid(),
    minTemp: fc.integer({ min: -50, max: 50 }),
    tempRange: fc.integer({ min: 0, max: 100 }),
    rainSuitable: fc.boolean(),
  })
  .map(({ id, minTemp, tempRange, rainSuitable }) => ({
    id,
    userId: 'user-under-test',
    imageUrl: 'https://example.com/item.png',
    category: 'Top' as ItemCategory,
    primaryColor: 'Black' as ColorTag,
    styleTags: ['Casual'] as StyleTag[],
    minTemp,
    maxTemp: minTemp + tempRange,
    rainSuitable,
    weatherWeight: 'Medium' as WeatherWeight,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    syncStatus: 'synced' as const,
  }))

const weatherArbitrary: fc.Arbitrary<WeatherData> = fc
  .record({
    minTemp: fc.integer({ min: -50, max: 50 }),
    tempRange: fc.integer({ min: 0, max: 50 }),
  })
  .map(({ minTemp, tempRange }) => ({
    location: 'Test location',
    minTemp,
    maxTemp: minTemp + tempRange,
    currentTemp: minTemp,
    isRaining: false,
    fetchedAt: '2026-01-01T00:00:00.000Z',
  }))

const weatherScenarioArbitrary = fc.record({
  items: fc.array(itemArbitrary, { maxLength: 20 }),
  weather: weatherArbitrary,
})

const weatherWeightScenarioArbitrary = fc
  .oneof(
    fc.record({
      minTemp: fc.integer({ min: -50, max: 17 }),
      maxTemp: fc.integer({ min: 18, max: 27 }),
    }),
    fc.record({
      minTemp: fc.integer({ min: -50, max: 17 }),
      maxTemp: fc.integer({ min: 28, max: 50 }),
    }),
    fc.record({
      minTemp: fc.integer({ min: 18, max: 27 }),
      maxTemp: fc.integer({ min: 28, max: 50 }),
    }),
    fc.integer({ min: 18, max: 27 }).chain((minTemp) =>
      fc.integer({ min: 0, max: 27 - minTemp }).map((temperatureRange) => ({
        minTemp,
        maxTemp: minTemp + temperatureRange,
      })),
    ),
  )
  .map(
    ({ minTemp, maxTemp }): WeatherData => ({
      location: 'Test location',
      minTemp,
      maxTemp,
      currentTemp: (minTemp + maxTemp) / 2,
      isRaining: false,
      fetchedAt: '2026-01-01T00:00:00.000Z',
    }),
  )

describe('Feature: digital-wardrobe-pwa', () => {
  it('Property 18: Temperature-Incompatible Items Are Excluded — Validates: Requirements 9.3, 9.4', () => {
    fc.assert(
      fc.property(weatherScenarioArbitrary, ({ items, weather }) => {
        const compatibleItems = items.filter(
          (item) =>
            item.minTemp <= weather.maxTemp && item.maxTemp >= weather.minTemp,
        )

        expect(filterItemsByWeather(items, weather)).toEqual(compatibleItems)
      }),
      { numRuns: 100 },
    )
  })

  it('Property 19: Rain-Unsuitable Items Are Excluded When Raining — Validates: Requirements 9.5', () => {
    fc.assert(
      fc.property(fc.array(itemArbitrary, { maxLength: 20 }), (items) => {
        const rainyWeather: WeatherData = {
          location: 'Test location',
          minTemp: -100,
          maxTemp: 200,
          currentTemp: 20,
          isRaining: true,
          fetchedAt: '2026-01-01T00:00:00.000Z',
        }
        const rainSuitableItems = items.filter((item) => item.rainSuitable)

        expect(filterItemsByWeather(items, rainyWeather)).toEqual(
          rainSuitableItems,
        )
      }),
      { numRuns: 100 },
    )
  })

  it('Property 20: Weather Weight Prioritization Follows Correct Precedence — Validates: Requirements 9.7, 9.8, 9.9, 9.10', () => {
    fc.assert(
      fc.property(weatherWeightScenarioArbitrary, (weather) => {
        const expectedWeight =
          weather.minTemp < 18
            ? 'Heavy'
            : weather.maxTemp >= 28
              ? 'Light'
              : 'Medium'

        expect(getPreferredWeatherWeight(weather)).toBe(expectedWeight)
      }),
      { numRuns: 100 },
    )
  })
})
