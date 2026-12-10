import type { WeatherError } from '@/stores/generatorStore'
import type { WeatherData } from '@/types'

export interface WeatherBannerProps {
  weatherData: WeatherData | null
  weatherError: WeatherError | null
}

const errorMessages: Record<WeatherError, string> = {
  timeout: 'El clima no respondió a tiempo. Se generan sugerencias sin filtro meteorológico.',
  api_error: 'La API del clima no está disponible. Se generan sugerencias sin filtro meteorológico.',
  network: 'No se pudo consultar el clima. Se generan sugerencias sin filtro meteorológico.',
  denied: 'Activa la ubicación para recomendaciones según el clima.',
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
      <div className="weather-banner__heading">
        <span className="weather-banner__pin" aria-hidden="true">⌖</span>
        <span>Tu ubicación</span>
        <span className="weather-banner__icon" aria-hidden="true">
          {weatherData.isRaining ? '☂' : '☁'}
        </span>
      </div>
      <strong className="weather-banner__current">
        {Math.round(weatherData.currentTemp)}°
      </strong>
      <div className="weather-banner__conditions">
        <span>{weatherData.isRaining ? 'Lluvia' : 'Parcialmente nublado'}</span>
      </div>
      <div className="weather-banner__range">
        <span>Mín {Math.round(weatherData.minTemp)}° · Máx {Math.round(weatherData.maxTemp)}°</span>
        <span>{weatherData.isRaining ? 'Lluvia probable' : 'Sin lluvia'}</span>
      </div>
      <span className="weather-banner__location">{weatherData.location}</span>
    </aside>
  )
}
