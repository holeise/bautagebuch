import 'server-only'
import type { WeatherReading } from './weather-fields'

function condition(code: number) {
  if (code === 0) return 'Klar'
  if (code <= 3) return 'Bewölkt'
  if (code === 45 || code === 48) return 'Nebel'
  if (code >= 51 && code <= 57) return 'Nieselregen'
  if (code >= 61 && code <= 67) return 'Regen'
  if (code >= 71 && code <= 77) return 'Schnee'
  if (code >= 80 && code <= 82) return 'Regenschauer'
  if (code === 85 || code === 86) return 'Schneeschauer'
  if (code >= 95) return 'Gewitter'
  return `Wettercode ${code}`
}

export async function fetchWeather(date: string, latitude: number, longitude: number): Promise<WeatherReading | null> {
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date())
  const age = Math.round((Date.parse(today) - Date.parse(date)) / 86400000)
  if (age < -15 || date < '1940-01-01') return null
  const historical = age > 7
  const api = historical ? 'https://archive-api.open-meteo.com/v1/archive' : 'https://api.open-meteo.com/v1/forecast'
  const url = new URL(api)
  url.search = new URLSearchParams({
    latitude: latitude.toFixed(2), longitude: longitude.toFixed(2), timezone: 'Europe/Berlin',
    start_date: date, end_date: date, daily: 'temperature_2m_max,precipitation_sum,wind_speed_10m_max,weather_code',
  }).toString()
  const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(6000), redirect: 'error' })
  if (!response.ok) return null
  const { daily } = await response.json()
  if (daily?.time?.[0] !== date) return null
  const code = daily.weather_code?.[0]
  if (!Number.isInteger(code) || code < 0 || code > 99) return null
  const metric = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : null
  return {
    source: historical ? 'open-meteo-archive' : 'open-meteo-forecast', condition: condition(code),
    temperature: metric(daily.temperature_2m_max?.[0]), precipitation: metric(daily.precipitation_sum?.[0]), wind_speed: metric(daily.wind_speed_10m_max?.[0]),
  }
}
