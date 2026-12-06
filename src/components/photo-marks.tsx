import { inkColors, type Annotation } from '@/lib/photo-annotations'

export function PhotoMarks({ marks }: { marks: Annotation[] }) {
  return marks.map((mark, index) => {
    const color = inkColors[mark.ink]
    const first = mark.points[0]
    const last = mark.points.at(-1)!
    if (mark.kind === 'text') return <text key={index} x={first.x} y={first.y}
      fill={color} fontSize={42} stroke="#1b140e" strokeWidth={2} paintOrder="stroke" fontWeight={700}>{mark.text}</text>
    if (mark.kind === 'arrow') {
      const angle = Math.atan2(last.y - first.y, last.x - first.x)
      const wing = (side: number) => ({
        x: last.x - 42 * Math.cos(angle + side * 0.48),
        y: last.y - 42 * Math.sin(angle + side * 0.48),
      })
      const left = wing(-1)
      const right = wing(1)
      return <path key={index} d={`M${first.x} ${first.y} L${last.x} ${last.y} M${left.x} ${left.y} L${last.x} ${last.y} L${right.x} ${right.y}`}
        fill="none" stroke={color} strokeWidth={12} strokeLinecap="round" strokeLinejoin="round" />
    }
    return <polyline key={index} points={mark.points.map(({ x, y }) => `${x},${y}`).join(' ')}
      fill="none" stroke={color} strokeWidth={mark.kind === 'highlight' ? 45 : 12}
      opacity={mark.kind === 'highlight' ? 0.55 : 1} strokeLinecap="round" strokeLinejoin="round" />
  })
}
