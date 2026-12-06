import { expect, test } from '@playwright/test'
import { parseEuro } from '../src/lib/budget-fields'
import { parseAnnotations } from '../src/lib/photo-annotations'
import { parseSketch } from '../src/lib/meeting-fields'
import { weatherSummary } from '../src/lib/weather-fields'

test('Beträge werden in exakte Cent umgerechnet und fehlerhafte Dezimalwerte abgelehnt', () => {
  expect(parseEuro('200,19')).toBe(20019)
  expect(parseEuro('-0,09')).toBe(-9)
  expect(parseEuro('12.3')).toBe(1230)
  expect(parseEuro('1.234,56')).toBeNull()
  expect(parseEuro('1e3')).toBeNull()
  expect(parseEuro('9999999999')).toBeNull()
})

test('Zeichnungsdaten sind begrenzt und Wettertexte enthalten die Quelle', () => {
  expect(parseSketch([{ ink: 'espresso', width: 9, points: [{ x: 100, y: 200 }] }])).toHaveLength(1)
  expect(parseSketch([{ ink: 'espresso', width: 9, points: [{ x: 1001, y: 200 }] }])).toBeNull()
  expect(parseAnnotations([{ kind: 'arrow', ink: 'gelb', text: '', points: [{ x: 10, y: 10 }] }])).toBeNull()
  expect(parseAnnotations([{ kind: 'text', ink: 'gelb', text: ' Fundament ', points: [{ x: 10, y: 10 }] }])?.[0]?.text).toBe('Fundament')
  expect(weatherSummary({ source: 'manual', condition: 'Klar', temperature: 0, precipitation: null, wind_speed: 12.5 }))
    .toBe('Klar · 0 °C · Wind bis 12,5 km/h · Manuell')
})
