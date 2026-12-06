export const tools = { line: 'Freihand', arrow: 'Pfeil', highlight: 'Hervorhebung', text: 'Text' } as const
export const inkColors = {
  terrakotta: '#ad3a26', gelb: '#ffcb2f', gruen: '#19724a', weiss: '#ffffff', espresso: '#493e35',
} as const
export type Point = { x: number; y: number }
export type Annotation = { kind: keyof typeof tools; ink: keyof typeof inkColors; points: Point[]; text: string }
export const maxAnnotations = 40
export const maxPoints = 120

function coord(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 1000
}

export function parseAnnotations(input: unknown): Annotation[] | null {
  if (!Array.isArray(input) || input.length > maxAnnotations) return null
  const result: Annotation[] = []
  for (const mark of input) {
    if (!mark || typeof mark.kind !== 'string' || !Object.hasOwn(tools, mark.kind)
      || typeof mark.ink !== 'string' || !Object.hasOwn(inkColors, mark.ink)
      || typeof mark.text !== 'string' || mark.text.length > 100
      || !Array.isArray(mark.points) || !mark.points.length || mark.points.length > maxPoints
      || !mark.points.every((point: Point) => point && coord(point.x) && coord(point.y))
      || (mark.kind === 'arrow' && mark.points.length !== 2)
      || (mark.kind === 'text' && (mark.points.length !== 1 || !mark.text.trim()))) return null
    result.push({
      kind: mark.kind, ink: mark.ink, text: mark.kind === 'text' ? mark.text.trim() : '',
      points: mark.points.map(({ x, y }: Point) => ({ x, y })),
    })
  }
  return result
}
