export type WeatherSource = 'manual' | 'open-meteo-archive' | 'open-meteo-forecast'
export type WeatherReading = {
  source: WeatherSource; condition: string; temperature: number | null; precipitation: number | null; wind_speed: number | null;
}
export const weatherSources = {
  manual: 'Manuell', 'open-meteo-archive': 'Open-Meteo (Historisch)', 'open-meteo-forecast': 'Open-Meteo (Vorhersagemodell)',
}
const number = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 })

export function weatherSummary(reading: WeatherReading) {
  return [
    reading.condition, reading.temperature === null ? '' : `${number.format(reading.temperature)} °C`,
    reading.precipitation === null ? '' : `${number.format(reading.precipitation)} mm Niederschlag`,
    reading.wind_speed === null ? '' : `Wind bis ${number.format(reading.wind_speed)} km/h`,
    weatherSources[reading.source],
  ].filter(Boolean).join(' · ')
}
