import type { Item, WeatherData, WeatherWeight } from '@/types'

export function filterItemsByWeather(
  items: Item[],
  weather: WeatherData,
): Item[] {
  return items.filter((item) => {
    if (item.minTemp > weather.maxTemp) {
      return false
    }
    if (item.maxTemp < weather.minTemp) {
      return false
    }
    if (weather.isRaining && !item.rainSuitable) {
      return false
    }
    return true
  })
}

export function getPreferredWeatherWeight(weather: WeatherData): WeatherWeight {
  if (weather.minTemp < 18) {
    return 'Heavy'
  }
  if (weather.maxTemp >= 28) {
    return 'Light'
  }
  return 'Medium'
}

export function prioritizeByWeatherWeight(
  items: Item[],
  preferred: WeatherWeight,
): Item[] {
  const primary = items.filter((item) => item.weatherWeight === preferred)
  const secondary = items.filter((item) => item.weatherWeight !== preferred)
  return primary.length > 0 ? primary : secondary
}
