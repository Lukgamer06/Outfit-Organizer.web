import type { WeatherData } from '@/types'
import { supabase } from '@/services/supabase'

export type WeatherFetchErrorReason = 'timeout' | 'api_error' | 'network'

export class WeatherFetchError extends Error {
  readonly reason: WeatherFetchErrorReason

  constructor(reason: WeatherFetchErrorReason) {
    super(`Weather fetch failed: ${reason}`)
    this.name = 'WeatherFetchError'
    this.reason = reason
  }
}

export interface WeatherService {
  fetchWeather(lat: number, lon: number): Promise<WeatherData>
}

interface OpenWeatherResponse {
  name: string
  main: {
    temp_min: number
    temp_max: number
    temp: number
  }
  weather: Array<{ main: string }>
}

const precipitationConditions = new Set([
  'rain',
  'drizzle',
  'thunderstorm',
  'snow',
])

const impliesPrecipitation = (condition: string): boolean =>
  precipitationConditions.has(condition.toLowerCase())

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const parseWeatherResponse = (value: unknown): OpenWeatherResponse => {
  if (
    !isRecord(value) ||
    !isRecord(value.main) ||
    !Array.isArray(value.weather)
  ) {
    throw new WeatherFetchError('api_error')
  }

  const { name, main, weather } = value
  const condition = weather[0]
  if (
    typeof name !== 'string' ||
    typeof main.temp_min !== 'number' ||
    !Number.isFinite(main.temp_min) ||
    typeof main.temp_max !== 'number' ||
    !Number.isFinite(main.temp_max) ||
    typeof main.temp !== 'number' ||
    !Number.isFinite(main.temp) ||
    !isRecord(condition) ||
    typeof condition.main !== 'string'
  ) {
    throw new WeatherFetchError('api_error')
  }

  return {
    name,
    main: {
      temp_min: main.temp_min,
      temp_max: main.temp_max,
      temp: main.temp,
    },
    weather: [{ main: condition.main }],
  }
}

class OpenWeatherService implements WeatherService {
  async fetchWeather(lat: number, lon: number): Promise<WeatherData> {
    const controller = new AbortController()
    let timeoutId: ReturnType<typeof setTimeout> | undefined
    let timedOut = false
    const request = (async (): Promise<WeatherData> => {
      let payload: unknown
      try {
        const result = await supabase.functions.invoke('weather', {
          body: { lat, lon },
          signal: controller.signal,
        })
        if (result.error) {
          throw new WeatherFetchError('api_error')
        }
        payload = result.data
      } catch (error: unknown) {
        if (error instanceof WeatherFetchError) {
          throw error
        }
        throw new WeatherFetchError(timedOut ? 'timeout' : 'network')
      }
      const parsed = parseWeatherResponse(payload)

      return {
        location: parsed.name,
        minTemp: parsed.main.temp_min,
        maxTemp: parsed.main.temp_max,
        currentTemp: parsed.main.temp,
        isRaining: parsed.weather.some(({ main }) =>
          impliesPrecipitation(main),
        ),
        fetchedAt: new Date().toISOString(),
      }
    })()

    const timeout = new Promise<never>((_, reject) => {
      timeoutId = setTimeout(() => {
        timedOut = true
        controller.abort()
        reject(new WeatherFetchError('timeout'))
      }, 5000)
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

export const weatherService: WeatherService = new OpenWeatherService()
