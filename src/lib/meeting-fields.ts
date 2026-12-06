import { inkColors, type Point } from './photo-annotations'

export type SketchStroke = { ink: keyof typeof inkColors; width: number; points: Point[] }
export type Meeting = {
  id: string; project_id: string; title: string; meeting_date: string; meeting_time: string | null;
  participants: string; company: string; trade: string; notes: string; sketch: SketchStroke[];
  sketch_version: number; background_id: string | null; created_at: string;
}

export const maxStrokes = 100
export const maxStrokePoints = 175
export const strokeWidths = [4, 9, 15, 25]

export function parseSketch(value: unknown): SketchStroke[] | null {
  if (!Array.isArray(value) || value.length > maxStrokes) return null
  const strokes: SketchStroke[] = []
  for (const stroke of value) {
    if (!stroke || !Object.hasOwn(inkColors, stroke.ink) || !strokeWidths.includes(stroke.width)
        || !Array.isArray(stroke.points) || !stroke.points.length || stroke.points.length > maxStrokePoints) return null
    if (!stroke.points.every((p: Point) => p && [p.x, p.y].every((v) => Number.isInteger(v) && v >= 0 && v <= 1000))) return null
    strokes.push({ ink: stroke.ink, width: stroke.width, points: stroke.points.map(({ x, y }: Point) => ({ x, y })) })
  }
  return strokes
}
