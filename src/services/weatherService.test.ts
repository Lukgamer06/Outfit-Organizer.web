import { afterEach, describe, expect, it, vi } from 'vitest'
import { weatherService } from './weatherService'

const invokeMock = vi.hoisted(() => vi.fn())

vi.mock('@/services/supabase', () => ({
  supabase: {
    functions: {
      invoke: invokeMock,
    },
  },
}))

const openWeatherResponse = {
  name: 'Montreal',
  main: {
    temp_min: 8,
    temp_max: 17,
    temp: 12,
  },
  weather: [{ main: 'Rain' }],
}

describe('weatherService', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    invokeMock.mockReset()
  })

  it('fetches metric weather data and maps the response', async () => {
    invokeMock.mockResolvedValue({
      data: openWeatherResponse,
      error: null,
    })
    const beforeFetch = Date.now()

    const result = await weatherService.fetchWeather(45.5, -73.6)

    expect(invokeMock).toHaveBeenCalledWith('weather', {
      body: { lat: 45.5, lon: -73.6 },
    })
    expect(result).toMatchObject({
      location: 'Montreal',
      minTemp: 8,
      maxTemp: 17,
      currentTemp: 12,
      isRaining: true,
    })
    expect(Date.parse(result.fetchedAt)).toBeGreaterThanOrEqual(beforeFetch)
  })

  it('maps non-rain conditions to isRaining false', async () => {
    invokeMock.mockResolvedValue({
      data: {
        ...openWeatherResponse,
        weather: [{ main: 'Clouds' }],
      },
      error: null,
    })

    await expect(weatherService.fetchWeather(45, -73)).resolves.toMatchObject({
      isRaining: false,
    })
  })

  it('rejects with api_error when the Edge Function returns configuration error', async () => {
    invokeMock.mockResolvedValue({
      data: null,
      error: new Error('Server API configuration missing'),
    })

    await expect(weatherService.fetchWeather(45, -73)).rejects.toMatchObject({
      name: 'WeatherFetchError',
      reason: 'api_error',
    })
    expect(invokeMock).toHaveBeenCalledOnce()
  })

  it('rejects HTTP errors and malformed API data as api_error', async () => {
    invokeMock
      .mockResolvedValueOnce({
        data: null,
        error: new Error('Weather API error'),
      })
      .mockResolvedValueOnce({
        data: { main: { temp: 'warm' } },
        error: null,
      })

    await expect(weatherService.fetchWeather(45, -73)).rejects.toMatchObject({
      reason: 'api_error',
    })
    await expect(weatherService.fetchWeather(45, -73)).rejects.toMatchObject({
      reason: 'api_error',
    })
  })

  it('rejects when the API response body cannot be parsed', async () => {
    invokeMock.mockResolvedValue({ data: null, error: null })

    await expect(weatherService.fetchWeather(45, -73)).rejects.toMatchObject({
      reason: 'api_error',
    })
  })

  it('rejects network failures as network', async () => {
    invokeMock.mockRejectedValue(new Error('offline'))

    await expect(weatherService.fetchWeather(45, -73)).rejects.toMatchObject({
      reason: 'network',
    })
  })

  it('aborts and rejects after five seconds', async () => {
    vi.useFakeTimers()
    invokeMock.mockImplementation(() => new Promise(() => {}))

    const request = weatherService.fetchWeather(45, -73)
    const rejection = expect(request).rejects.toMatchObject({
      name: 'WeatherFetchError',
      reason: 'timeout',
    })
    await vi.advanceTimersByTimeAsync(5000)

    await rejection
    expect(invokeMock).toHaveBeenCalledOnce()
  })
})
