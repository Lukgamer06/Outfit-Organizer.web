import type { WeatherError } from '@/stores/generatorStore'
import type { WeatherData } from '@/types'

export interface WeatherBannerProps {
  weatherData: WeatherData | null
  weatherError: WeatherError | null
}

const errorMessages: Record<WeatherError, string> = {
  timeout: 'Weather data was unavailable (request timed out). Suggestions generated without weather filtering.',
  api_error: 'Weather data was unavailable (API error). Suggestions generated without weather filtering.',
  network: 'Weather data was unavailable (network error). Suggestions generated without weather filtering.',
  denied: 'Enable location access for weather-aware recommendations. Suggestions generated from preferences only.',
  unavailable:
    'Your location is unavailable. Suggestions generated without weather filtering.',
}

export const WeatherBanner = ({ weatherData, weatherError }: WeatherBannerProps) => {
  if (weatherError) {
    return (
      <aside className="weather-banner weather-banner--error" role="status">
        <span className="weather-banner__icon" aria-hidden="true">⚠️</span>
        <p className="weather-banner__message">{errorMessages[weatherError]}</p>
      </aside>
    )
  }

  if (!weatherData) {
    return null
  }

  return (
    <aside className="weather-banner weather-banner--data" role="status">
      <span className="weather-banner__location">{weatherData.location}</span>
      <span className="weather-banner__temps">
        {Math.round(weatherData.minTemp)}°C – {Math.round(weatherData.maxTemp)}°C
      </span>
      {weatherData.isRaining && (
        <span className="weather-banner__rain" aria-label="Rain expected">
          🌧 Rain
        </span>
      )}
    </aside>
  )
}
